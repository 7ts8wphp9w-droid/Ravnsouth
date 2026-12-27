-- iOS 1.0.9 build 24: categorize only the authenticated member's existing activity.
-- This adds a read-only RPC and does not activate customer push or alter website/Android.
create or replace function ravn_push_private.activity_section(p_category text,p_kind text,p_challenge text)
returns text language sql immutable set search_path='' as $$
  select case
    when p_category='follow' then 'people'
    when p_category='wings_response' then 'wings_response'
    when p_category in ('wings','wings_invite') then 'wings'
    when p_category in ('tag_invite','tag_response','tag_result') then 'tag'
    when p_category='award' then 'profile'
    when p_challenge='tag' then 'tag'
    when p_challenge='reel' then 'reel_challenge'
    when p_category='challenge' then 'arena'
    when p_kind='story' or p_category='story' then 'story'
    when p_kind='reel' or p_category='reel' then 'reels'
    when p_category='expiry' then 'profile'
    else 'feed'
  end
$$;
revoke all on function ravn_push_private.activity_section(text,text,text) from public,anon,authenticated,service_role;
create or replace function public.ravn_member_section_activity(p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid; payload jsonb; totals jsonb; unread bigint;
begin
  if uid is null or not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=sid and s.user_id=uid and u.email_confirmed_at is not null and (s.not_after is null or s.not_after>now())) then
    raise exception 'Active verified session required' using errcode='42501';
  end if;
  with scoped as materialized (
    select a.id,a.actor,a.category,a.event_key,a.target_id,a.created_at,a.read_at,
      ravn_push_private.activity_section(a.category,p.kind,p.challenge) as section
    from ravn_push_private.alerts a left join public.vault_posts p on p.id=a.target_id
    where a.recipient=uid and (a.actor is null or not repbook_dm.blocked(uid,a.actor))
  ), recent as (
    select * from scoped order by (read_at is not null),created_at desc,id
    limit greatest(1,least(coalesce(p_limit,100),100))
  ), grouped as (
    select section,count(*) as n from scoped where read_at is null group by section
  )
  select coalesce((select jsonb_agg(to_jsonb(recent) order by created_at desc,id) from recent),'[]'::jsonb),
    coalesce((select jsonb_object_agg(section,n) from grouped),'{}'::jsonb),
    coalesce((select sum(n) from grouped),0)
    into payload,totals,unread;
  return jsonb_build_object('items',payload,'counts',totals,'unread',unread);
end $$;
revoke all on function public.ravn_member_section_activity(integer) from public,anon,authenticated,service_role;
grant execute on function public.ravn_member_section_activity(integer) to authenticated;
