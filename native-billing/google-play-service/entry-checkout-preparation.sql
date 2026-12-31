-- Android permanent entry checkout. Staged only: do not enable launch_at or production flags.
-- Relies on existing service-only shared access/status/reservation/receipt RPCs.
create table if not exists ravn_private.google_entry_attempts (
 id uuid primary key, member uuid not null, -- retain hashed purchase binding across account deletion; follow receipt retention policy
 environment text not null check(environment in ('sandbox','production')),
 profile_hash text not null check(profile_hash ~ '^[a-f0-9]{64}$'),
 token_ref text check(token_ref ~ '^[a-f0-9]{64}$'), encrypted_token text,
 order_id text, terminal boolean not null default false, active boolean not null default false,
 observed_at timestamptz, created_at timestamptz not null default now(),
 unique(environment,profile_hash),unique(environment,token_ref)
);
alter table ravn_private.google_entry_attempts enable row level security;
revoke all on ravn_private.google_entry_attempts from public,anon,authenticated;
grant select,insert,update on ravn_private.google_entry_attempts to service_role;
create unique index if not exists google_entry_open_member on ravn_private.google_entry_attempts(member,environment) where not terminal;

create or replace function public.ravn_google_entry_status(p_member uuid,p_environment text,p_created timestamptz)
returns jsonb language plpgsql stable set search_path='' as $$
declare access_status jsonb; pending boolean; sandbox_paid boolean;
begin
 if p_member is null or p_created is null or p_environment is null or p_environment not in ('production','sandbox') then return jsonb_build_object('access',false,'required',false,'denied',true);end if;
 access_status:=public.ravn_repbook_access_status(p_member,p_created,true);
 if p_environment='sandbox' then
   select exists(select 1 from ravn_private.google_entry_attempts where member=p_member and environment='sandbox' and active),
          exists(select 1 from ravn_private.google_entry_attempts where member=p_member and environment='sandbox' and not terminal and not active) into sandbox_paid,pending;
   return jsonb_build_object('required',true,'access',sandbox_paid,'paid',sandbox_paid,'grandfathered',false,'pending',pending,'fee_pence',499,'recurring',false);
 end if;
 select exists(select 1 from ravn_private.repbook_access_attempts where member=p_member and closed_at is null) into pending;
 return access_status||jsonb_build_object('pending',pending);
end $$;

create or replace function public.ravn_google_entry_reserve(p_member uuid,p_environment text,p_created timestamptz)
returns jsonb language plpgsql set search_path='' as $$
declare a ravn_private.google_entry_attempts%rowtype; shared jsonb; id_new uuid; profile text;
begin
 if p_member is null or p_created is null or p_environment is null or p_environment not in ('sandbox','production') then return jsonb_build_object('state','denied');end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_member::text,499));
 if (public.ravn_google_entry_status(p_member,p_environment,p_created)->>'access')::boolean then return jsonb_build_object('state','already_unlocked');end if;
 select * into a from ravn_private.google_entry_attempts where member=p_member and environment=p_environment and not terminal;
 if found then return jsonb_build_object('state','pending');end if;
 if p_environment='production' then
  shared:=public.ravn_repbook_reserve_checkout(p_member,p_created,true,'google');
  if shared->>'state'<>'reserved' then return shared-'attempt_id';end if;
  id_new:=(shared->>'attempt_id')::uuid;
 else id_new:=pg_catalog.gen_random_uuid();end if;
 profile:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(id_new::text,'UTF8')),'hex');
 insert into ravn_private.google_entry_attempts(id,member,environment,profile_hash) values(id_new,p_member,p_environment,profile);
 return jsonb_build_object('state','reserved','attempt_id',id_new);
end $$;

create or replace function public.ravn_google_entry_find(p_member uuid,p_environment text,p_profile text)
returns uuid language sql stable set search_path='' as $$
 select id from ravn_private.google_entry_attempts where member=p_member and environment=p_environment and profile_hash=p_profile
$$;

create or replace function public.ravn_google_entry_owner(p_environment text,p_reference text)
returns uuid language sql stable set search_path='' as $$
 select member from ravn_private.google_entry_attempts where environment=p_environment and token_ref=p_reference
$$;

