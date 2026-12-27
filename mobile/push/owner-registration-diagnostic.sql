-- Owner-only, temporary diagnostics; no device token, message, key or personal detail.
create table ravn_push_private.registration_diagnostic (
 stage text primary key check(stage in ('sync_started','bridge_granted','bridge_denied','bridge_prompt','bridge_unknown','bridge_failed','apns_idle','apns_requesting','apns_registered_no_token','apns_failed_entitlement','apns_failed_other','apns_token_ready','session_missing','session_mismatch','register_rejected','register_42501','register_22023','register_pgrst202','register_success','sync_error')),
 seen_at timestamptz not null default now(),
 occurrences bigint not null default 1 check(occurrences>0)
);
alter table ravn_push_private.registration_diagnostic enable row level security;
revoke all on ravn_push_private.registration_diagnostic from public,anon,authenticated,service_role;
create function public.ravn_ios_push_diagnostic(p_stage text)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
begin
 if uid is null or sid is null or (select mode from ravn_push_private.config where singleton)<>'test' or not exists(select 1 from ravn_private.site_owner o where o.user_id=uid) or not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=sid and s.user_id=uid and u.email_confirmed_at is not null and (s.not_after is null or s.not_after>now())) then return false; end if;
 if p_stage not in ('sync_started','bridge_granted','bridge_denied','bridge_prompt','bridge_unknown','bridge_failed','apns_idle','apns_requesting','apns_registered_no_token','apns_failed_entitlement','apns_failed_other','apns_token_ready','session_missing','session_mismatch','register_rejected','register_42501','register_22023','register_pgrst202','register_success','sync_error') then return false; end if;
 insert into ravn_push_private.registration_diagnostic as d(stage) values(p_stage) on conflict(stage) do update set seen_at=now(),occurrences=d.occurrences+1;
 return true;
end $$;
revoke all on function public.ravn_ios_push_diagnostic(text) from public,anon,authenticated,service_role;
grant execute on function public.ravn_ios_push_diagnostic(text) to authenticated;
