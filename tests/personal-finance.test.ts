import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, Session } from './db';

let s: Session;
let manager: string, aliUser: string, ali: string;
let today: string;
const n = (v: any) => Number(v);

beforeAll(async () => {
  s = new Session(await freshDb());
  await s.system();
  today = await s.val(`select fund_today()::text`);
  manager = await s.val(`select _create_auth_user('manager@test.sa', 'Manager#2026', 'مدير الصندوق', 'manager')`);
  await s.as(manager);
  ali = await s.val(`select admin_create_member('علي النجدي', 'ali@test.sa', 'Password#1', null, $1::date)`, [today]);
  await s.system();
  aliUser = await s.val(`select user_id from members where id = $1`, [ali]);
}, 60_000);

describe('ماليتي — personal finance', () => {
  it('seeds categories, records income/expense, budgets and goals', async () => {
    await s.as(aliUser);
    const ov = await s.val<any>(`select pf_overview(null)`);
    const cats = ov.categories as any[];
    expect(cats.some(c => c.name === 'مناسبات العائلة')).toBe(true);
    const groc = cats.find(c => c.name === 'بقالة وتموين').id, sal = cats.find(c => c.name === 'الراتب').id;
    await s.q(`select pf_add_tx('income', 12000, $1, $2::date, 'راتب')`, [sal, today]);
    await s.q(`select pf_add_tx('expense', 350.5, $1, $2::date, 'بنده', 'sms')`, [groc, today]);
    await s.q(`select pf_set_budget($1, 1000)`, [groc]);
    const g = await s.val(`select pf_add_goal('سيارة', 20000, null)`);
    await s.q(`select pf_goal_save($1, 2500)`, [g]);
    const o2 = await s.val<any>(`select pf_overview(null)`);
    expect(n(o2.income)).toBe(12000);
    expect(n(o2.expense)).toBe(350.5);
    const b = o2.by_category.find((x: any) => x.name === 'بقالة وتموين');
    expect(n(b.budget)).toBe(1000);
    expect(n(o2.goals[0].saved)).toBe(2500);
    expect(o2.transactions).toHaveLength(2);
    expect(o2.trend).toHaveLength(6);
  });

  it('is private: no table access, and the manager sees only his own (empty) data', async () => {
    await s.as(aliUser);
    await expect(s.q(`select * from pf_transactions`)).rejects.toThrow();
    await s.as(manager);
    await expect(s.q(`select * from pf_transactions`)).rejects.toThrow();
    const o = await s.val<any>(`select pf_overview(null)`);
    expect(o.transactions).toHaveLength(0);
    // manager cannot delete someone else's rows through the API either
    await s.system();
    const id = await s.val(`select id from pf_transactions limit 1`);
    await s.as(manager);
    await s.q(`select pf_delete_tx($1)`, [id]);
    await s.system();
    expect(n(await s.val(`select count(*) from pf_transactions`))).toBe(2);
  });

  it('posts recurring entries once per month up to today', async () => {
    await s.as(aliUser);
    const day = Number(today.slice(8, 10));
    if (day > 28) return; // recurring days are 1..28
    await s.q(`select pf_add_recurring('expense', 1500, null, $1, 'إيجار')`, [day]);
    await s.val(`select pf_overview(null)`);
    await s.val(`select pf_overview(null)`);
    await s.system();
    expect(n(await s.val(`select count(*) from pf_transactions where source = 'recurring'`))).toBe(1);
  });
});

