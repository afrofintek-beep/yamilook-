-- Only an eligible member of this private sala can see other eligible crew.
create function public.onjango_crew_v2(room_name text)
returns setof uuid language sql stable security definer set search_path='' as $$
  with members as (
    select c.host_id as id from public.mokubico_conversas c
      where c.livekit_room_name=room_name and c.status='live' and c.media_enabled and c.space='sala'
    union
    select g.user_id from public.mokubico_conversas c join public.mokubico_conversa_guests g on g.conversa_id=c.id
      where c.livekit_room_name=room_name and c.status='live' and c.media_enabled and c.space='sala'
  ), crew as (
    select m.id from members m where public.has_role(m.id,'admin') or exists (
      select 1 from public.studio_access a where a.user_id=m.id and a.state='approved'
       and a.plan in ('trial','courtesy') and a.expires_at>now())
  )
  select id from crew where (select public.account_current_session_id()) is not null
    and exists (select 1 from crew where id=(select auth.uid()))
$$;
revoke all on function public.onjango_crew_v2(text) from public, anon;
grant execute on function public.onjango_crew_v2(text) to authenticated;
