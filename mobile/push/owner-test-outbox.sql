
-- Ravnsouth iOS remote push: private registry, grouped outbox, owner-only test mode.
-- No reads of private message bodies; no account or billing changes.
create schema if not exists ravn_push_private;
revoke all on schema ravn_push_private from public, anon, authenticated, service_role;
create table ravn_push_private.config (
  singleton boolean primary key default true check(singleton),
  mode text not null check(mode in ('disabled','test','live')),
  worker_secret bytea not null
);
insert into ravn_push_private.config(singleton,mode,worker_secret)
values(true,'test',extensions.gen_random_bytes(32));
create table ravn_push_private.devices (
  id uuid primary key default gen_random_uuid(),
  token text unique not null check(token ~ '^[0-9a-f]+$' and length(token) between 32 and 512 and length(token)%2=0),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  binding_id uuid not null default gen_random_uuid(),
  last_seen timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '30 days',
  active boolean not null default true
);
create index ravn_ios_devices_by_user on ravn_push_private.devices(user_id) where active;
create table ravn_push_private.jobs (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references ravn_push_private.devices(id) on delete cascade,
  binding_id uuid not null,
  actor_id uuid,
  kind text not null check(kind in ('test','activity')),
  bucket bigint not null,
  created_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '15 minutes',
  state text not null default 'pending' check(state in ('pending','sending','accepted','failed','invalid','expired')),
  attempt integer not null default 0 check(attempt between 0 and 5),
  lock_until timestamptz,
  unique(device_id,binding_id,kind,bucket)
);
create index ravn_ios_jobs_pending on ravn_push_private.jobs(available_at,expires_at) where state in ('pending','sending');
alter table ravn_push_private.config enable row level security;
alter table ravn_push_private.devices enable row level security;
alter table ravn_push_private.jobs enable row level security;
revoke all on all tables in schema ravn_push_private from public,anon,authenticated,service_role;

