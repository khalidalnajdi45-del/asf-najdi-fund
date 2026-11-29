-- =====================================================================
-- ماليتي: the categoriser learns from the member.
--  * Re-categorising a bank-SMS transaction can teach a merchant rule
--    («الوادي» → قهوة); every later SMS from that merchant follows it.
--  * Coffee is split out of «مطاعم ومقاهي» into its own category «قهوة».
-- =====================================================================

-- ------------------------------------------------------------ merchant key
-- Same normalisation as merchantKey() in src/lib/bank-sms.ts: lower-case, drop digits and
-- branch/terminal punctuation, collapse spaces.  «STARBUCKS #123 RIYADH» → «starbucks riyadh».
create or replace function public._pf_mkey(p text) returns text
language sql immutable set search_path = public as $$
  select nullif(trim(regexp_replace(regexp_replace(lower(coalesce(p, '')), '[0-9٠-٩#*_./\\:+-]+', ' ', 'g'), '\s+', ' ', 'g')), '')
$$;

create table if not exists public.pf_merchant_rules (
  user_id     uuid not null,
  kind        text not null check (kind in ('income','expense')),
  merchant    text not null check (length(merchant) <= 160),
  label       text,
  category_id uuid not null references public.pf_categories(id) on delete cascade,
  hits        int not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (user_id, kind, merchant)
);
alter table public.pf_merchant_rules enable row level security;
revoke all on public.pf_merchant_rules from public, anon, authenticated;

create or replace function public._pf_rule_cat(p_uid uuid, p_kind text, p_note text) returns uuid
language sql stable security definer set search_path = public as $$
  select category_id from public.pf_merchant_rules
   where user_id = p_uid and kind = p_kind and merchant = public._pf_mkey(p_note)
$$;

-- ------------------------------------------------------------ coffee split
create or replace function public._pf_ensure(p_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.pf_categories where user_id = p_uid) then return; end if;
  insert into public.pf_categories(user_id, kind, name, color, sort) values
    (p_uid,'expense','مصروف البيت','#1f5f4a',1),
    (p_uid,'expense','بقالة وتموين','#3f8a6e',2),
    (p_uid,'expense','مطاعم','#c9a227',3),
    (p_uid,'expense','قهوة','#8b5a3c',4),
    (p_uid,'expense','مواصلات ووقود','#b5673f',5),
    (p_uid,'expense','فواتير واتصالات','#6f5aa0',6),
    (p_uid,'expense','سكن وإيجار','#2f4858',7),
    (p_uid,'expense','تعليم','#4f7cac',8),
    (p_uid,'expense','صحة','#c0504d',9),
    (p_uid,'expense','تسوق وملابس','#d08c60',10),
    (p_uid,'expense','مناسبات العائلة','#8e6c8a',11),
    (p_uid,'expense','سفر وترفيه','#5b9aa0',12),
    (p_uid,'expense','التزامات الصندوق','#a8842c',13),
    (p_uid,'expense','أخرى','#8a8f98',99),
    (p_uid,'income','الراتب','#1f5f4a',1),
    (p_uid,'income','دخل إضافي','#c9a227',2),
    (p_uid,'income','أخرى','#8a8f98',99);
end $$;

-- existing users: rename «مطاعم ومقاهي» → «مطاعم», add «قهوة», move coffee purchases across
do $$
declare r record; v_coffee uuid;
begin
  for r in select distinct user_id from public.pf_categories loop
    update public.pf_categories set name = 'مطاعم'
     where user_id = r.user_id and kind = 'expense' and name = 'مطاعم ومقاهي'
       and not exists (select 1 from public.pf_categories x where x.user_id = r.user_id and x.kind = 'expense' and x.name = 'مطاعم');
    select id into v_coffee from public.pf_categories where user_id = r.user_id and kind = 'expense' and name = 'قهوة';
    if v_coffee is null then
      insert into public.pf_categories(user_id, kind, name, color, sort) values (r.user_id, 'expense', 'قهوة', '#8b5a3c', 3)
      returning id into v_coffee;
    end if;
    update public.pf_transactions t set category_id = v_coffee
      from public.pf_categories c
     where c.id = t.category_id and t.user_id = r.user_id and c.name = 'مطاعم' and t.kind = 'expense'
       and t.note ~* '(starbucks|ستاربكس|كافيه|كوفي|cafe|café|coffee|قهوة|dunkin|دانكن|tim hortons|تيم هورتنز|barns|بارنز|dr\.? ?cafe|د\.? ?كيف|half million|هاف مليون|overdose|اوفردوز|brew ?92|arabica|ارابيكا|joffrey|جوفري|java time|جافا تايم|محمصة|roaster|كوفي شوب|specialty)';
  end loop;
end $$;

-- ------------------------------------------------------------ learning
/** Use the transaction's merchant + category as a rule, and (optionally) re-file earlier ones from the same merchant. */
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
    return 0;
  end if;
  if (select count(*) from public.pf_merchant_rules where user_id = v_uid) >= 2000 then raise exception 'وصلت للحد الأعلى من القواعد'; end if;
  insert into public.pf_merchant_rules(user_id, kind, merchant, label, category_id)
  values (v_uid, t.kind, k, left(trim(t.note), 160), t.category_id)
  on conflict (user_id, kind, merchant) do update set category_id = excluded.category_id, label = excluded.label, updated_at = now();
  if coalesce(p_apply_past, true) then
    update public.pf_transactions x set category_id = t.category_id
     where x.user_id = v_uid and x.kind = t.kind and x.id <> t.id and x.recurring_id is null
       and public._pf_mkey(x.note) = k and x.category_id is distinct from t.category_id;
    get diagnostics n = row_count;
  end if;
  return n;
