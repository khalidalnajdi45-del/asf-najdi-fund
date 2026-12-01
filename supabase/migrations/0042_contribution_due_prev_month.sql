-- =====================================================================
-- Monthly contributions are collected in advance: the contribution for a
-- month is due on day `contribution_due_day` (28) of the PREVIOUS month —
-- December's contribution is due on 28 November.
-- =====================================================================

create or replace function public._contrib_due(p_period date, p_join date default null) returns date
language sql stable set search_path = public as $$
  select greatest((date_trunc('month', p_period) - interval '1 month')::date + (s.contribution_due_day - 1),
                  coalesce(p_join, '-infinity'::date))
    from public.fund_settings s where s.id = 1
$$;

-- next month's obligation is created on the collection day itself, not before
create or replace function public.generate_contribution_obligations(p_through date default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n int; s public.fund_settings := public.settings(); v_through date;
begin
  if auth.uid() is not null then perform public.assert_manager(); end if;
  -- next month's contribution opens on the collection day (the 28th), together with loan installments
  v_through := date_trunc('month', coalesce(p_through,
                 case when extract(day from public.fund_today()) >= s.contribution_due_day
                      then public.fund_today() + interval '1 month' else public.fund_today() end))::date;
  insert into public.contributions(member_id, period, amount_due, due_date)
  select m.id, g::date, s.monthly_contribution, public._contrib_due(g::date, m.join_date)
    from public.members m
    cross join lateral generate_series(greatest(date_trunc('month', m.join_date)::date, s.contribution_start_period),
                                       v_through, interval '1 month') g
   where m.status = 'active' and not m.contribution_exempt
  on conflict (member_id, period) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.record_contribution_payment(p_member uuid, p_period date, p_amount numeric, p_paid_on date, p_reference text default null, p_key text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_tx uuid; m public.members; v_c uuid; v_out numeric; v_period date; s public.fund_settings := public.settings(); v_acct text;
begin
  perform public.assert_manager();
  v_tx := public._existing_tx(p_key); if v_tx is not null then return v_tx; end if;
  p_amount := public.money(p_amount);
  v_period := date_trunc('month', p_period)::date;
  select * into m from public.members where id = p_member for update;
  if not found then raise exception 'العضو غير موجود'; end if;
  if v_period > date_trunc('month', public.fund_today() + interval '12 months') then
    raise exception 'لا يمكن السداد المسبق لأكثر من 12 شهراً';
  end if;
  select id into v_c from public.contributions where member_id = p_member and period = v_period;
  if v_c is null then
    insert into public.contributions(member_id, period, amount_due, due_date)
    values (p_member, v_period, s.monthly_contribution, public._contrib_due(v_period, m.join_date)) returning id into v_c;
  end if;
  select amount_outstanding into v_out from public.v_contribution_status where id = v_c;
  if v_out <= 0 then raise exception 'اشتراك شهر % مسدد بالكامل', to_char(v_period, 'YYYY-MM'); end if;
  if p_amount > v_out then raise exception 'المبلغ (%) يتجاوز المستحق لهذا الشهر (%)', p_amount, v_out; end if;
  v_acct := case s.contribution_treatment when 'liability_refundable' then 'contrib_refundable' else 'contrib_capital' end;
  v_tx := public._new_tx('contribution_payment', p_paid_on,
            'اشتراك شهري ' || to_char(v_period, 'YYYY-MM') || ' — ' || m.full_name, p_amount, p_member,
            null, null, p_reference, p_key);
  perform public._post(v_tx, p_paid_on, 'اشتراك شهري ' || to_char(v_period, 'YYYY-MM') || ' — ' || m.full_name,
    jsonb_build_array(jsonb_build_object('a','cash','dr',p_amount),
                      jsonb_build_object('a',v_acct,'cr',p_amount,'m',p_member)));
  insert into public.contribution_payments(contribution_id, member_id, amount, paid_on, reference, financial_transaction_id, created_by)
  values (v_c, p_member, p_amount, p_paid_on, nullif(trim(p_reference),''), v_tx, auth.uid());
  perform public._notify_member(p_member, 'contribution_recorded', 'تم تسجيل اشتراكك',
    'تم استلام ' || p_amount || ' ريال عن اشتراك شهر ' || to_char(v_period, 'YYYY-MM') || '.', '/member/contributions');
  return v_tx;
end $$;

-- the due date is scheduling metadata, not an amount: allow re-dating (amounts and payments stay immutable)
create or replace function public.trg_contribution_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' or (to_jsonb(new) - 'waived_at' - 'waive_note' - 'due_date') <> (to_jsonb(old) - 'waived_at' - 'waive_note' - 'due_date') then
    raise exception 'السجل المالي "contributions" غير قابل للتعديل أو الحذف — استخدم قيداً عكسياً أو تصحيحياً' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- keep due dates in step when the manager changes the due day
create or replace function public._contrib_redate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.contribution_due_day is distinct from old.contribution_due_day then
    update public.contributions c set due_date = public._contrib_due(c.period, m.join_date)
      from public.members m where m.id = c.member_id and c.due_date is distinct from public._contrib_due(c.period, m.join_date);
  end if;
  return new;
end $$;
drop trigger if exists trg_contrib_redate on public.fund_settings;
create trigger trg_contrib_redate after update of contribution_due_day on public.fund_settings
  for each row execute function public._contrib_redate();

-- the fund collects on the 28th of the previous month
update public.fund_settings set contribution_due_day = 28 where id = 1 and contribution_due_day <> 28;
update public.contributions c set due_date = public._contrib_due(c.period, m.join_date)
  from public.members m where m.id = c.member_id and c.due_date is distinct from public._contrib_due(c.period, m.join_date);
select public.generate_contribution_obligations();

revoke all on function public._contrib_due(date, date), public._contrib_redate() from public, anon, authenticated;
