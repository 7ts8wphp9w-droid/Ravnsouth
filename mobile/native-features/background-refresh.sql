-- Best-effort read-only iOS background refresh; no full session token or content in the native cache.
-- Keep current push delivery test mode and permit only verified owner grants until live activation is approved.
create table ravn_push_private.background_grants (
  token_hash bytea primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_check timestamptz
);
alter table ravn_push_private.background_grants enable row level security;
revoke all on ravn_push_private.background_grants from public,anon,authenticated,service_role;
create index ravn_bg_session on ravn_push_private.background_grants(user_id,session_id);
create function public.ravn_background_issue() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid; m text; secret text; expiry timestamptz:=now()+interval '7 days';
begin
  select mode into m from ravn_push_private.config where singleton;
  if uid is null or sid is null or coalesce(m,'disabled')='disabled' or (m='test' and not exists(select 1 from ravn_private.site_owner o where o.user_id=uid)) or not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=sid and s.user_id=uid and u.email_confirmed_at is not null and (s.not_after is null or s.not_after>now())) then return null; end if;
  -- Device-local opaque grant, scoped to summary only. The raw grant is never stored server-side.
  delete from ravn_push_private.background_grants where (user_id=uid and session_id=sid) or expires_at<=now();
  secret:=encode(extensions.gen_random_bytes(32),'hex');
  insert into ravn_push_private.background_grants(token_hash,user_id,session_id,expires_at) values(extensions.digest(convert_to(secret,'UTF8'),'sha256'),uid,sid,expiry);
  return jsonb_build_object('token',secret,'expires_at',expiry);
end $$;
revoke all on function public.ravn_background_issue() from public,anon,authenticated,service_role;
grant execute on function public.ravn_background_issue() to authenticated;
create function public.ravn_background_summary(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g ravn_push_private.background_grants%rowtype; m text; unread bigint; latest timestamptz;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Unauthorized' using errcode='42501'; end if;
  select mode into m from ravn_push_private.config where singleton;
  select * into g from ravn_push_private.background_grants where token_hash=extensions.digest(convert_to(p_token,'UTF8'),'sha256') and expires_at>now() for update;
  if not found or coalesce(m,'disabled')='disabled' or (m='test' and not exists(select 1 from ravn_private.site_owner o where o.user_id=g.user_id)) or not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=g.session_id and s.user_id=g.user_id and u.email_confirmed_at is not null and (s.not_after is null or s.not_after>now())) then raise exception 'Unauthorized' using errcode='42501'; end if;
  if g.last_check is not null and g.last_check>now()-interval '5 minutes' then raise exception 'Refresh limited' using errcode='42501'; end if;
  update ravn_push_private.background_grants set last_check=now() where token_hash=g.token_hash;
  select count(*) into unread from ravn_push_private.alerts a where a.recipient=g.user_id and a.read_at is null and (a.actor is null or not repbook_dm.blocked(g.user_id,a.actor));
  select max(p.created_at) into latest from public.vault_posts p join public.vault_follows f on f.followed_id=p.user_id and f.follower_id=g.user_id where (p.expires_at is null or p.expires_at>now()) and not repbook_dm.blocked(g.user_id,p.user_id);
  return jsonb_build_object('unread',least(unread,2147483647),'latest',latest);
end $$;
revoke all on function public.ravn_background_summary(text) from public,anon,authenticated,service_role;
-- The opaque grant is the only authentication for the URLSession background request.
grant execute on function public.ravn_background_summary(text) to anon,authenticated;
create function public.ravn_background_revoke() returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
begin
  if uid is null or sid is null then return false; end if;
  delete from ravn_push_private.background_grants where user_id=uid and session_id=sid;
  return true;
end $$;
revoke all on function public.ravn_background_revoke() from public,anon,authenticated,service_role;
grant execute on function public.ravn_background_revoke() to authenticated;
