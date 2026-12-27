-- Central member bell; private per-member records, never notification controls.
-- Existing test mode is preserved. No customer banners are enabled by this migration.
create table ravn_push_private.alerts (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  recipient uuid not null references auth.users(id) on delete cascade,
  actor uuid references auth.users(id) on delete cascade,
  category text not null check(category in ('follow','feed','reel','story','mention','rep','comment','reply','tag_invite','tag_response','tag_result','challenge','award','expiry','wings','wings_invite','wings_response')),
  event_key text not null check(length(event_key) between 1 and 240),
  target_id uuid,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique(recipient,category,event_key)
);
alter table ravn_push_private.alerts enable row level security;
revoke all on ravn_push_private.alerts from public,anon,authenticated,service_role;
revoke all on sequence ravn_push_private.alerts_seq_seq from public,anon,authenticated,service_role;
create index ravn_ios_alerts_by_recipient on ravn_push_private.alerts(recipient,created_at desc);
create index ravn_ios_alerts_unread on ravn_push_private.alerts(recipient) where read_at is null;
alter table ravn_push_private.jobs add column category text not null default 'activity';
-- All rows still use the original test/activity kind. Category determines the push message.
create function ravn_push_private.record_alert(p_recipient uuid,p_actor uuid,p_category text,p_key text,p_target uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare m text; a ravn_push_private.alerts%rowtype;
begin
  if p_recipient is null or p_recipient=p_actor then return; end if;
  select mode into m from ravn_push_private.config where singleton;
  if m='disabled' or (m='test' and not exists(select 1 from ravn_private.site_owner o where o.user_id=p_recipient)) then return; end if;
  if not exists(select 1 from auth.users u where u.id=p_recipient and u.email_confirmed_at is not null) then return; end if;
  if p_actor is not null and repbook_dm.blocked(p_recipient,p_actor) then return; end if;
  insert into ravn_push_private.alerts(recipient,actor,category,event_key,target_id)
    values(p_recipient,p_actor,p_category,p_key,p_target) on conflict do nothing returning * into a;
  if not found or m<>'live' then return; end if;
  -- Separate bucket for every urgent invitation/message; ordinary banners group by category/minute.
  insert into ravn_push_private.jobs(device_id,binding_id,actor_id,kind,category,bucket,expires_at)
    select d.id,d.binding_id,p_actor,'activity',p_category,
      case when p_category in ('tag_invite','tag_response','tag_result','wings','wings_invite','wings_response') then -a.seq
        else floor(extract(epoch from now())/60)::bigint*32+array_position(array['follow','feed','reel','story','mention','rep','comment','reply','challenge','award','expiry'],p_category) end,
      now()+case when p_category in ('tag_invite','wings_invite') then interval '24 hours' else interval '1 hour' end
    from ravn_push_private.devices d join auth.sessions s on s.id=d.session_id and s.user_id=d.user_id
    where d.user_id=p_recipient and d.active and d.expires_at>now() and (s.not_after is null or s.not_after>now())
    on conflict do nothing;
end $$;
revoke all on function ravn_push_private.record_alert(uuid,uuid,text,text,uuid) from public,anon,authenticated,service_role;

-- Existing trigger entry point, now recording detailed bell events as well as APNs jobs.
create or replace function ravn_push_private.on_activity()
returns trigger language plpgsql security definer set search_path='' as $$
declare r uuid; owner_id uuid; category text; k text;
begin
  case tg_table_name
    when 'vault_follows' then perform ravn_push_private.record_alert(new.followed_id,new.follower_id,'follow','follow/'||new.follower_id||'/',new.follower_id);
    when 'vault_likes' then
      select p.user_id into r from public.vault_posts p where p.id=new.post_id;
      perform ravn_push_private.record_alert(r,new.user_id,'rep','rep/'||new.post_id||'/'||new.user_id,new.post_id);
    when 'vault_comments' then
      select p.user_id into r from public.vault_posts p where p.id=new.post_id;
      perform ravn_push_private.record_alert(r,new.user_id,'comment','comment/'||new.id,new.post_id);
      if new.parent_comment_id is not null then
        select c.user_id into owner_id from public.vault_comments c where c.id=new.parent_comment_id and c.post_id=new.post_id;
        if owner_id is distinct from r then perform ravn_push_private.record_alert(owner_id,new.user_id,'reply','reply/'||new.id,new.post_id); end if;
      end if;
    when 'vault_posts' then
      -- Tags reach the tagged member even if they do not follow the sender. Arena tags use their own invitation trigger.
      if new.challenge is distinct from 'tag' then
        for r in select distinct unnest(coalesce(new.tags,'{}'::uuid[])) loop
          perform ravn_push_private.record_alert(r,new.user_id,'mention','tag/'||new.id,new.id);
        end loop;
      end if;
      if tg_op='INSERT' and (new.expires_at is null or new.expires_at>now()) then
        category:=case when new.challenge is not null then 'challenge' when new.kind='reel' then 'reel' when new.kind='story' then 'story' else 'feed' end;
        -- No global broadcast: people receive new content from accounts they follow, not strangers.
        for r in select f.follower_id from public.vault_follows f where f.followed_id=new.user_id and not (f.follower_id=any(coalesce(new.tags,'{}'::uuid[]))) loop
          perform ravn_push_private.record_alert(r,new.user_id,category,category||'/'||new.id,new.id);
        end loop;
      end if;
    when 'vault_expiry_alerts' then
      if not new.historical then perform ravn_push_private.record_alert(new.user_id,null,'expiry','expiry/'||new.post_id,new.post_id); end if;
    when 'arena_tag_matches' then
      if tg_op='INSERT' then
        perform ravn_push_private.record_alert(new.challenger_id,new.creator_id,'tag_invite','tag-match/'||new.challenge_id,new.challenge_id);
      else
        if new.response_id is not null and new.response_id is distinct from old.response_id then perform ravn_push_private.record_alert(new.creator_id,new.challenger_id,'tag_response','tag-reply/'||new.challenge_id,new.challenge_id); end if;
        if new.resolved_at is not null and new.resolved_at is distinct from old.resolved_at then
          perform ravn_push_private.record_alert(new.creator_id,new.challenger_id,'tag_result','tag-result/'||new.challenge_id,new.challenge_id);
          perform ravn_push_private.record_alert(new.challenger_id,new.creator_id,'tag_result','tag-result/'||new.challenge_id,new.challenge_id);
        end if;
      end if;
    when 'messages' then
      if new.sender_id is not null then
        for r in select m.user_id from repbook_dm.members m where m.chat_id=new.chat_id and m.user_id<>new.sender_id and not m.hidden and new.id>greatest(m.joined_after,m.read_through) loop
          perform ravn_push_private.record_alert(r,new.sender_id,'wings','wings/'||new.id,new.chat_id);
        end loop;
      end if;
    when 'invitations' then
      if tg_op='INSERT' and new.status='pending' then perform ravn_push_private.record_alert(new.invitee_id,new.inviter_id,'wings_invite','wing-invite/'||new.id,new.chat_id);
      elsif tg_op='UPDATE' and new.status is distinct from old.status and new.status in ('accepted','declined') then perform ravn_push_private.record_alert(new.inviter_id,new.invitee_id,'wings_response','wing-response/'||new.id||'/'||new.status,new.chat_id); end if;
    when 'arena_challenge_results' then perform ravn_push_private.record_alert(new.winner_id,null,'award','challenge-award/'||new.challenge_id,new.challenge_id);
    when 'arena_reel_rep_rewards' then perform ravn_push_private.record_alert(new.user_id,null,'award','reel-award/'||new.post_id||'/'||new.milestone,new.post_id);
    when 'arena_badge_rolls' then if new.won then perform ravn_push_private.record_alert(new.user_id,null,'award','badge/'||new.day||'/'||new.source,null); end if;
    else null;
  end case;
  return new;
exception when others then
  raise warning 'Ravnsouth alert enqueue error (SQLSTATE %)',sqlstate;
  return new;
end $$;
revoke all on function ravn_push_private.on_activity() from public,anon,authenticated,service_role;
create trigger ravn_ios_alert_post after insert or update of tags on public.vault_posts for each row execute function ravn_push_private.on_activity();
create trigger ravn_ios_alert_wings_invite after insert or update of status on repbook_dm.invitations for each row execute function ravn_push_private.on_activity();
create trigger ravn_ios_alert_challenge_award after insert on public.arena_challenge_results for each row execute function ravn_push_private.on_activity();
create trigger ravn_ios_alert_reel_award after insert on public.arena_reel_rep_rewards for each row execute function ravn_push_private.on_activity();
create trigger ravn_ios_alert_badge after insert on public.arena_badge_rolls for each row execute function ravn_push_private.on_activity();

-- Only the signed-in verified member can list or mark their own bell events. No messages, text, or tokens are exposed.
create function public.ravn_member_bell(p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid; payload jsonb; unread bigint;
begin
  if uid is null or not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=sid and s.user_id=uid and u.email_confirmed_at is not null and (s.not_after is null or s.not_after>now())) then raise exception 'Active verified session required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into payload from (
    select a.id,a.actor,a.category,a.event_key,a.target_id,a.created_at,a.read_at from ravn_push_private.alerts a
    where a.recipient=uid and (a.actor is null or not repbook_dm.blocked(uid,a.actor)) order by (a.read_at is not null),a.created_at desc,a.id limit greatest(1,least(coalesce(p_limit,100),100))
  ) x;
  select count(*) into unread from ravn_push_private.alerts a where a.recipient=uid and a.read_at is null and (a.actor is null or not repbook_dm.blocked(uid,a.actor));
  return jsonb_build_object('items',payload,'unread',unread);
