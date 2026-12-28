
-- Preparation only: the existing launch_at stays unchanged until the checkout and native purchase paths are verified.
alter table ravn_private.repbook_access_attempts add column if not exists stripe_session text;
alter table ravn_private.repbook_access_attempts add column if not exists stripe_payment text;
create unique index if not exists repbook_stripe_session_unique on ravn_private.repbook_access_attempts(stripe_session) where stripe_session is not null;
create unique index if not exists repbook_stripe_payment_unique on ravn_private.repbook_access_attempts(stripe_payment) where stripe_payment is not null;

create or replace function public.ravn_repbook_stripe_attempt(p_member uuid,p_attempt uuid,p_payment text)
returns jsonb language sql stable set search_path='' as $$
select coalesce((select jsonb_build_object('id',a.id,'member',a.member,'provider',a.provider,'opened_at',a.opened_at,
 'closed',a.closed_at is not null,'outcome',a.outcome,'session',a.stripe_session,'payment',a.stripe_payment)
 from ravn_private.repbook_access_attempts a
 where a.provider='stripe' and
 ((p_attempt is not null and a.id=p_attempt and (p_member is null or a.member=p_member))
  or (p_attempt is null and p_payment is not null and a.stripe_payment=p_payment)
  or (p_attempt is null and p_payment is null and a.member=p_member and a.closed_at is null))
 limit 1),'{}'::jsonb)
$$;

create or replace function public.ravn_repbook_stripe_link(p_member uuid,p_attempt uuid,p_session text)
returns boolean language plpgsql set search_path='' as $$
begin
 if p_member is null or p_attempt is null or p_session is null or p_session !~ '^cs_live_[A-Za-z0-9]+$' then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_member::text,499));
 update ravn_private.repbook_access_attempts set stripe_session=p_session
 where id=p_attempt and member=p_member and provider='stripe' and (stripe_session is null or stripe_session=p_session) and closed_at is null;
 return found or exists(select 1 from ravn_private.repbook_access_attempts where id=p_attempt and member=p_member and provider='stripe' and stripe_session=p_session);
end
$$;

create or replace function public.ravn_repbook_stripe_result(p_member uuid,p_attempt uuid,p_session text,p_payment text,p_result text,p_observed timestamptz)
returns boolean language plpgsql set search_path='' as $$
declare a ravn_private.repbook_access_attempts%rowtype;
begin
 if p_member is null or p_attempt is null or p_session is null or p_result is null or p_result not in ('paid','cancelled','revoked') or p_observed is null
 or p_observed not between statement_timestamp()-interval '10 minutes' and statement_timestamp()+interval '1 minute' then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_member::text,499));
 select * into a from ravn_private.repbook_access_attempts where id=p_attempt and member=p_member and provider='stripe' and stripe_session=p_session for update;
 if not found then return false; end if;
 if p_result='cancelled' then
   if a.closed_at is not null then return a.outcome='cancelled'; end if;
   return public.ravn_repbook_finish_checkout(p_member,'stripe',p_attempt,'cancelled',null);
 end if;
 if p_payment is null or p_payment !~ '^pi_[A-Za-z0-9]+$' or (a.stripe_payment is not null and a.stripe_payment<>p_payment) or a.outcome='cancelled' then return false; end if;
 if p_result='revoked' and a.outcome is distinct from 'paid' then return false; end if;
 if p_result='paid' and a.closed_at is null and exists(select 1 from ravn_private.repbook_access_receipts r where r.member=p_member and r.environment='production' and r.verified_active and not (r.provider='stripe' and r.receipt_ref=p_payment)) then
   raise exception 'Existing verified purchase requires reconciliation';
 end if;
 if not public.ravn_repbook_access_receipt('stripe','production',p_payment,p_member,p_result='paid',p_observed) then return false; end if;
 update ravn_private.repbook_access_attempts set stripe_payment=p_payment where id=p_attempt;
 if a.closed_at is not null then return a.outcome='paid'; end if;
 return public.ravn_repbook_finish_checkout(p_member,'stripe',p_attempt,'paid',p_payment);
end
$$;
revoke all on function public.ravn_repbook_stripe_attempt(uuid,uuid,text),public.ravn_repbook_stripe_link(uuid,uuid,text),public.ravn_repbook_stripe_result(uuid,uuid,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.ravn_repbook_stripe_attempt(uuid,uuid,text),public.ravn_repbook_stripe_link(uuid,uuid,text),public.ravn_repbook_stripe_result(uuid,uuid,text,text,text,timestamptz) to service_role;