describe('ماليتي — phase 2', () => {
  it('uses the salary cycle, lists commitments and upcoming items', async () => {
    await s.as(aliUser);
    await s.q(`select pf_set_settings(27, true)`);
    const o = await s.val<any>(`select pf_overview($1::date)`, ['2026-11-20']);
    expect(o.cycle.start).toBe('2026-10-27');
    expect(o.cycle.end).toBe('2026-11-26');
    const id = await s.val(`select pf_add_commitment('تمويل السيارة', 1800, 25, null, '2028-06-01'::date, 64800, 'الراجحي')`);
    const o2 = await s.val<any>(`select pf_overview(null)`);
    const c = o2.commitments.find((x: any) => x.id === id);
    expect(c.title).toBe('تمويل السيارة');
    expect(Number(c.remaining)).toBeGreaterThan(0);
    expect(o2.recurring.some((x: any) => x.id === id)).toBe(false);
    // a commitment due on day 1 is posted in the current cycle and flagged, so the forecast can leave it out
    const day1 = await s.val(`select pf_add_commitment('اشتراك', 50, 1)`);
    const o4 = await s.val<any>(`select pf_overview(null)`);
    const posted = o4.transactions.filter((t: any) => t.commitment);
    expect(Number(o4.commit_spent)).toBe(posted.reduce((a: number, t: any) => a + Number(t.amount), 0));
    expect(o4.transactions.filter((t: any) => t.note === 'اشتراك' && t.source === 'recurring').every((t: any) => t.commitment)).toBe(true);
    await s.q(`select pf_delete_recurring($1)`, [day1]);
    await s.q(`select pf_set_settings(1, null)`);
    const o3 = await s.val<any>(`select pf_overview($1::date)`, ['2026-11-20']);
    expect(o3.cycle.start).toBe('2026-11-01');
  });

  it('captures bank messages by key (deduped) and sends opt-in alerts privately', async () => {
    await s.as(aliUser);
    const key = await s.val(`select pf_capture_token()`);
    await s.system();
    const h = await s.val(`select encode(extensions.digest($1::text, 'sha256'), 'hex')`, [key]);
    const r1 = await s.val<any>(`select pf_capture($1, 'expense', 45.5, 'قهوة', null, 'STARBUCKS', 'abc')`, [h]);
    expect(r1.ok).toBe(true);
    const r2 = await s.val<any>(`select pf_capture($1, 'expense', 45.5, 'قهوة', null, 'STARBUCKS', 'abc')`, [h]);
    expect(r2.duplicate).toBe(true);
    const bad = await s.val<any>(`select pf_capture('nope', 'expense', 1, null, null, null, 'x')`);
    expect(bad.ok).toBe(false);
    expect(Number(await s.val(`select count(*) from notifications where user_id = $1 and type = 'pf_capture'`, [aliUser]))).toBe(1);
    expect(Number(await s.val(`select count(*) from notification_deliveries d join notifications n on n.id = d.notification_id where n.type like 'pf_%'`))).toBe(0);
    await s.as(aliUser);
    await expect(s.q(`select pf_capture($1, 'expense', 1, null, null, null, 'y')`, [h])).rejects.toThrow();
  });

  it('learns merchant categories from corrections; coffee is separate from restaurants', async () => {
    await s.as(aliUser);
    const t = await s.val(`select fund_today()::text`);
    const cats = await s.q(`select (x->>'id') id, x->>'name' name from jsonb_array_elements(pf_overview()->'categories') x where x->>'kind' = 'expense'`);
    const id = (n: string) => cats.find((c: any) => c.name === n)!.id;
    expect(cats.some((c: any) => c.name === 'قهوة')).toBe(true);
    expect(cats.some((c: any) => c.name === 'مطاعم')).toBe(true);
    expect(cats.some((c: any) => c.name === 'مطاعم ومقاهي')).toBe(false);
    // an SMS from «الوادي» arrives guessed as restaurant; the member corrects it to coffee and teaches the rule
    const a = await s.val(`select pf_add_tx('expense', 18, $1, $2::date, 'AL WADI 0231', 'sms')`, [id('مطاعم'), t]);
    const b = await s.val(`select pf_add_tx('expense', 22, $1, $2::date, 'AL WADI 0874', 'sms')`, [id('مطاعم'), t]);
    await s.q(`select pf_update_tx($1, 18, $2, $3::date, 'AL WADI 0231')`, [a, id('قهوة'), t]);
    expect(Number(await s.val(`select pf_learn_from_tx($1, true)`, [a]))).toBe(1); // the earlier one is re-filed too
    expect(await s.sysVal(`select category_id::text from pf_transactions where id = $1`, [b])).toBe(id('قهوة'));
    // next SMS with no category follows the rule — via paste and via the iPhone shortcut
    const c = await s.val(`select pf_add_tx('expense', 15, null, $1::date, 'AL WADI 1102', 'sms')`, [t]);
    expect(await s.sysVal(`select category_id::text from pf_transactions where id = $1`, [c])).toBe(id('قهوة'));
    const key = await s.val(`select pf_capture_token()`);
    await s.system();
    const h = await s.val(`select encode(extensions.digest($1::text, 'sha256'), 'hex')`, [key]);
    const r = await s.val<any>(`select pf_capture($1, 'expense', 12, 'مطاعم', null, 'Al Wadi #55', 'wadi-1')`, [h]);
    expect(r.category).toBe('قهوة');
    await s.as(aliUser);
    const rules = await s.val<any[]>(`select pf_rules()`);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ merchant: 'al wadi', category: 'قهوة' });
    await s.q(`select pf_forget_rule('expense', 'al wadi')`);
    expect(await s.val<any[]>(`select pf_rules()`)).toHaveLength(0);
  });

  it('shares merchant categories between members (standard categories only)', async () => {
    await s.as(manager);
    const sara = await s.val(`select admin_create_member('سارة النجدي', 'sara@test.sa', 'Password#2', null, $1::date)`, [today]);
    await s.system();
    const saraUser = await s.val(`select user_id from members where id = $1`, [sara]);
    // Ali files «SHARQ CORNER» as coffee
    await s.as(aliUser);
    const t = await s.val(`select fund_today()::text`);
    const catsA = await s.q(`select (x->>'id') id, x->>'name' name from jsonb_array_elements(pf_overview()->'categories') x where x->>'kind' = 'expense'`);
    const a = await s.val(`select pf_add_tx('expense', 14, null, $1::date, 'SHARQ CORNER', 'sms')`, [t]);
    await s.q(`select pf_update_tx($1, 14, $2, $3::date, 'SHARQ CORNER')`, [a, catsA.find((c: any) => c.name === 'قهوة')!.id, t]);
    await s.q(`select pf_learn_from_tx($1, true)`, [a]);
    // Sara has no rule of her own — her SMS from the same merchant lands in her own «قهوة»
    await s.as(saraUser);
    const b = await s.val(`select pf_add_tx('expense', 16, null, $1::date, 'Sharq Corner 12', 'sms')`, [t]);
    const catsS = await s.q(`select (x->>'id') id, x->>'name' name from jsonb_array_elements(pf_overview()->'categories') x where x->>'kind' = 'expense'`);
    expect(await s.sysVal(`select category_id::text from pf_transactions where id = $1`, [b])).toBe(catsS.find((c: any) => c.name === 'قهوة')!.id);
    expect(await s.val<any[]>(`select pf_suggest('[{"kind":"expense","merchant":"SHARQ CORNER"}]'::jsonb)`)).toEqual([catsS.find((c: any) => c.name === 'قهوة')!.id]);
    // members never see each other's rules or the votes table
    expect(await s.val<any[]>(`select pf_rules()`)).toHaveLength(0);
    await expect(s.q(`select * from pf_merchant_votes`)).rejects.toThrow();
    // a custom category is never shared
    await s.as(aliUser);
    const custom = await s.val(`select pf_add_category('expense', 'هدايا خاصة')`);
    if (custom) {
      const c = await s.val(`select pf_add_tx('expense', 30, $1, $2::date, 'GIFT SHOP X', 'manual')`, [custom, t]);
      await s.q(`select pf_learn_from_tx($1, false)`, [c]);
      expect(Number(await s.sysVal(`select count(*) from pf_merchant_votes where merchant = 'gift shop x'`))).toBe(0);
    }
  });

  it('stores zakat inputs and reminds on the anniversary', async () => {
    await s.as(aliUser);
    const t = await s.val(`select fund_today()::text`);
    await s.q(`select pf_save_zakat('{"cash": 50000}'::jsonb, $1::date)`, [t]);
    await s.system();
    expect(await s.val(`select run_pf_daily()`)).toBe(1);
    expect(await s.val(`select zakat_date > fund_today() from pf_settings where user_id = $1`, [aliUser])).toBe(true);
  });
});
