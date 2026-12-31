-- Test fixture for the existing shared reservation/status/receipt contracts; no data or credentials.
CREATE OR REPLACE FUNCTION public.ravn_repbook_access_receipt(p_provider text, p_environment text, p_reference text, p_member uuid, p_active boolean, p_observed timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if p_provider is null or p_provider not in ('stripe','apple','google') or p_environment is null or p_environment not in ('production','sandbox') or p_reference is null or length(p_reference) not between 1 and 512 or p_member is null or p_active is null or p_observed is null or p_observed not between statement_timestamp()-interval '10 minutes' and statement_timestamp()+interval '1 minute' then return false;end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_member::text,499));
  insert into ravn_private.repbook_access_receipts as r(provider,environment,receipt_ref,member,verified_active,observed_at)
  values(p_provider,p_environment,p_reference,p_member,p_active,p_observed)
  on conflict(provider,environment,receipt_ref) do update set verified_active=excluded.verified_active,observed_at=excluded.observed_at
  where r.member=excluded.member and r.observed_at<=excluded.observed_at;
  return found;
end $function$
;
CREATE OR REPLACE FUNCTION public.ravn_repbook_access_status(p_member uuid, p_created timestamp with time zone, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce((select jsonb_build_object(
    'required',s.launch_at is not null and s.launch_at<=statement_timestamp(),
    'grandfathered',s.launch_at is not null and p_created<s.launch_at and p_confirmed is true,
    'paid',exists(select 1 from ravn_private.repbook_access_receipts r where r.member=p_member and r.environment='production' and r.verified_active),
    'access',p_confirmed is true and p_created is not null and (s.launch_at is null or s.launch_at>statement_timestamp() or p_created<s.launch_at or exists(select 1 from ravn_private.repbook_access_receipts r where r.member=p_member and r.environment='production' and r.verified_active)),
    'fee_pence',499,'recurring',false)
    from ravn_private.repbook_access_settings s where p_member is not null and s.singleton),'{"access":false,"required":false,"paid":false,"grandfathered":false,"fee_pence":499,"recurring":false}'::jsonb)
$function$
;
CREATE OR REPLACE FUNCTION public.ravn_repbook_finish_checkout(p_member uuid, p_provider text, p_attempt uuid, p_outcome text, p_receipt text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if p_member is null or p_provider is null or p_attempt is null or p_outcome is null or p_outcome not in ('paid','cancelled') then return false;end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_member::text,499));
  if p_outcome='paid' and not exists(select 1 from ravn_private.repbook_access_receipts r where r.member=p_member and r.provider=p_provider and r.environment='production' and r.receipt_ref=p_receipt and r.verified_active) then return false;end if;
  if p_outcome='cancelled' and p_receipt is not null then return false;end if;
  update ravn_private.repbook_access_attempts set closed_at=statement_timestamp(),outcome=p_outcome,receipt_ref=p_receipt
    where id=p_attempt and member=p_member and provider=p_provider and closed_at is null;
  return found;
end $function$
;
CREATE OR REPLACE FUNCTION public.ravn_repbook_reserve_checkout(p_member uuid, p_created timestamp with time zone, p_confirmed boolean, p_provider text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare account_status jsonb; pending ravn_private.repbook_access_attempts%rowtype; new_id uuid;
begin
  if p_member is null or p_created is null or p_confirmed is distinct from true or
     p_provider is null or p_provider not in ('stripe','apple','google') then
    return jsonb_build_object('state','denied');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_member::text,499));
  account_status:=public.ravn_repbook_access_status(p_member,p_created,p_confirmed);
  if account_status->>'required'<>'true' then return jsonb_build_object('state','not_launched');end if;
  if account_status->>'access'='true' then return jsonb_build_object('state','already_unlocked');end if;
  select * into pending from ravn_private.repbook_access_attempts where member=p_member and closed_at is null;
  if found then
    -- A pending attempt must NEVER trigger a fresh payment. Only the same provider
    -- can look up or resume its original payment session using this idempotency ID.
    return jsonb_build_object('state','pending','provider',pending.provider,'attempt_id',pending.id);
  end if;
  insert into ravn_private.repbook_access_attempts(member,provider) values(p_member,p_provider) returning id into new_id;
  return jsonb_build_object('state','reserved','provider',p_provider,'attempt_id',new_id,'fee_pence',499,'recurring',false);
end $function$
;