create function public.ravn_ios_push_register(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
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
end $$;
revoke all on function public.ravn_ios_push_register(text) from public,anon,authenticated,service_role;
grant execute on function public.ravn_ios_push_register(text) to authenticated;

create function public.ravn_ios_push_unregister()
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
begin
  if uid is null or sid is null then return false; end if;
  update ravn_push_private.devices set active=false,binding_id=gen_random_uuid()
    where user_id=uid and session_id=sid and active;
  return true;
end $$;
revoke all on function public.ravn_ios_push_unregister() from public,anon,authenticated,service_role;
grant execute on function public.ravn_ios_push_unregister() to authenticated;

create function ravn_push_private.enqueue(p_recipient uuid,p_actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_recipient is null or p_recipient=p_actor or (select mode from ravn_push_private.config where singleton) <> 'live' then return; end if;
  if p_actor is not null and repbook_dm.blocked(p_recipient,p_actor) then return; end if;
  insert into ravn_push_private.jobs(device_id,binding_id,actor_id,kind,bucket)
  select d.id,d.binding_id,p_actor,'activity',floor(extract(epoch from now())/60)::bigint
  from ravn_push_private.devices d join auth.sessions s on s.id=d.session_id and s.user_id=d.user_id
  where d.user_id=p_recipient and d.active and d.expires_at>now() and (s.not_after is null or s.not_after>now())
  on conflict do nothing;
end $$;
revoke all on function ravn_push_private.enqueue(uuid,uuid) from public,anon,authenticated,service_role;

create function ravn_push_private.on_activity()
returns trigger language plpgsql security definer set search_path='' as $$
declare r uuid; parent_owner uuid;
begin
  if (select mode from ravn_push_private.config where singleton)<>'live' then return new; end if;
  case tg_table_name
    when 'vault_follows' then perform ravn_push_private.enqueue(new.followed_id,new.follower_id);
    when 'vault_likes' then
      select p.user_id into r from public.vault_posts p where p.id=new.post_id;
      perform ravn_push_private.enqueue(r,new.user_id);
    when 'vault_comments' then
      select p.user_id into r from public.vault_posts p where p.id=new.post_id;
      perform ravn_push_private.enqueue(r,new.user_id);
      if new.parent_comment_id is not null then
        select c.user_id into parent_owner from public.vault_comments c where c.id=new.parent_comment_id and c.post_id=new.post_id;
        if parent_owner is distinct from r then perform ravn_push_private.enqueue(parent_owner,new.user_id); end if;
      end if;
    when 'vault_expiry_alerts' then
      if not new.historical then perform ravn_push_private.enqueue(new.user_id,null); end if;
    when 'arena_tag_matches' then
      if tg_op='INSERT' then perform ravn_push_private.enqueue(new.challenger_id,new.creator_id);
      elsif new.response_id is distinct from old.response_id or new.resolved_at is distinct from old.resolved_at then
        perform ravn_push_private.enqueue(new.creator_id,new.challenger_id);
        if new.resolved_at is distinct from old.resolved_at then perform ravn_push_private.enqueue(new.challenger_id,new.creator_id); end if;
      end if;
    when 'messages' then
      if new.sender_id is not null then
        for r in select m.user_id from repbook_dm.members m where m.chat_id=new.chat_id and m.user_id<>new.sender_id and not m.hidden and new.id>greatest(m.joined_after,m.read_through) loop
          perform ravn_push_private.enqueue(r,new.sender_id);
        end loop;
      end if;
    else null;
  end case;
  return new;
exception when others then
  -- Never block a real social interaction because an optional push queue failed.
  raise warning 'Ravnsouth push enqueue error (SQLSTATE %)',sqlstate;
  return new;
end $$;
revoke all on function ravn_push_private.on_activity() from public,anon,authenticated,service_role;
create trigger ravn_ios_push_follow after insert on public.vault_follows for each row execute function ravn_push_private.on_activity();
create trigger ravn_ios_push_rep after insert on public.vault_likes for each row execute function ravn_push_private.on_activity();
create trigger ravn_ios_push_comment after insert on public.vault_comments for each row execute function ravn_push_private.on_activity();
create trigger ravn_ios_push_expiry after insert on public.vault_expiry_alerts for each row execute function ravn_push_private.on_activity();
create trigger ravn_ios_push_tag after insert or update of response_id,resolved_at on public.arena_tag_matches for each row execute function ravn_push_private.on_activity();
create trigger ravn_ios_push_wings after insert on repbook_dm.messages for each row execute function ravn_push_private.on_activity();

-- Internal worker RPC: verified HMAC from cron, service role ONLY, not ordinary clients.
create function public.ravn_ios_push_claim(p_ts bigint,p_signature text,p_ready boolean)
returns table(job_id uuid,device_token text,notification_kind text,job_binding uuid)
language plpgsql security definer set search_path='' as $$
declare secret bytea; current_mode text; expected text;
begin
  select c.worker_secret,c.mode into secret,current_mode from ravn_push_private.config c where singleton;
  if p_ts is null or abs(extract(epoch from clock_timestamp())-p_ts)>120 or p_signature is null or length(p_signature)<>64 then
    raise exception 'Worker unauthorized' using errcode='42501';
  end if;
  expected:=encode(extensions.hmac(convert_to('ravn-ios-push:'||p_ts::text,'UTF8'),secret,'sha256'),'hex');
  if expected is distinct from p_signature then raise exception 'Worker unauthorized' using errcode='42501'; end if;
  if not p_ready or current_mode='disabled' then return; end if;
  return query
  with chosen as (
    select j.id from ravn_push_private.jobs j
      join ravn_push_private.devices d on d.id=j.device_id and d.binding_id=j.binding_id
      join auth.sessions s on s.id=d.session_id and s.user_id=d.user_id
    where j.expires_at>now() and j.available_at<=now() and j.attempt<5
      and (j.state='pending' or (j.state='sending' and j.lock_until<now()))
      and d.active and d.expires_at>now() and (s.not_after is null or s.not_after>now())
      and (current_mode='live' or (current_mode='test' and j.kind='test' and exists(select 1 from ravn_private.site_owner o where o.user_id=d.user_id)))
      and (j.actor_id is null or not repbook_dm.blocked(d.user_id,j.actor_id))
    order by j.available_at,j.id limit 20 for update of j skip locked
  ), claimed as (
    update ravn_push_private.jobs j set state='sending',attempt=j.attempt+1,lock_until=now()+interval '2 minutes'
    from chosen c where j.id=c.id returning j.id,j.device_id,j.binding_id,j.kind
  )
  select c.id,d.token,c.kind,c.binding_id from claimed c join ravn_push_private.devices d on d.id=c.device_id and d.binding_id=c.binding_id;
end $$;
revoke all on function public.ravn_ios_push_claim(bigint,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ravn_ios_push_claim(bigint,text,boolean) to service_role;

create function public.ravn_ios_push_finish(p_job uuid,p_binding uuid,p_result text)
returns boolean language plpgsql security definer set search_path='' as $$
declare d uuid; attempts integer; changed boolean;
begin
  if p_result not in ('accepted','invalid','failed','retry') then raise exception 'Invalid result'; end if;
  select j.device_id,j.attempt into d,attempts from ravn_push_private.jobs j
    where j.id=p_job and j.binding_id=p_binding and j.state='sending' for update;
  if not found then return false; end if;
  update ravn_push_private.jobs set
    state=case when p_result='retry' and attempts<5 then 'pending' when p_result='retry' then 'failed' else p_result end,
    available_at=case when p_result='retry' then now()+make_interval(mins=>least(8,2^greatest(0,attempts-1)::int)::int) else available_at end,
    lock_until=null where id=p_job;
  if p_result='invalid' then update ravn_push_private.devices set active=false where id=d and binding_id=p_binding; end if;
  return true;
end $$;
revoke all on function public.ravn_ios_push_finish(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ravn_ios_push_finish(uuid,uuid,text) to service_role;

-- Database scheduler. HMAC header is short lived and contains no secret/token.
create extension if not exists pg_net with schema extensions;
create function ravn_push_private.tick() returns void language plpgsql security definer set search_path='' as $$
declare t bigint:=floor(extract(epoch from clock_timestamp()))::bigint; sig text; m text; k bytea;
begin
  update ravn_push_private.jobs set state='expired',lock_until=null where expires_at<=now() and state in ('pending','sending');
  delete from ravn_push_private.jobs where created_at<now()-interval '2 days';
  delete from ravn_push_private.devices where expires_at<now()-interval '30 days';
  select c.mode,c.worker_secret into m,k from ravn_push_private.config c where singleton;
  if m='disabled' or not exists(select 1 from ravn_push_private.jobs j where j.expires_at>now() and j.available_at<=now() and j.attempt<5 and (j.state='pending' or(j.state='sending' and j.lock_until<now())) and (m='live' or j.kind='test')) then return; end if;
  sig:=encode(extensions.hmac(convert_to('ravn-ios-push:'||t::text,'UTF8'),k,'sha256'),'hex');
  perform net.http_post(url:='https://boalacuzelujpifbbptm.supabase.co/functions/v1/ravn-ios-push-worker',
    headers:=jsonb_build_object('Content-Type','application/json','x-ravn-ts',t::text,'x-ravn-signature',sig),body:='{}'::jsonb,timeout_milliseconds:=20000);
end $$;
revoke all on function ravn_push_private.tick() from public,anon,authenticated,service_role;
select cron.schedule('ravnsouth-ios-push-drain','* * * * *','select ravn_push_private.tick()');
