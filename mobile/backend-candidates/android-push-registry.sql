-- Development candidate ONLY: do not apply to production before staging and native validation.
-- Independent Android token registry. No changes to existing iOS tables/functions or billing.
-- Delivery is disabled until the FCM worker, credentials and owner-only device test are ready.
begin;
create schema ravn_android_push_private;
revoke all on schema ravn_android_push_private from public, anon, authenticated, service_role;
grant usage on schema ravn_android_push_private to authenticated, service_role;

create table ravn_android_push_private.config (
  singleton boolean primary key default true check(singleton),
  mode text not null default 'disabled' check(mode in ('disabled','owner_test','live'))
);
insert into ravn_android_push_private.config(singleton) values(true);
create table ravn_android_push_private.devices (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check(length(token) between 32 and 1024 and token ~ '^[A-Za-z0-9_:.~-]+$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  binding_id uuid not null unique default gen_random_uuid(),
  active boolean not null default false,
  registered_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  expires_at timestamptz not null default now()
);
create index android_push_devices_user_active_idx on ravn_android_push_private.devices(user_id,expires_at) where active;
alter table ravn_android_push_private.config enable row level security;
alter table ravn_android_push_private.devices enable row level security;
revoke all on all tables in schema ravn_android_push_private from public,anon,authenticated,service_role;
-- There are deliberately no direct client table policies or grants.

create function ravn_android_push_private.register_token(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  sid uuid;
  session_until timestamptz;
  d ravn_android_push_private.devices%rowtype;
  delivery boolean:=false;
  lease_until timestamptz;
begin
  begin sid:=nullif(auth.jwt()->>'session_id','')::uuid;
  exception when invalid_text_representation then raise exception 'Active verified session required' using errcode='42501'; end;
  if uid is null or sid is null then raise exception 'Active verified session required' using errcode='42501'; end if;
  select s.not_after into session_until from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=sid and s.user_id=uid and (s.not_after is null or s.not_after>now()) and u.email_confirmed_at is not null;
  if not found then raise exception 'Active verified session required' using errcode='42501'; end if;
  if p_token is null or length(p_token) not between 32 and 1024 or p_token !~ '^[A-Za-z0-9_:.~-]+$' then
    raise exception 'Invalid device token' using errcode='22023';
  end if;
  -- Serialize per-member registrations so concurrent opt-ins cannot bypass the device limit.
  perform pg_advisory_xact_lock(hashtextextended('ravn-android-push/'||uid::text,0));
  select (c.mode='live' or (c.mode='owner_test' and exists(select 1 from ravn_private.site_owner o where o.user_id=uid)))
    into delivery from ravn_android_push_private.config c where c.singleton;
  delivery:=coalesce(delivery,false);
  lease_until:=least(now()+interval '30 days',coalesce(session_until,now()+interval '30 days'));
  -- Disabled mode does not retain new tokens or enable native delivery. Return an opaque, non-usable binding.
  if not delivery then
    update ravn_android_push_private.devices set active=false,binding_id=gen_random_uuid(),expires_at=now()
      where user_id=uid and session_id=sid and token=p_token and active;
    return jsonb_build_object('binding',gen_random_uuid(),'delivery_active',false,'expires_at',extract(epoch from now())::bigint);
  end if;
  if not exists(select 1 from ravn_android_push_private.devices where token=p_token and user_id=uid and active and expires_at>now())
      and (select count(*) from ravn_android_push_private.devices where user_id=uid and active and expires_at>now())>=10 then
    raise exception 'Device limit reached' using errcode='22023';
  end if;
  -- The only member/session identity is derived from the JWT and the live auth.sessions row.
  -- A rebind to a different member/session always rotates the binding and starts a new event window.
  insert into ravn_android_push_private.devices as saved(token,user_id,session_id,active,expires_at)
    values(p_token,uid,sid,true,lease_until)
    on conflict(token) do update set
      binding_id=case when saved.user_id=excluded.user_id and saved.session_id=excluded.session_id and saved.active and saved.expires_at>now()
        then saved.binding_id else gen_random_uuid() end,
      registered_at=case when saved.user_id=excluded.user_id and saved.session_id=excluded.session_id and saved.active and saved.expires_at>now()
        then saved.registered_at else now() end,
      user_id=excluded.user_id,session_id=excluded.session_id,active=true,last_seen=now(),expires_at=excluded.expires_at
    returning * into d;
  return jsonb_build_object('binding',d.binding_id,'delivery_active',true,'expires_at',floor(extract(epoch from d.expires_at))::bigint);
end $$;

create function ravn_android_push_private.unregister_token(p_binding uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid;
begin
  begin sid:=nullif(auth.jwt()->>'session_id','')::uuid;
  exception when invalid_text_representation then return false; end;
  if uid is null or sid is null or p_binding is null then return false; end if;
  -- Revocation is restricted to the single binding owned by the caller's still-valid session.
  if not exists(select 1 from auth.sessions s where s.id=sid and s.user_id=uid) then return false; end if;
  update ravn_android_push_private.devices set active=false,binding_id=gen_random_uuid(),expires_at=now()
    where user_id=uid and session_id=sid and binding_id=p_binding and active;
  return found;
end $$;

-- Public RPC wrappers run with caller permissions, privileged implementation remains in an unexposed schema.
create function public.ravn_android_push_register(p_token text)
returns jsonb language sql security invoker set search_path='' as $$
  select ravn_android_push_private.register_token(p_token)
$$;
create function public.ravn_android_push_unregister(p_binding uuid)
returns boolean language sql security invoker set search_path='' as $$
  select ravn_android_push_private.unregister_token(p_binding)
$$;
revoke all on function ravn_android_push_private.register_token(text),ravn_android_push_private.unregister_token(uuid),
  public.ravn_android_push_register(text),public.ravn_android_push_unregister(uuid) from public,anon,authenticated,service_role;
grant execute on function ravn_android_push_private.register_token(text),ravn_android_push_private.unregister_token(uuid),
  public.ravn_android_push_register(text),public.ravn_android_push_unregister(uuid) to authenticated;
-- No worker, cron or notification sending is enabled by this file.
commit;