end $$;

create or replace function public.pf_forget_rule(p_kind text, p_merchant text) returns void
language sql security definer set search_path = public as $$
  delete from public.pf_merchant_rules where user_id = public._pf_uid() and kind = p_kind and merchant = p_merchant
$$;

create or replace function public.pf_rules() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'merchant', r.merchant, 'label', r.label, 'category_id', r.category_id,
                                               'category', c.name, 'hits', r.hits) order by r.updated_at desc), '[]')
    from public.pf_merchant_rules r join public.pf_categories c on c.id = r.category_id
   where r.user_id = public._pf_uid()
$$;

-- SMS entries (paste or shortcut) follow a learned rule first
create or replace function public.pf_add_tx(p_kind text, p_amount numeric, p_category uuid, p_date date, p_note text default null, p_source text default 'manual')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public._pf_uid(); v uuid; v_cat uuid; v_rule uuid;
begin
  perform public._pf_ensure(v_uid);
  if p_kind not in ('income','expense') then raise exception 'نوع غير صالح'; end if;
  if coalesce(p_amount,0) <= 0 then raise exception 'المبلغ يجب أن يكون أكبر من صفر'; end if;
  if p_date is null or p_date > public.fund_today() + 366 then raise exception 'تاريخ غير صالح'; end if;
  if (select count(*) from public.pf_transactions where user_id = v_uid) >= 20000 then raise exception 'وصلت للحد الأعلى من العمليات'; end if;
  v_cat := public._pf_cat(v_uid, p_category, p_kind);
  if p_source = 'sms' and v_cat is null then
    v_rule := public._pf_rule_cat(v_uid, p_kind, p_note);
    if v_rule is not null then
      v_cat := v_rule;
      update public.pf_merchant_rules set hits = hits + 1 where user_id = v_uid and kind = p_kind and merchant = public._pf_mkey(p_note);
    end if;
  end if;
  insert into public.pf_transactions(user_id, kind, amount, category_id, note, tx_date, source)
  values (v_uid, p_kind, round(p_amount, 2), v_cat, nullif(left(trim(p_note), 160), ''), p_date, case when p_source = 'sms' then 'sms' else 'manual' end)
  returning id into v;
  if p_kind = 'expense' then perform public._pf_budget_check(v_uid, v_cat, p_date); end if;
  return v;
end $$;

create or replace function public.pf_capture(p_key_hash text, p_kind text, p_amount numeric, p_cat_name text, p_date date, p_note text, p_sms_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v uuid; v_cat uuid; v_name text; d date := coalesce(p_date, public.fund_today());
begin
  select user_id into v_uid from public.pf_settings where capture_hash = p_key_hash;
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'المفتاح غير صحيح — أنشئ مفتاحاً جديداً من ماليتي'); end if;
  if (select count(*) from public.pf_transactions where user_id = v_uid and source = 'sms' and created_at > now() - interval '1 day') >= 200 then
    return jsonb_build_object('ok', false, 'error', 'تجاوزت الحد اليومي');
  end if;
  if p_kind not in ('income','expense') or coalesce(p_amount, 0) <= 0 or p_amount >= 100000000 then return jsonb_build_object('ok', false, 'error', 'بيانات غير صالحة'); end if;
  perform public._pf_ensure(v_uid);
  v_cat := public._pf_rule_cat(v_uid, p_kind, p_note);
  if v_cat is not null then
    update public.pf_merchant_rules set hits = hits + 1 where user_id = v_uid and kind = p_kind and merchant = public._pf_mkey(p_note);
  else
    select id into v_cat from public.pf_categories where user_id = v_uid and kind = p_kind and name = p_cat_name;
  end if;
  select name into v_name from public.pf_categories where id = v_cat;
  insert into public.pf_transactions(user_id, kind, amount, category_id, note, tx_date, source, sms_hash)
  values (v_uid, p_kind, round(p_amount, 2), v_cat, nullif(left(trim(p_note), 160), ''), least(d, public.fund_today()), 'sms', p_sms_hash)
  on conflict (user_id, sms_hash) where sms_hash is not null do nothing
  returning id into v;
  if v is null then return jsonb_build_object('ok', true, 'duplicate', true); end if;
  perform public._pf_notify(v_uid, 'pf_capture', case when p_kind = 'income' then 'سُجّل دخل ' else 'سُجّل مصروف ' end || to_char(p_amount, 'FM999,999,990.00') || ' ريال',
    coalesce(nullif(trim(p_note), ''), 'من رسالة البنك') || coalesce(' · ' || v_name, ''), 'pfc-' || v);
  if p_kind = 'expense' then perform public._pf_budget_check(v_uid, v_cat, d); end if;
  return jsonb_build_object('ok', true, 'id', v, 'category', v_name);
end $$;

revoke all on function public._pf_mkey(text), public._pf_rule_cat(uuid, text, text) from public, anon, authenticated;
revoke all on function public.pf_learn_from_tx(uuid, boolean), public.pf_forget_rule(text, text), public.pf_rules() from public, anon;
grant execute on function public.pf_learn_from_tx(uuid, boolean), public.pf_forget_rule(text, text), public.pf_rules() to authenticated;