end $$;
revoke all on function public.ravn_member_bell(integer) from public,anon,authenticated,service_role;
grant execute on function public.ravn_member_bell(integer) to authenticated;
create function public.ravn_member_bell_read(p_ids uuid[])
returns integer language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid; n integer;
begin
  if uid is null or not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=sid and s.user_id=uid and u.email_confirmed_at is not null and (s.not_after is null or s.not_after>now())) then raise exception 'Active verified session required' using errcode='42501'; end if;
  if coalesce(cardinality(p_ids),0)>100 then raise exception 'Too many alerts'; end if;
  update ravn_push_private.alerts set read_at=now() where recipient=uid and id=any(p_ids) and read_at is null;
  get diagnostics n=row_count; return n;
end $$;
revoke all on function public.ravn_member_bell_read(uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.ravn_member_bell_read(uuid[]) to authenticated;

create or replace function public.ravn_ios_push_claim(p_ts bigint,p_signature text,p_ready boolean)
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
    order by case when j.kind='test' then 0 when j.category='tag_invite' then 1 when j.category in ('tag_response','tag_result','wings','wings_invite','wings_response') then 2 else 3 end,j.available_at,j.id limit 20 for update of j skip locked
  ), claimed as (
    update ravn_push_private.jobs j set state='sending',attempt=j.attempt+1,lock_until=now()+interval '2 minutes'
    from chosen c where j.id=c.id returning j.id,j.device_id,j.binding_id,j.kind,j.category
  )
  select c.id,d.token,case when c.kind='test' then 'test' else c.category end,c.binding_id from claimed c join ravn_push_private.devices d on d.id=c.device_id and d.binding_id=c.binding_id;
end $$;
revoke all on function public.ravn_ios_push_claim(bigint,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ravn_ios_push_claim(bigint,text,boolean) to service_role;

