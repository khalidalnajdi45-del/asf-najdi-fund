-- =====================================================================
-- ماليتي: shared merchant learning.
--  When a member files a merchant under one of the standard categories
--  («الوادي» → قهوة), that choice counts as a vote. Members who have no
--  rule of their own for that merchant get the category most members chose.
--  Only the merchant key + standard category name are shared — never who
--  voted, amounts, dates or custom category names.
-- =====================================================================

create table if not exists public.pf_merchant_votes (
  user_id       uuid not null,
  kind          text not null check (kind in ('income','expense')),
  merchant      text not null check (length(merchant) <= 160),
  category_name text not null,
  updated_at    timestamptz not null default now(),
  primary key (user_id, kind, merchant)
);
create index if not exists pf_merchant_votes_m on public.pf_merchant_votes(kind, merchant);
alter table public.pf_merchant_votes enable row level security;
revoke all on public.pf_merchant_votes from public, anon, authenticated;

-- the standard category names every member has (custom names stay private)
create or replace function public._pf_std_names() returns text[]
language sql immutable as $$
  select array['مصروف البيت','بقالة وتموين','مطاعم','قهوة','مواصلات ووقود','فواتير واتصالات','سكن وإيجار','تعليم','صحة',
               'تسوق وملابس','مناسبات العائلة','سفر وترفيه','التزامات الصندوق','أخرى','الراتب','دخل إضافي']
$$;

-- personal rule first, then what most members chose for this merchant
create or replace function public._pf_rule_cat(p_uid uuid, p_kind text, p_note text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare k text := public._pf_mkey(p_note); v uuid; n text;
begin
  if k is null then return null; end if;
  select category_id into v from public.pf_merchant_rules where user_id = p_uid and kind = p_kind and merchant = k;
  if v is not null then return v; end if;
  select category_name into n from public.pf_merchant_votes
   where kind = p_kind and merchant = k and user_id <> p_uid
   group by category_name order by count(*) desc, max(updated_at) desc limit 1;
  if n is null then return null; end if;
  select id into v from public.pf_categories where user_id = p_uid and kind = p_kind and name = n;
  return v;
end $$;

create or replace function public._pf_vote(p_uid uuid, p_kind text, p_key text, p_cat uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n text;
begin
  select name into n from public.pf_categories where id = p_cat and user_id = p_uid;
  if n is null or not (n = any(public._pf_std_names())) then
    delete from public.pf_merchant_votes where user_id = p_uid and kind = p_kind and merchant = p_key;
  else
    insert into public.pf_merchant_votes(user_id, kind, merchant, category_name) values (p_uid, p_kind, p_key, n)
    on conflict (user_id, kind, merchant) do update set category_name = excluded.category_name, updated_at = now();
  end if;
end $$;

create or replace function public.pf_learn_from_tx(p_id uuid, p_apply_past boolean default true) returns int
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public._pf_uid(); t public.pf_transactions; k text; n int := 0;
begin
  select * into t from public.pf_transactions where id = p_id and user_id = v_uid;
  if t.id is null then raise exception 'العملية غير موجودة'; end if;
  k := public._pf_mkey(t.note);
  if k is null then raise exception 'لا يوجد اسم متجر في هذه العملية'; end if;
  if t.category_id is null then
    delete from public.pf_merchant_rules where user_id = v_uid and kind = t.kind and merchant = k;
    delete from public.pf_merchant_votes where user_id = v_uid and kind = t.kind and merchant = k;
    return 0;
  end if;
  if (select count(*) from public.pf_merchant_rules where user_id = v_uid) >= 2000 then raise exception 'وصلت للحد الأعلى من القواعد'; end if;
  insert into public.pf_merchant_rules(user_id, kind, merchant, label, category_id)
  values (v_uid, t.kind, k, left(trim(t.note), 160), t.category_id)
  on conflict (user_id, kind, merchant) do update set category_id = excluded.category_id, label = excluded.label, updated_at = now();
  perform public._pf_vote(v_uid, t.kind, k, t.category_id);
  if coalesce(p_apply_past, true) then
    update public.pf_transactions x set category_id = t.category_id
     where x.user_id = v_uid and x.kind = t.kind and x.id <> t.id and x.recurring_id is null
       and public._pf_mkey(x.note) = k and x.category_id is distinct from t.category_id;
    get diagnostics n = row_count;
  end if;
  return n;
end $$;

create or replace function public.pf_forget_rule(p_kind text, p_merchant text) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.pf_merchant_rules where user_id = public._pf_uid() and kind = p_kind and merchant = p_merchant;
  delete from public.pf_merchant_votes where user_id = public._pf_uid() and kind = p_kind and merchant = p_merchant;
end $$;

-- pasted messages: suggest a category per merchant (own rule, then the members' choice)
create or replace function public.pf_suggest(p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := public._pf_uid(); r jsonb; out jsonb := '[]';
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then raise exception 'طلب غير صالح'; end if;
  for r in select * from jsonb_array_elements(p_items) loop
    out := out || jsonb_build_array(public._pf_rule_cat(v_uid, r->>'kind', r->>'merchant'));
  end loop;
  return out;
end $$;

-- existing personal rules count as votes
insert into public.pf_merchant_votes(user_id, kind, merchant, category_name)
select r.user_id, r.kind, r.merchant, c.name from public.pf_merchant_rules r join public.pf_categories c on c.id = r.category_id
 where c.name = any(public._pf_std_names())
on conflict do nothing;

revoke all on function public._pf_rule_cat(uuid, text, text), public._pf_vote(uuid, text, text, uuid), public._pf_std_names() from public, anon, authenticated;
revoke all on function public.pf_learn_from_tx(uuid, boolean), public.pf_forget_rule(text, text), public.pf_suggest(jsonb) from public, anon;
grant execute on function public.pf_learn_from_tx(uuid, boolean), public.pf_forget_rule(text, text), public.pf_suggest(jsonb) to authenticated;
