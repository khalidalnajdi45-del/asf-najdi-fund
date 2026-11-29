-- =====================================================================
-- Exceptional announcements: the manager publishes one; every member sees it
-- as a full-screen motion card (fund identity) the next time they open the app.
-- =====================================================================

create table if not exists public.announcements (
  id          uuid primary key default gen_random_uuid(),
  style       text not null default 'news' check (style in ('news','celebration','important','eid','ramadan')),
  badge       text check (length(badge) <= 40),
  title       text not null check (length(trim(title)) between 2 and 80),
  body        text check (length(body) <= 600),
  highlight   text check (length(highlight) <= 40),        -- a big number/word to animate, e.g. «+12%» or «١٠٠ ألف»
  cta_label   text check (length(cta_label) <= 30),
  cta_link    text check (length(cta_link) <= 300),
  repeat_each_login boolean not null default false,          -- false: each member sees it once
  status      text not null default 'active' check (status in ('active','ended')),
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz,
  created_by  uuid references public.app_users(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table if not exists public.announcement_views (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id         uuid not null references public.app_users(id),
  seen_at         timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
alter table public.announcements enable row level security;
alter table public.announcement_views enable row level security;
revoke all on public.announcements, public.announcement_views from public, anon, authenticated;

create or replace function public._ann_json(a public.announcements) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', a.id, 'style', a.style, 'badge', a.badge, 'title', a.title, 'body', a.body, 'highlight', a.highlight,
    'cta_label', a.cta_label, 'cta_link', a.cta_link, 'repeat_each_login', a.repeat_each_login, 'status', a.status,
    'starts_at', a.starts_at, 'ends_at', a.ends_at, 'created_at', a.created_at,
    'live', a.status = 'active' and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now()),
    'views', (select count(*) from public.announcement_views v where v.announcement_id = a.id))
$$;

/** The announcement this user should see now (newest live one not yet seen), or null. */
create or replace function public.current_announcement() returns jsonb
language sql stable security definer set search_path = public as $$
  select public._ann_json(a) from public.announcements a
   where auth.uid() is not null and a.status = 'active' and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
     and (a.repeat_each_login or not exists (select 1 from public.announcement_views v where v.announcement_id = a.id and v.user_id = auth.uid()))
   order by a.starts_at desc limit 1
$$;

create or replace function public.mark_announcement_seen(p_id uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.announcement_views(announcement_id, user_id)
  select p_id, auth.uid() where auth.uid() is not null and exists (select 1 from public.announcements where id = p_id)
  on conflict do nothing
$$;

create or replace function public.admin_list_announcements() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_manager();
  return (select coalesce(jsonb_agg(public._ann_json(a) order by a.created_at desc), '[]') from public.announcements a);
end $$;

create or replace function public.admin_save_announcement(p jsonb, p_id uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid := p_id; v_notify boolean := coalesce((p->>'notify')::boolean, true);
begin
  perform public.assert_manager();
  if coalesce(trim(p->>'title'), '') = '' then raise exception 'اكتب عنوان الإعلان'; end if;
  if nullif(p->>'cta_link', '') is not null and (p->>'cta_link') !~ '^(/|https://)' then raise exception 'الرابط يجب أن يبدأ بـ / أو https://'; end if;
  if v is null then
    insert into public.announcements(style, badge, title, body, highlight, cta_label, cta_link, repeat_each_login, starts_at, ends_at, created_by)
    values (coalesce(nullif(p->>'style',''), 'news'), nullif(trim(p->>'badge'),''), trim(p->>'title'), nullif(trim(p->>'body'),''),
            nullif(trim(p->>'highlight'),''), nullif(trim(p->>'cta_label'),''), nullif(trim(p->>'cta_link'),''),
            coalesce((p->>'repeat_each_login')::boolean, false), coalesce(nullif(p->>'starts_at','')::timestamptz, now()),
            nullif(p->>'ends_at','')::timestamptz, auth.uid())
    returning id into v;
    if v_notify then
      perform public._notify(u.id, 'announcement', 'إعلان: ' || trim(p->>'title'), left(coalesce(nullif(trim(p->>'body'),''), 'افتح التطبيق لمشاهدة الإعلان'), 140),
        case when u.role = 'manager' then '/admin' else '/member' end, 'ann-' || v)
        from public.app_users u where u.is_active and u.id <> auth.uid();
    end if;
  else
    update public.announcements set style = coalesce(nullif(p->>'style',''), style), badge = nullif(trim(p->>'badge'),''), title = trim(p->>'title'),
           body = nullif(trim(p->>'body'),''), highlight = nullif(trim(p->>'highlight'),''), cta_label = nullif(trim(p->>'cta_label'),''),
           cta_link = nullif(trim(p->>'cta_link'),''), repeat_each_login = coalesce((p->>'repeat_each_login')::boolean, repeat_each_login),
           ends_at = nullif(p->>'ends_at','')::timestamptz, updated_at = now()
     where id = v;
    if not found then raise exception 'الإعلان غير موجود'; end if;
    -- edited content: show it again to everyone
    if coalesce((p->>'reshow')::boolean, false) then delete from public.announcement_views where announcement_id = v; end if;
  end if;
  perform public._log(case when p_id is null then 'create' else 'update' end, 'announcements', v::text, p, null, 'إعلان استثنائي');
  return v;
end $$;

create or replace function public.admin_end_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_manager();
  update public.announcements set status = 'ended', ends_at = coalesce(least(ends_at, now()), now()), updated_at = now() where id = p_id;
  perform public._log('update', 'announcements', p_id::text, jsonb_build_object('status', 'ended'), null, 'إنهاء إعلان');
end $$;

create or replace function public.admin_delete_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_manager();
  delete from public.announcements where id = p_id;
  perform public._log('delete', 'announcements', p_id::text, null, null, 'حذف إعلان');
end $$;

revoke all on function public._ann_json(public.announcements) from public, anon, authenticated;
revoke all on function public.current_announcement(), public.mark_announcement_seen(uuid), public.admin_list_announcements(),
  public.admin_save_announcement(jsonb, uuid), public.admin_end_announcement(uuid), public.admin_delete_announcement(uuid) from public, anon;
grant execute on function public.current_announcement(), public.mark_announcement_seen(uuid), public.admin_list_announcements(),
  public.admin_save_announcement(jsonb, uuid), public.admin_end_announcement(uuid), public.admin_delete_announcement(uuid) to authenticated;
