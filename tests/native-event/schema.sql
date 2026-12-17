-- Dedicated, disposable single-event project only. Never install on shared production.
begin;
-- Refuse shared databases before any DDL or RLS change.
do $$
begin
 if exists (select from pg_catalog.pg_class where relname in
 ('trusted_invitations','trusted_invitation_limits','trusted_invitation_audit'))
 or exists (select from pg_catalog.pg_proc where proname='trusted_invitations_service')
 then raise exception 'Trusted invitations present: dedicated event database required'; end if;
end $$;
create schema native_event;
revoke all on schema native_event from public,anon,authenticated;
create table native_event.session(
 issued boolean not null default false,
 singleton boolean primary key default true check(singleton),
 ticket uuid unique not null default gen_random_uuid(),
 chat uuid not null references public.conversations,
 room uuid not null references public.mokubico_conversas,
 capacity int not null check(capacity between 1 and 500),
 admit_until timestamptz not null default '-infinity',
 expires timestamptz not null default '-infinity',
 closed boolean not null default false);
create table native_event.members(
 person uuid primary key references auth.users on delete cascade,
 nickname text unique not null check(length(nickname) between 1 and 32));
create function public.native_admit(ticket_id uuid, person_id uuid, alias_name text)
returns void language plpgsql security definer set search_path='' as $$
declare s native_event.session;
begin
 select * into strict s from native_event.session where ticket=ticket_id for update;
 if not s.issued or s.closed or least(s.admit_until,s.expires)<=clock_timestamp() or
 (select count(*) from native_event.members)>=s.capacity then raise exception 'closed';end if;
 if not exists(select from auth.users where id=person_id and raw_app_meta_data->>'native_guest'='true')
 then raise exception 'invalid guest'; end if;
 insert into native_event.members values(person_id,trim(alias_name));
 insert into public.profiles(id,username,display_name,country_code,onboarding_completed,app_tour_completed)
 values(person_id,'evt_'||left(replace(person_id::text,'-',''),14),trim(alias_name),'AO',true,true)
 on conflict(id) do update set display_name=excluded.display_name,country_code='AO',onboarding_completed=true,app_tour_completed=true;
 insert into public.conversation_participants(conversation_id,user_id) values(s.chat,person_id);
 insert into public.mokubico_conversa_guests(conversa_id,user_id) values(s.room,person_id);
end $$;
revoke all on function public.native_admit from public,anon,authenticated;
grant execute on function public.native_admit to service_role;
create function public.native_access() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('chat',chat,'room',room,'expires',expires)
 from native_event.session where issued and not closed and expires>now()
 and exists(select from native_event.members where person=auth.uid())
$$;
revoke all on function public.native_access from public,anon;
grant execute on function public.native_access to authenticated;
-- Only the dedicated event database may be used. Existing permissive policies
-- still apply; restrict all guest operations, including after manual closure.
do $$
declare t record; guard text;
begin
 for t in select tablename from pg_tables where schemaname='public' loop
 guard := case t.tablename
 when 'profiles' then 'true'
 when 'posts' then 'true'
 when 'messages' then 'conversation_id=(public.native_access()->>''chat'')::uuid'
 when 'conversation_participants' then 'conversation_id=(public.native_access()->>''chat'')::uuid'
 when 'conversations' then 'id=(public.native_access()->>''chat'')::uuid'
 when 'mokubico_conversas' then 'id=(public.native_access()->>''room'')::uuid'
 when 'mokubico_messages' then 'conversa_id=(public.native_access()->>''room'')::uuid'
 when 'mokubico_conversa_guests' then 'conversa_id=(public.native_access()->>''room'')::uuid'
 when 'mokubico_conversa_reads' then 'conversa_id=(public.native_access()->>''room'')::uuid'
 when 'afroloc_experience_addresses' then 'owner_id=auth.uid()'
 else 'false' end;
 execute format('alter table public.%I enable row level security',t.tablename);
 execute format('create policy event_boundary on public.%I as restrictive for all to authenticated using (public.native_access() is not null and (%s))',t.tablename,guard);
 end loop;
end $$;
create function public.native_available(ticket_id uuid) returns boolean language sql security definer set search_path='' as $$
 select exists(select from native_event.session where ticket=ticket_id and issued and not closed
 and least(admit_until,expires)>now() and capacity>(select count(*) from native_event.members))
$$;
revoke all on function public.native_available from public,anon,authenticated;
grant execute on function public.native_available to service_role;

-- A provisioned room starts accepting guests only on explicit issue.
create function public.native_manage(operation text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s native_event.session; n integer; state text;
begin
 select * into strict s from native_event.session for update;
 if operation='issue' and not s.issued and not s.closed then
   update native_event.session set issued=true,admit_until=now()+interval '30 minutes',
     expires=now()+interval '24 hours' returning * into s;
 elsif operation='close' and s.issued then
   update native_event.session set closed=true returning * into s;
 elsif operation not in ('status','issue') then raise exception 'invalid action';
 end if;
 select count(*) into n from native_event.members;
 state:=case when s.closed then 'closed' when not s.issued then 'ready'
   when s.expires<=now() then 'closed' when s.admit_until<=now() or n>=s.capacity then 'full' else 'open' end;
 return jsonb_build_object('status',state,'count',n,'capacity',s.capacity,
   'until',s.admit_until,'ticket',case when state='open' then s.ticket end);
end $$;
revoke all on function public.native_manage from public,anon,authenticated;
grant execute on function public.native_manage to service_role;
commit;