-- No audio, transcript or minutes in the database. Each guest deposits a vote
-- bound to the authenticated identity, room, round and exact participant set.
create table public.mokubico_ai_votes (
  room text not null,
  recording uuid not null,
  voter uuid not null references auth.users(id) on delete cascade,
  members uuid[] not null,
  granted boolean not null,
  created_at timestamptz not null default now(),
  primary key(room, recording, voter)
);
create table public.mokubico_ai_usage (
  actor uuid not null references auth.users(id) on delete cascade,
  day date not null,
  requests integer not null,
  primary key(actor, day)
);
alter table public.mokubico_ai_votes enable row level security;
alter table public.mokubico_ai_usage enable row level security;
revoke all on public.mokubico_ai_votes, public.mokubico_ai_usage from public, anon, authenticated;

create or replace function public.mokubico_ai_check(p_room text, p_recording uuid, p_members uuid[], p_action text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  host uuid;
  people uuid[];
  live boolean;
  used integer;
begin
  if actor_id is null or p_recording is null or cardinality(p_members) not between 2 and 200 then return false; end if;
  select array_agg(distinct x order by x) into people from unnest(p_members) x where x is not null;
  if people is null or cardinality(people) <> cardinality(p_members) or not actor_id = any(people) then return false; end if;
  select host_id, status='live' into host, live from public.mokubico_conversas
    where livekit_room_name=p_room and media_enabled;
  if host is null or not host = any(people) then return false; end if;
  if p_action='withdraw' then
    update public.mokubico_ai_votes set granted=false where room=p_room and recording=p_recording and voter=actor_id;
    return true;
  end if;
  if p_action='allow' then
    if not live or actor_id=host or not coalesce((public.can_join_mokubico_room(p_room)->>'allowed')::boolean,false) then return false; end if;
    insert into public.mokubico_ai_votes(room,recording,voter,members,granted)
      values(p_room,p_recording,actor_id,people,true) on conflict do nothing;
    return exists(select 1 from public.mokubico_ai_votes where room=p_room and recording=p_recording
      and voter=actor_id and members=people and granted);
  end if;
  if p_action is null or p_action not in ('transcribe','minutes') or actor_id<>host then return false; end if;
  if exists(select 1 from unnest(people) guest where guest<>host and not exists (
    select 1 from public.mokubico_ai_votes v where v.room=p_room and v.recording=p_recording
      and v.voter=guest and v.members=people and v.granted and v.created_at > now()-interval '30 days'
  )) then return false; end if;
  insert into public.mokubico_ai_usage(actor,day,requests) values(actor_id,current_date,1)
    on conflict(actor,day) do update set requests=public.mokubico_ai_usage.requests+1
    where public.mokubico_ai_usage.requests<100 returning requests into used;
  return used is not null;
end;
$$;
revoke all on function public.mokubico_ai_check(text,uuid,uuid[],text) from public, anon;
grant execute on function public.mokubico_ai_check(text,uuid,uuid[],text) to authenticated;
