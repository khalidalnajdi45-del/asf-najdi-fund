-- =====================================================================
-- UX round: «what do I owe this month» for members (with «I paid» notices),
-- «what needs you today» inbox for the manager, and a ماليتي income reminder.
-- =====================================================================

-- ------------------------------------------------------------ member: I paid
create table if not exists public.payment_notices (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.members(id),
  amount      numeric(14,2) not null check (amount > 0 and amount < 10000000),
  paid_on     date not null,
  note        text check (length(note) <= 300),
  status      text not null default 'open' check (status in ('open','done','dismissed')),
  handled_by  uuid references public.app_users(id),
  handled_at  timestamptz,
  created_at  timestamptz not null default now()
);
alter table public.payment_notices enable row level security;
revoke all on public.payment_notices from public, anon, authenticated;

/** Everything the signed-in member owes up to the end of this month (overdue included). */
create or replace function public.member_month_due() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_m uuid := public.current_member_id(); t date := public.fund_today();
        m1 date := (date_trunc('month', t) + interval '1 month')::date - 1;
begin
  if v_m is null then return null; end if;
  return (with items as (
      select 'contribution' kind, 'اشتراك ' || to_char(c.period, 'MM/YYYY') label, c.amount_outstanding amount, c.due_date, c.due_date < t overdue, null::uuid loan_id
        from public.v_contribution_status c
       where c.member_id = v_m and c.status not in ('paid','waived') and c.due_date <= m1 and c.amount_outstanding > 0
      union all
      select 'installment', 'قسط ' || l.loan_no || ' (' || i.seq || ')', i.amount_remaining, i.due_date, i.due_date < t, l.id
        from public.v_installment_status i join public.loans l on l.id = i.loan_id
       where l.member_id = v_m and i.status <> 'paid' and i.due_date <= m1 and i.amount_remaining > 0)
    select jsonb_build_object(
      'month_end', m1, 'today', t,
      'total', coalesce((select sum(amount) from items), 0),
      'overdue', coalesce((select sum(amount) from items where overdue), 0),
      'next_due', (select min(due_date) from items where due_date >= t),
      'items', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'label', label, 'amount', amount, 'due_date', due_date, 'overdue', overdue, 'loan_id', loan_id) order by due_date) from items), '[]'),
      'notice', (select jsonb_build_object('id', n.id, 'amount', n.amount, 'paid_on', n.paid_on, 'created_at', n.created_at)
                   from public.payment_notices n where n.member_id = v_m and n.status = 'open' order by n.created_at desc limit 1)));
end $$;

