import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, Session } from './db';

let s: Session; let manager: string, aliUser: string;
beforeAll(async () => {
  s = new Session(await freshDb());
  await s.system();
  const today = await s.val(`select fund_today()::text`);
  manager = await s.val(`select _create_auth_user('manager@test.sa', 'Manager#2026', 'مدير الصندوق', 'manager')`);
  await s.as(manager);
  const ali = await s.val(`select admin_create_member('علي النجدي', 'ali@test.sa', 'Password#1', null, $1::date)`, [today]);
  await s.system();
  aliUser = await s.val(`select user_id from members where id = $1`, [ali]);
}, 60_000);

describe('exceptional announcements', () => {
  it('manager publishes; member sees it once, then never again; ended ones disappear', async () => {
    await s.as(aliUser);
    await expect(s.q(`select admin_save_announcement('{"title":"x"}'::jsonb)`)).rejects.toThrow();
    await s.as(manager);
    const id = await s.val(`select admin_save_announcement('{"style":"celebration","title":"أرباح الصندوق لهذا العام","highlight":"+12%","body":"الحمد لله"}'::jsonb)`);
    await s.as(aliUser);
    const a = await s.val<any>(`select current_announcement()`);
    expect(a).toMatchObject({ id, style: 'celebration', highlight: '+12%', live: true });
    await s.q(`select mark_announcement_seen($1)`, [id]);
    expect(await s.val(`select current_announcement()`)).toBeNull();
    await s.as(manager);
    await s.q(`select admin_save_announcement('{"title":"أرباح الصندوق لهذا العام","reshow":true}'::jsonb, $1)`, [id]);
    await s.as(aliUser);
    expect((await s.val<any>(`select current_announcement()`))?.id).toBe(id);
    await s.as(manager);
    const list = await s.val<any[]>(`select admin_list_announcements()`);
    expect(list[0].views).toBe(0);
    await s.q(`select admin_end_announcement($1)`, [id]);
    await s.as(aliUser);
    expect(await s.val(`select current_announcement()`)).toBeNull();
    expect(Number(await s.sysVal(`select count(*) from notifications where type = 'announcement' and user_id = $1`, [aliUser]))).toBe(1);
  });
});
