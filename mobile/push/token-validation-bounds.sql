-- Fix PostgreSQL repetition bound without relaxing token validation.
ALTER TABLE ravn_push_private.devices DROP CONSTRAINT devices_token_check, ADD CONSTRAINT devices_token_check CHECK (token ~ '^[0-9a-f]+$' AND length(token) BETWEEN 32 AND 512 AND length(token)%2=0);
CREATE OR REPLACE FUNCTION public.ravn_ios_push_register(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid:=auth.uid();
  sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
  d ravn_push_private.devices%rowtype;
  is_owner boolean;
  added integer;
begin
  if uid is null or sid is null or not exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=sid and s.user_id=uid and (s.not_after is null or s.not_after>now())
      and u.email_confirmed_at is not null
  ) then raise exception 'Active verified session required' using errcode='42501'; end if;
  if p_token is null or p_token !~ '^[0-9a-f]+$' or length(p_token) not between 32 and 512 or length(p_token)%2<>0 then
    raise exception 'Invalid device token' using errcode='22023';
  end if;
  -- The device is bound only to this authenticated session. Never accept a client user id.
  if not exists(select 1 from ravn_push_private.devices where token=p_token and user_id=uid)
     and (select count(*) from ravn_push_private.devices where user_id=uid and active and expires_at>now())>=10 then
    raise exception 'Device limit reached' using errcode='22023';
  end if;
  insert into ravn_push_private.devices as saved(token,user_id,session_id)
  values(p_token,uid,sid)
  on conflict(token) do update set
    binding_id=case when saved.user_id=excluded.user_id and saved.session_id=excluded.session_id and saved.active then saved.binding_id else gen_random_uuid() end,
    user_id=excluded.user_id, session_id=excluded.session_id, active=true,
    last_seen=now(),expires_at=now()+interval '30 days'
  returning * into d;
  is_owner:=exists(select 1 from ravn_private.site_owner o where o.user_id=uid);
  -- Only the owner, only the initial registration for this binding, and only test mode.
  if is_owner and (select mode from ravn_push_private.config where singleton)='test' then
    insert into ravn_push_private.jobs(device_id,binding_id,kind,bucket,available_at)
    values(d.id,d.binding_id,'test',0,now()+interval '30 seconds')
    on conflict do nothing;
    get diagnostics added=row_count;
  end if;
  return jsonb_build_object('registered',true,'owner_test_queued',coalesce(added,0)>0,'delivery_active',(select mode='live' from ravn_push_private.config where singleton));
end $function$;
REVOKE ALL ON FUNCTION public.ravn_ios_push_register(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ravn_ios_push_register(text) TO authenticated;