/** Member says «I paid» (bank transfer): the manager gets a task to record it. Nothing is posted to the ledger here. */
create or replace function public.member_report_payment(p_amount numeric, p_paid_on date default null, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_m uuid := public.assert_member(); v uuid; v_name text;
begin
  if coalesce(p_amount, 0) <= 0 then raise exception 'اكتب المبلغ المحوّل'; end if;
  if (select count(*) from public.payment_notices where member_id = v_m and status = 'open') >= 5 then
    raise exception 'لديك بلاغات سداد مفتوحة — بانتظار مدير الصندوق';
  end if;
  insert into public.payment_notices(member_id, amount, paid_on, note)
  values (v_m, round(p_amount, 2), least(coalesce(p_paid_on, public.fund_today()), public.fund_today()), nullif(left(trim(p_note), 300), ''))
  returning id into v;
  select full_name into v_name from public.members where id = v_m;
  perform public._notify_managers('payment_notice', 'بلاغ سداد من ' || v_name,
    'حوّل ' || to_char(p_amount, 'FM999,999,990.00') || ' ريال — سجّلها من «يحتاجك اليوم»', '/admin');
  perform public._log('create', 'payment_notices', v::text, jsonb_build_object('amount', p_amount), null, 'بلاغ سداد من العضو');
  return v;
end $$;

create or replace function public.admin_handle_notice(p_id uuid, p_status text default 'done') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_manager();
  if p_status not in ('done','dismissed') then raise exception 'حالة غير صالحة'; end if;
  update public.payment_notices set status = p_status, handled_by = auth.uid(), handled_at = now() where id = p_id and status = 'open';
  if not found then raise exception 'البلاغ غير موجود أو تمت معالجته'; end if;
end $$;

-- ------------------------------------------------------------ manager: what needs you today
create or replace function public.admin_inbox() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t date := public.fund_today();
begin
  perform public.assert_manager();
  return jsonb_build_object(
    'loans', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'loan_no', l.loan_no, 'member', m.full_name, 'amount', l.requested_amount,
                     'months', l.preferred_months, 'purpose', l.purpose, 'mode', l.repayment_mode, 'created_at', l.created_at) order by l.created_at), '[]')
                from public.loans l join public.members m on m.id = l.member_id where l.status = 'pending'),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'member', m.full_name, 'amount', d.amount, 'note', d.request_note, 'created_at', d.requested_at) order by d.requested_at), '[]')
                   from public.member_deposits d join public.members m on m.id = d.member_id where d.status = 'requested'),
    'withdrawals', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'member', m.full_name, 'amount', w.amount, 'status', w.status, 'reason', w.reason, 'created_at', w.requested_at) order by w.requested_at), '[]')
                      from public.deposit_withdrawals w join public.members m on m.id = w.member_id where w.status in ('pending','approved')),
    'reschedules', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'loan_id', r.loan_id, 'loan_no', l.loan_no, 'member', m.full_name, 'mode', r.mode,
                      'start_date', r.start_date, 'installments', r.installments, 'note', r.note, 'created_at', r.created_at) order by r.created_at), '[]')
                      from public.loan_reschedule_requests r join public.loans l on l.id = r.loan_id join public.members m on m.id = r.member_id where r.status = 'pending'),
    'notices', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'member_id', n.member_id, 'member', m.full_name, 'amount', n.amount, 'paid_on', n.paid_on,
                  'note', n.note, 'created_at', n.created_at) order by n.created_at), '[]')
                  from public.payment_notices n join public.members m on m.id = n.member_id where n.status = 'open'),
    'overdue', jsonb_build_object(
       'contributions', (select jsonb_build_object('members', count(distinct member_id), 'amount', coalesce(sum(amount_outstanding), 0))
                           from public.v_contribution_status where is_overdue),
       'installments', (select jsonb_build_object('loans', count(distinct i.loan_id), 'amount', coalesce(sum(i.amount_remaining), 0))
                          from public.v_installment_status i where i.status = 'overdue')),
    'due_this_week', (select jsonb_build_object('count', count(*), 'amount', coalesce(sum(amount_remaining), 0))
                        from public.v_installment_status where status <> 'paid' and due_date between t and t + 7)
  );
end $$;

-- ------------------------------------------------------------ ماليتي: «you haven't recorded your income»
create or replace function public.run_pf_daily() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; t date := public.fund_today(); cy record;
begin
  if auth.uid() is not null then perform public.assert_manager(); end if;
  for r in select * from public.pf_settings where zakat_date is not null and zakat_date <= t loop
    if r.zakat_date = t then
      perform public._pf_notify(r.user_id, 'pf_zakat', 'حلّ موعد زكاتك', 'افتح حاسبة الزكاة في ماليتي لتحديث المبالغ وحساب المستحق.', 'zakat-' || t);
      n := n + 1;
    end if;
    update public.pf_settings set zakat_date = zakat_date + 354 * greatest(1, ceil((t - zakat_date + 1) / 354.0)::int) where user_id = r.user_id;
  end loop;
  -- three days into the salary cycle with no income recorded → a gentle reminder (opt-in users only)
  for r in select * from public.pf_settings where notify loop
    select * into cy from public._pf_cycle(r.user_id, t);
    if t = cy.c0 + 3 and not exists (select 1 from public.pf_transactions x where x.user_id = r.user_id and x.kind = 'income' and x.tx_date between cy.c0 and cy.c1) then
      perform public._pf_notify(r.user_id, 'pf_income', 'ما سجّلت دخلك هالشهر', 'سجّل راتبك أو أضفه كدخل متكرر عشان يصير التوقع والادخار أدق.', 'pf-income-' || cy.c0);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.push_category(p_type text) returns text
language sql immutable as $$
  select case
    when p_type in ('contribution_reminder','contribution_overdue','repayment_reminder','repayment_overdue','due_today') then 'dues'
    when p_type in ('loan_approved','loan_rejected','loan_cancelled','loan_disbursed','loan_repaid',
                    'withdrawal_approved','withdrawal_paid','withdrawal_rejected','deposit_rejected') then 'requests'
    when p_type in ('contribution_recorded','repayment_recorded','deposit_received','transaction_reversed') then 'payments'
    when p_type in ('event_invite','event_cancelled') then 'events'
    when p_type in ('task_reminder') then 'tasks'
    when p_type like 'pf\_%' then 'finance'
    when p_type in ('loan_request','loan_received','loan_auto_approved','deposit_request','withdrawal_request',
                    'investment_maturity','daily_summary','payment_notice','reschedule_request') then 'admin'
    else 'fund' end
