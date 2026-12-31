-- Reuse the protected vote ledger and daily budget without treating a class
-- as a MOKUBICO room. Only the private function can write the ledger.
create schema if not exists private;
create function private.academia_ai_check(p_room text, p_recording uuid, p_members uuid[], p_action text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  class_id uuid;
  mentor uuid;
  class_status text;
  people uuid[];
  used integer;
begin
  if actor_id is null or p_room is null or
     p_room !~ '^academia-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return false; end if;
  class_id := substr(p_room, 10)::uuid;
  if p_action = 'withdraw' then
    -- Even a former attendee must be able to withdraw their own vote.
    update public.mokubico_ai_votes set granted=false
      where room=p_room and recording=p_recording and voter=actor_id;
    return true;
  end if;
  select mentor_id,status into mentor,class_status from public.academia_sessions
    where id=class_id and deleted_at is null and status in ('live','ended','completed');
  if mentor is null then return false; end if;
  if p_action='ready' then return class_status='live' and actor_id=mentor; end if;
  if p_recording is null or p_members is null or cardinality(p_members) not between 2 and 200
    then return false; end if;
  select array_agg(distinct x order by x) into people from unnest(p_members) x where x is not null;
  if people is null or cardinality(people) <> cardinality(p_members)
    or not actor_id=any(people) or not mentor=any(people) then return false; end if;
  if p_action='allow' then
    if class_status<>'live' or actor_id=mentor or
       not coalesce((public.can_join_academia_room(class_id)->>'allowed')::boolean,false)
      then return false; end if;
    insert into public.mokubico_ai_votes(room,recording,voter,members,granted)
      values(p_room,p_recording,actor_id,people,true) on conflict do nothing;
    return exists(select 1 from public.mokubico_ai_votes where room=p_room and recording=p_recording
      and voter=actor_id and members=people and granted and created_at>now()-interval '30 days');
  end if;
  if actor_id<>mentor or p_action is null or p_action not in ('transcribe','minutes') then return false; end if;
  if exists(select 1 from unnest(people) learner where learner<>mentor and not exists (
    select 1 from public.mokubico_ai_votes v where v.room=p_room and v.recording=p_recording
      and v.voter=learner and v.members=people and v.granted and v.created_at>now()-interval '30 days'
  )) then return false; end if;
  insert into public.mokubico_ai_usage(actor,day,requests) values(actor_id,current_date,1)
    on conflict(actor,day) do update set requests=public.mokubico_ai_usage.requests+1
    where public.mokubico_ai_usage.requests<100 returning requests into used;
  return used is not null;
end;
$$;
revoke all on function private.academia_ai_check(text,uuid,uuid[],text) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.academia_ai_check(text,uuid,uuid[],text) to authenticated;

-- Honour session visibility and reservation policies under the caller's role.
create function public.academia_ai_check(p_room text, p_recording uuid, p_members uuid[], p_action text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or p_room is null or
     p_room !~ '^academia-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return false; end if;
  if p_action <> 'withdraw' and not exists (
    select 1 from public.academia_sessions where id=substr(p_room,10)::uuid
  ) then return false; end if;
  if p_action='allow' and not coalesce((public.can_join_academia_room(substr(p_room,10)::uuid)->>'allowed')::boolean,false)
    then return false; end if;
  return private.academia_ai_check(p_room,p_recording,p_members,p_action);
end;
$$;
revoke all on function public.academia_ai_check(text,uuid,uuid[],text) from public,anon;
grant execute on function public.academia_ai_check(text,uuid,uuid[],text) to authenticated;
