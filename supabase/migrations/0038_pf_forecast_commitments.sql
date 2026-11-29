-- =====================================================================
-- ماليتي: monthly commitments are shown, but kept out of the end-of-month forecast.
-- pf_overview gains commit_spent and a per-transaction commitment flag.
-- =====================================================================
create or replace function public.pf_overview(p_month date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := public._pf_uid();
  v_m   uuid := public.current_member_id();
  t date := public.fund_today();
  cy record; pv record; m0 date; m1 date;
begin
  perform public._pf_ensure(v_uid);
  perform public._pf_run_recurring(v_uid);
  select * into cy from public._pf_cycle(v_uid, coalesce(p_month, t)); m0 := cy.c0; m1 := cy.c1;
  select * into pv from public._pf_cycle(v_uid, m0 - 1);
  return jsonb_build_object(
    'month', m0, 'cycle', jsonb_build_object('start', m0, 'end', m1, 'today', t),
    'settings', (select jsonb_build_object('payday', coalesce(s.payday, 27), 'notify', coalesce(s.notify, false), 'zakat', coalesce(s.zakat, '{}'::jsonb),
                   'zakat_date', s.zakat_date, 'capture', s.capture_hash is not null, 'capture_created_at', s.capture_created_at)
                   from (select 1) x left join public.pf_settings s on s.user_id = v_uid),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'name', name, 'color', color) order by kind, sort, name), '[]')
                     from public.pf_categories where user_id = v_uid),
    'income',  (select coalesce(sum(amount),0) from public.pf_transactions where user_id = v_uid and kind = 'income'  and tx_date between m0 and m1),
    'expense', (select coalesce(sum(amount),0) from public.pf_transactions where user_id = v_uid and kind = 'expense' and tx_date between m0 and m1),
    'variable', (select coalesce(sum(amount),0) from public.pf_transactions where user_id = v_uid and kind = 'expense' and source <> 'recurring' and tx_date between m0 and least(m1, t)),
    'prev_variable', (select coalesce(sum(amount),0) from public.pf_transactions where user_id = v_uid and kind = 'expense' and source <> 'recurring' and tx_date between pv.c0 and pv.c1),
    'prev_days', (pv.c1 - pv.c0 + 1),
    -- commitments already posted this cycle (kept out of the end-of-month forecast)
    'commit_spent', (select coalesce(sum(t3.amount),0) from public.pf_transactions t3 join public.pf_recurring r3 on r3.id = t3.recurring_id
                      where t3.user_id = v_uid and t3.kind = 'expense' and r3.is_commitment and t3.tx_date between m0 and m1),
    'by_category', (select coalesce(jsonb_agg(x order by (x->>'spent')::numeric desc), '[]') from (
        select jsonb_build_object('category_id', c.id, 'name', c.name, 'color', c.color, 'spent', coalesce(s.spent,0), 'budget', b.monthly_limit) x
          from public.pf_categories c
          left join (select category_id, sum(amount) spent from public.pf_transactions
                      where user_id = v_uid and kind = 'expense' and tx_date between m0 and m1 group by 1) s on s.category_id = c.id
          left join public.pf_budgets b on b.user_id = v_uid and b.category_id = c.id
         where c.user_id = v_uid and c.kind = 'expense' and (s.spent > 0 or b.monthly_limit is not null)
        union all
        select jsonb_build_object('category_id', null, 'name', 'بدون تصنيف', 'color', '#8a8f98', 'spent', sum(amount), 'budget', null)
          from public.pf_transactions where user_id = v_uid and kind = 'expense' and category_id is null and tx_date between m0 and m1
        having sum(amount) > 0) q),
    'transactions', (select coalesce(jsonb_agg(jsonb_build_object('id', t2.id, 'kind', t2.kind, 'amount', t2.amount, 'category_id', t2.category_id,
                        'category', c.name, 'color', c.color, 'note', t2.note, 'date', t2.tx_date, 'source', t2.source,
                        'commitment', coalesce((select r.is_commitment from public.pf_recurring r where r.id = t2.recurring_id), false)) order by t2.tx_date desc, t2.created_at desc), '[]')
                       from public.pf_transactions t2 left join public.pf_categories c on c.id = t2.category_id
                      where t2.user_id = v_uid and t2.tx_date between m0 and m1),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object('month', g.s, 'income', coalesce((select sum(amount) from public.pf_transactions where user_id = v_uid and kind = 'income' and tx_date between g.s and g.e),0),
                                                           'expense', coalesce((select sum(amount) from public.pf_transactions where user_id = v_uid and kind = 'expense' and tx_date between g.s and g.e),0)) order by g.s), '[]')
                from (select (m0 - make_interval(months => k))::date s, ((m0 - make_interval(months => k - 1))::date - 1) e from generate_series(0, 5) k) g),
    'recurring', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'amount', r.amount, 'category_id', r.category_id, 'category', c.name,
                     'note', coalesce(r.title, r.note), 'day', r.day_of_month, 'active', r.active) order by r.kind desc, r.day_of_month), '[]')
                    from public.pf_recurring r left join public.pf_categories c on c.id = r.category_id where r.user_id = v_uid and not r.is_commitment),
    'commitments', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', coalesce(r.title, r.note), 'provider', r.provider, 'amount', r.amount, 'day', r.day_of_month,
                     'active', r.active, 'end_month', r.end_month, 'total_amount', r.total_amount, 'category', c.name,
                     'paid_count', (select count(*) from public.pf_transactions x where x.recurring_id = r.id),
                     'remaining', case when r.end_month is null then null else greatest(0,
                        (extract(year from r.end_month) * 12 + extract(month from r.end_month))::int
                        - (extract(year from coalesce(r.last_generated, (r.start_month - interval '1 month')::date)) * 12 + extract(month from coalesce(r.last_generated, (r.start_month - interval '1 month')::date)))::int) end)
                     order by r.day_of_month), '[]')
                    from public.pf_recurring r left join public.pf_categories c on c.id = r.category_id where r.user_id = v_uid and r.is_commitment),
    -- what is still expected in this cycle (recurring income/expenses and commitments not posted yet)
    'upcoming', (select coalesce(jsonb_agg(jsonb_build_object('title', coalesce(r.title, r.note, c.name), 'kind', r.kind, 'amount', r.amount, 'date', d.dt, 'commitment', r.is_commitment) order by d.dt), '[]')
                   from public.pf_recurring r left join public.pf_categories c on c.id = r.category_id
                   cross join lateral (select (mm + (r.day_of_month - 1))::date dt from unnest(array[date_trunc('month', m0)::date, date_trunc('month', m1)::date]) mm) d
                  where r.user_id = v_uid and r.active and d.dt > t and d.dt between m0 and m1
                    and (r.last_generated is null or d.dt > r.last_generated) and d.dt >= r.start_month
                    and (r.end_month is null or d.dt <= ((date_trunc('month', r.end_month) + interval '1 month')::date - 1))),
    'goals', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'target', target, 'saved', saved, 'target_date', target_date) order by created_at), '[]')
                from public.pf_goals where user_id = v_uid),
    'fund_due', case when v_m is null then null else jsonb_build_object(
        'contribution', (select coalesce(sum(amount_outstanding),0) from public.v_contribution_status
                          where member_id = v_m and status not in ('paid','waived') and due_date <= m1),
        'installments', (select coalesce(sum(i.amount_remaining),0) from public.v_installment_status i join public.loans l on l.id = i.loan_id
                          where l.member_id = v_m and i.status <> 'paid' and i.due_date <= m1)) end,
    'fund_balance', case when v_m is null then null else (select coalesce(contributions_total,0) + coalesce(deposit_balance,0) from public.v_member_balances where member_id = v_m) end
  );
end $$;