$$;

revoke all on function public.member_month_due(), public.member_report_payment(numeric, date, text), public.admin_handle_notice(uuid, text), public.admin_inbox() from public, anon;
grant execute on function public.member_month_due(), public.member_report_payment(numeric, date, text), public.admin_handle_notice(uuid, text), public.admin_inbox() to authenticated;
revoke all on function public.run_pf_daily() from public, anon, authenticated;

-- ماليتي alerts get their own push switch
create or replace function public.set_push_pref(p_category text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'غير مصرح'; end if;
  if p_category not in ('dues','requests','payments','events','tasks','fund','admin','finance') then raise exception 'تصنيف غير صالح'; end if;
  insert into public.push_prefs(user_id, prefs) values (auth.uid(), jsonb_build_object(p_category, p_on))
  on conflict (user_id) do update set prefs = public.push_prefs.prefs || jsonb_build_object(p_category, p_on);
end $$;

-- ------------------------------------------------------------ manager: withdraw from a member's deposits directly
/** The manager pays a member out of their deposits without a member request (e.g. the member asked by phone). */
create or replace function public.admin_record_withdrawal(p_member uuid, p_amount numeric, p_date date,
  p_reason text default null, p_reference text default null, p_key text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_tx uuid; v_bal numeric; v_other numeric; v_name text; v_id uuid;
begin
  perform public.assert_manager();
  v_tx := public._existing_tx(p_key); if v_tx is not null then return v_tx; end if;
  perform 1 from public.members where id = p_member and status = 'active' for update;
  if not found then raise exception 'العضو غير موجود أو غير نشط'; end if;
  p_amount := public.money(p_amount);
  if coalesce(p_amount, 0) <= 0 then raise exception 'المبلغ يجب أن يكون أكبر من صفر'; end if;
  if p_date is null or p_date > public.fund_today() then raise exception 'تاريخ غير صالح'; end if;
  select deposit_balance, full_name into v_bal, v_name from public.v_member_balances where member_id = p_member;
  select coalesce(sum(amount), 0) into v_other from public.deposit_withdrawals where member_id = p_member and status = 'approved';
  if p_amount > coalesce(v_bal, 0) - v_other then
    raise exception 'رصيد ودائع العضو (% ريال) لا يغطي هذا السحب', coalesce(v_bal, 0) - v_other;
  end if;
  perform public._assert_cash(p_amount);
  insert into public.deposit_withdrawals(member_id, amount, status, reason, decided_by, decided_at, decision_note)
  values (p_member, p_amount, 'approved', nullif(trim(p_reason), ''), auth.uid(), now(), 'سحب مسجل من مدير الصندوق')
  returning id into v_id;
  v_tx := public._new_tx('withdrawal_payment', p_date, 'صرف سحب وديعة — ' || v_name, p_amount, p_member, null, null, p_reference, p_key);
  perform public._post(v_tx, p_date, 'صرف سحب وديعة — ' || v_name,
    jsonb_build_array(jsonb_build_object('a','member_deposits','dr',p_amount,'m',p_member),
                      jsonb_build_object('a','cash','cr',p_amount)));
  update public.deposit_withdrawals set status = 'paid', paid_on = p_date, reference = nullif(trim(p_reference),''), financial_transaction_id = v_tx where id = v_id;
  perform public._notify_member(p_member, 'withdrawal_paid', 'تم صرف مبلغ من ودائعك', 'تم صرف ' || p_amount || ' ريال من رصيد ودائعك.', '/member/deposits');
  perform public._log('create', 'deposit_withdrawals', v_id::text, jsonb_build_object('member', p_member, 'amount', p_amount), null, 'سحب من مدير الصندوق');
  return v_tx;
end $$;
revoke all on function public.admin_record_withdrawal(uuid, numeric, date, text, text, text) from public, anon;
grant execute on function public.admin_record_withdrawal(uuid, numeric, date, text, text, text) to authenticated;
