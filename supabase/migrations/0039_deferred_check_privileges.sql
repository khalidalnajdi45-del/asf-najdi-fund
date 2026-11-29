-- =====================================================================
-- Fix: «غير مصرح بهذه العملية (trg_check_entry_balanced_by_id)».
-- The journal-entry checks are DEFERRED constraint triggers, so on Postgres 15 they run at COMMIT
-- as the calling role (authenticated), after the SECURITY DEFINER API function has returned.
-- trg_check_entry_has_lines called a helper that 0006 revoked from authenticated → every
-- posting from the app failed at commit. The check is now inlined (no function call needed),
-- and both trigger functions run as their owner.
-- =====================================================================
create or replace function public.trg_check_entry_has_lines() returns trigger
language plpgsql security definer set search_path = public as $$
declare d numeric; c numeric; n int;
begin
  select coalesce(sum(debit),0), coalesce(sum(credit),0), count(*) into d, c, n
    from public.journal_entry_lines where entry_id = new.id;
  if n < 2 or d <> c then
    raise exception 'القيد % غير مكتمل أو غير متوازن', new.id;
  end if;
  return null;
end $$;

create or replace function public.trg_check_entry_balanced() returns trigger
language plpgsql security definer set search_path = public as $$
declare d numeric; c numeric; n int; eid uuid;
begin
  eid := new.entry_id;
  select coalesce(sum(debit),0), coalesce(sum(credit),0), count(*) into d, c, n
    from public.journal_entry_lines where entry_id = eid;
  if n < 2 then
    raise exception 'القيد % يجب أن يحتوي على سطرين على الأقل', eid;
  end if;
  if d <> c then
    raise exception 'القيد غير متوازن: مدين % ≠ دائن %', d, c;
  end if;
  return null;
end $$;

revoke all on function public.trg_check_entry_has_lines(), public.trg_check_entry_balanced() from public, anon, authenticated;
