create schema if not exists event_demo;
revoke all on schema event_demo from public,anon,authenticated;
create table event_demo.hosts(id uuid primary key);
create table event_demo.events(
 id uuid primary key default gen_random_uuid(), owner_id uuid references event_demo.hosts on delete cascade not null,
 title text not null check(length(title) between 1 and 80),
 capacity int not null check(capacity between 1 and 500),
 admission timestamptz default now()+interval '30 minutes',
 expiry timestamptz default now()+interval '24 hours');
create table event_demo.guests(
 token uuid primary key default gen_random_uuid(), event uuid references event_demo.events on delete cascade not null,
 nickname text not null check(length(nickname) between 1 and 32), unique(event,nickname));
create table event_demo.posts(
 id bigint generated always as identity primary key, guest uuid references event_demo.guests on delete cascade not null,
 channel text not null check(channel in ('YAMILOOK','KOSOLOLA','AFROLOC','MOKUBICO')),
 body text not null check(length(body) between 1 and 350), created timestamptz default clock_timestamp());
create index on event_demo.posts(guest,created);
create function public.event_trial(op text, key_id uuid default null, value_text text default '', room text default '', seats int default 50)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e event_demo.events; g event_demo.guests; n int;
begin
 if op='create' then
   insert into event_demo.events(owner_id,title,capacity) values(auth.uid(),trim(value_text),seats) returning * into e;
   return to_jsonb(e.id);
 elsif op in ('close','status') then
   select * into strict e from event_demo.events where owner_id=auth.uid() and id=key_id for update;
   select count(*) into n from event_demo.guests where event=e.id;
   if op='close' then delete from event_demo.events where id=e.id; end if;
   return jsonb_build_object('count',n,'title',e.title,'capacity',e.capacity,'open',e.admission>clock_timestamp(),'active',e.expiry>clock_timestamp());
 elsif op='join' then
   select * into strict e from event_demo.events where id=key_id for update;
   if e.admission<=clock_timestamp() or e.expiry<=clock_timestamp() then raise exception 'expired'; end if;
   if (select count(*) from event_demo.guests where event=e.id)>=e.capacity then raise exception 'full'; end if;
   insert into event_demo.guests(event,nickname) values(e.id,trim(value_text)) returning * into g;
   return to_jsonb(g.token);
 elsif op in ('read','post') then
   select * into strict g from event_demo.guests where token=key_id;
   select * into strict e from event_demo.events where id=g.event and expiry>clock_timestamp() for share;
   if op='post' then
     perform 1 from event_demo.guests where token=g.token for update;
     if exists(select from event_demo.posts where guest=g.token and created>clock_timestamp()-interval '1 second') then raise exception 'slow'; end if;
     insert into event_demo.posts(guest,channel,body) values(g.token,room,trim(value_text));
   end if;
   return jsonb_build_object('title',e.title,'name',g.nickname,'items',
      (select coalesce(jsonb_agg(p order by p.id),'[]') from
       (select a.id,b.nickname,a.body from event_demo.posts a join event_demo.guests b on a.guest=b.token
        where b.event=e.id and a.channel=room order by a.id desc limit 50) p));
 end if;
 raise exception 'invalid';
end $$;
revoke all on function public.event_trial from public;
grant execute on function public.event_trial to anon,authenticated;
