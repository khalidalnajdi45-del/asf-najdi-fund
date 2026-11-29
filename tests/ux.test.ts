import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, Session } from './db';

let s: Session; let manager: string, aliUser: string, ali: string;
beforeAll(async () => {
  s = new Session(await freshDb());
  await s.system();
  const today = await s.val(`select fund_today()::text`);
  await s.q(`update fund_settings set loan_auto_approve = false, loan_block_if_overdue = false`);
  manager = await s.val(`select _create_auth_user('manager@test.sa', 'Manager#2026', 'مدير الصندوق', 'manager')`);
  await s.as(manager);
  ali = await s.val(`select admin_create_member('علي النجدي', 'ali@test.sa', 'Password#1', null, (date_trunc('month', $1::date) - interval '2 months')::date)`, [today]);
  await s.q(`select generate_contribution_obligations(fund_today())`);
  await s.system();
  aliUser = await s.val(`select user_id from members where id = $1`, [ali]);
}, 60_000);

describe('dues card and manager inbox', () => {
  it('member sees what is due this month and can report a payment', async () => {
    await s.as(aliUser);
    const d = await s.val<any>(`select member_month_due()`);
    expect(Number(d.total)).toBeGreaterThan(0);
    expect(d.items[0].kind).toBe('contribution');
    await expect(s.q(`select member_report_payment(0)`)).rejects.toThrow();
    const n = await s.val(`select member_report_payment(500, null, 'تحويل بنكي')`);
    expect((await s.val<any>(`select member_month_due()`)).notice.id).toBe(n);
    await s.q(`select request_loan(2000, 'سيارة', 12)`);
    await s.q(`select request_deposit(1000, 'تحويل', null)`);
    await expect(s.q(`select admin_inbox()`)).rejects.toThrow();
    await s.as(manager);
    const box = await s.val<any>(`select admin_inbox()`);
    expect(box.notices).toHaveLength(1);
    expect(box.loans).toHaveLength(1);
    expect(box.deposits).toHaveLength(1);
    expect(Number(await s.sysVal(`select count(*) from notifications where type = 'payment_notice'`))).toBe(1);
    await s.q(`select admin_handle_notice($1)`, [n]);
    expect((await s.val<any>(`select admin_inbox()`)).notices).toHaveLength(0);
    await s.as(aliUser);
    expect((await s.val<any>(`select member_month_due()`)).notice).toBeNull();
  });
});

describe('manager records deposits and withdrawals for a member', () => {
  it('deposit then direct withdrawal, capped by the deposit balance', async () => {
    await s.as(manager);
    const today = await s.val(`select fund_today()::text`);
    await s.q(`select record_deposit($1, 3000, $2::date, 'تحويل بنكي', null, 'k-dep-1')`, [ali, today]);
    await expect(s.q(`select admin_record_withdrawal($1, 5000, $2::date)`, [ali, today])).rejects.toThrow(/لا يغطي/);
    await s.q(`select admin_record_withdrawal($1, 1200, $2::date, 'طلب بالجوال', 'TRF-1', 'k-wd-1')`, [ali, today]);
    expect(Number(await s.sysVal(`select deposit_balance from v_member_balances where member_id = $1`, [ali]))).toBe(1800);
    await s.as(aliUser);
    await expect(s.q(`select admin_record_withdrawal($1, 1, fund_today())`, [ali])).rejects.toThrow();
    await s.system();
    const chk = await s.one(`select integrity_check() r`);
    expect(chk.r.checks.filter((c: any) => !c.ok)).toEqual([]);
  });
});