-- Full refund/void tombstones are retained before claim and survive restore/replay.
create table if not exists ravn_private.google_entry_voids (
 environment text not null check(environment in ('sandbox','production')),
 token_ref text not null check(token_ref ~ '^[a-f0-9]{64}$'), order_id text not null,
 observed_at timestamptz not null default now(), primary key(environment,token_ref)
);
alter table ravn_private.google_entry_voids enable row level security;
revoke all on ravn_private.google_entry_voids from public,anon,authenticated;
grant select,insert,update on ravn_private.google_entry_voids to service_role;
create or replace function public.ravn_google_entry_result(p_member uuid,p_environment text,p_attempt uuid,p_reference text,p_encrypted text,p_order text,p_active boolean,p_observed timestamptz,p_terminal boolean)
returns boolean language plpgsql set search_path='' as $$
declare a ravn_private.google_entry_attempts%rowtype; shared ravn_private.repbook_access_attempts%rowtype;
begin
 if p_member is null or p_environment is null or p_environment not in ('sandbox','production') or p_attempt is null or p_reference is null or p_reference !~ '^[a-f0-9]{64}$'
 or p_encrypted is null or p_encrypted !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$' or p_active is null or p_terminal is null
 or p_observed is null or p_observed not between statement_timestamp()-interval '10 minutes' and statement_timestamp()+interval '1 minute'
 or (p_active and (p_terminal or p_order is null or p_order !~ '^GPA\.[0-9A-Za-z.-]{4,100}$')) then return false;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_environment||':'||p_reference,500));
 if exists(select 1 from ravn_private.google_entry_voids where environment=p_environment and token_ref=p_reference) then return false;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_member::text,499));
 select * into a from ravn_private.google_entry_attempts where id=p_attempt and member=p_member and environment=p_environment for update;
 if not found or (a.token_ref is not null and a.token_ref<>p_reference) or (a.order_id is not null and p_order is not null and a.order_id<>p_order)
 or (a.observed_at is not null and a.observed_at>p_observed) or (a.terminal and not p_terminal) then return false;end if;
 if p_environment='production' then
   select * into shared from ravn_private.repbook_access_attempts where id=p_attempt and member=p_member and provider='google' for update;
   if not found or (shared.outcome='cancelled' and not p_terminal) then return false;end if;
   if p_active and exists(select 1 from ravn_private.repbook_access_receipts where member=p_member and environment='production' and verified_active and not(provider='google' and receipt_ref=p_reference)) then return false;end if;
 end if;
 if not public.ravn_repbook_access_receipt('google',p_environment,p_reference,p_member,p_active,p_observed) then return false;end if;
 update ravn_private.google_entry_attempts set token_ref=p_reference,encrypted_token=p_encrypted,order_id=coalesce(order_id,p_order),active=p_active,terminal=p_terminal,observed_at=p_observed where id=p_attempt;
 if p_environment='production' and shared.closed_at is null then
   if p_active then
     if not public.ravn_repbook_finish_checkout(p_member,'google',p_attempt,'paid',p_reference) then raise exception 'Cannot finalize verified entry';end if;
   elsif p_terminal then
     if not public.ravn_repbook_finish_checkout(p_member,'google',p_attempt,'cancelled',null) then raise exception 'Cannot close cancelled entry';end if;
   end if;
 end if;
 return true;
end $$;

revoke all on function public.ravn_google_entry_status(uuid,text,timestamptz),public.ravn_google_entry_reserve(uuid,text,timestamptz),public.ravn_google_entry_find(uuid,text,text),public.ravn_google_entry_owner(text,text),public.ravn_google_entry_result(uuid,text,uuid,text,text,text,boolean,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.ravn_google_entry_status(uuid,text,timestamptz),public.ravn_google_entry_reserve(uuid,text,timestamptz),public.ravn_google_entry_find(uuid,text,text),public.ravn_google_entry_owner(text,text),public.ravn_google_entry_result(uuid,text,uuid,text,text,text,boolean,timestamptz,boolean) to service_role;

create or replace function public.ravn_google_entry_void(p_environment text,p_reference text,p_order text)
returns boolean language plpgsql set search_path='' as $$
declare a ravn_private.google_entry_attempts%rowtype; member_id uuid;
begin
 if p_environment is null or p_environment not in ('production','sandbox') or p_reference is null or p_reference !~ '^[a-f0-9]{64}$' or p_order is null or p_order !~ '^GPA\.[0-9A-Za-z.-]{4,100}$' then return false;end if;
 -- Serialize on token independently of the owning member; no clear-text token stored.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_environment||':'||p_reference,500));
 insert into ravn_private.google_entry_voids(environment,token_ref,order_id) values(p_environment,p_reference,p_order)
 on conflict(environment,token_ref) do nothing;
 if not exists(select 1 from ravn_private.google_entry_voids where environment=p_environment and token_ref=p_reference and order_id=p_order) then return false;end if;
 select member into member_id from ravn_private.google_entry_attempts where environment=p_environment and token_ref=p_reference;
 if member_id is null then return true;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(member_id::text,499));
 select * into a from ravn_private.google_entry_attempts where environment=p_environment and token_ref=p_reference for update;
 if a.order_id is not null and a.order_id<>p_order then return false;end if;
 if not public.ravn_repbook_access_receipt('google',p_environment,p_reference,a.member,false,statement_timestamp()) then return false;end if;
 update ravn_private.google_entry_attempts set active=false,terminal=true,observed_at=statement_timestamp(),order_id=coalesce(order_id,p_order) where id=a.id;
 if p_environment='production' then
  if exists(select 1 from ravn_private.repbook_access_attempts where id=a.id and member=a.member and provider='google' and closed_at is null) then
   if not public.ravn_repbook_finish_checkout(a.member,'google',a.id,'cancelled',null) then raise exception 'Cannot close refunded entry';end if;
  end if;
 end if;
 return true;
end $$;
revoke all on function public.ravn_google_entry_void(text,text,text) from public,anon,authenticated;
grant execute on function public.ravn_google_entry_void(text,text,text) to service_role;
