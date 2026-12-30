-- No seed, live switch, account, campaign, invitation or secret in this migration.
begin;

create table private.ci27_setup (
 singleton boolean primary key default true check(singleton),
 campaign uuid unique not null references public.invitation_campaigns(id),
 issuer uuid not null references public.profiles(id),
 screen uuid not null references public.profiles(id),
 showing uuid references public.mokubico_conversas(id) on delete set null,
 proof_key bytea not null check(octet_length(proof_key)=32),
 enabled boolean not null default false,
 check (screen<>issuer)
);
create table private.ci27_hosts (
 guest_tag text primary key check(guest_tag ~ '^[0-9a-f]{64}$'),
 host uuid unique not null references public.profiles(id),
 trusted uuid unique not null references private.trusted_invitations(id),
 campaign uuid not null references private.ci27_setup(campaign),
 screen uuid not null references public.profiles(id),
 registered_at timestamptz not null default clock_timestamp(),
 room uuid unique references public.mokubico_conversas(id) on delete set null,
 check (screen<>host)
);
alter table private.ci27_setup enable row level security;
alter table private.ci27_hosts enable row level security;
revoke all on private.ci27_setup, private.ci27_hosts from public,anon,authenticated;

-- Keep the native issuer, its quotas, ledger, TTL and social rules. Only the
-- "existed before the campaign" predicate can be waived, for this bound account.
create function private.ci27_new_host(c uuid,u uuid) returns boolean
language sql security definer set search_path='' as $$
 select exists (
  select 1 from private.ci27_hosts h join private.ci27_setup s on s.campaign=h.campaign
  join private.trusted_invitations t on t.id=h.trusted and t.used_by=h.host
  join public.invitation_campaigns a on a.id=s.campaign
  where h.campaign=c and h.host=u and s.enabled and s.issuer=t.created_by and t.revoked_at is null
    and a.max_per_user=5 and a.max_total<=1250 and a.min_account_days=0
    and a.promoter_id is null and a.status='active' and a.starts_at<=clock_timestamp()
    and clock_timestamp()<least(a.ends_at,'2027-01-01 12:00+01'::timestamptz)
    and not exists(select 1 from public.social_initiatives i where i.campaign_id=c)
 );
$$;
revoke all on function private.ci27_new_host(uuid,uuid) from public,anon,authenticated;

do $guard$
declare body text:=pg_get_functiondef('private.invitation_campaign_eligible_before_social(uuid,uuid)'::regprocedure);
begin
 if position('AND u.created_at<c.created_at' in body)=0 or position('private.ci27_new_host' in body)<>0 then
  raise exception 'Review the current eligibility predicate before applying the event exception';
 end if;
 execute replace(body,'AND u.created_at<c.created_at',
  'AND (u.created_at<c.created_at OR private.ci27_new_host(p_campaign,p_user))');
end $guard$;

-- A proof signs a pseudonymous list slot, digest of the original trusted link
-- and deadline. It is useless without the corresponding activated session.
create function private.ci27_receive(p_proof text,p_open boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); s private.ci27_setup; c public.invitation_campaigns;
 h private.ci27_hosts; t private.trusted_invitations; parts text[]; n int;
 stamp timestamptz; items jsonb; room_id uuid; deadline timestamptz;
begin
 if uid is null then raise exception 'session_required' using errcode='42501'; end if;
 select * into s from private.ci27_setup where enabled for share;
 if not found or uid in(s.screen,s.issuer) then raise exception 'event_unavailable'; end if;
 select * into c from public.invitation_campaigns where id=s.campaign for update;
 stamp:=clock_timestamp();
 deadline:=least(c.ends_at,'2027-01-01 12:00+01'::timestamptz);
 if c.id is null or c.status<>'active' or c.starts_at>stamp or deadline<=stamp
  or c.max_per_user<>5 or c.max_total>1250 or c.min_account_days<>0 or c.promoter_id is not null
  or exists(select 1 from public.social_initiatives where campaign_id=c.id)
  or not coalesce(private.trusted_admin_active(s.issuer),false)
 then raise exception 'event_unavailable'; end if;

 select * into h from private.ci27_hosts where host=uid and campaign=c.id;
 if not found then
  if p_proof is null or length(p_proof)<>140 or p_proof !~ '^[a-f0-9]{64}[.][0-9]{10}[.][a-f0-9]{64}$' then
   raise exception 'guest_check_required';
  end if;
  parts:=string_to_array(p_proof,'.');
  select ti.* into t from private.trusted_invitations ti
   join private.trusted_accounts ta on ta.invitation_id=ti.id and ta.user_id=uid
   where ti.used_by=uid and ti.created_by=s.issuer and ti.used_at>=c.starts_at
     and ti.used_at<=stamp and ti.used_at<ti.expires_at and ti.revoked_at is null;
  if not found or to_timestamp(parts[2]::bigint)<=stamp or to_timestamp(parts[2]::bigint)>stamp+interval '31 minutes'
   or extensions.hmac(convert_to('ci27|'||parts[1]||'|'||t.token_hash||'|'||parts[2],'UTF8'),s.proof_key,'sha256')
      is distinct from decode(parts[3],'hex')
  then raise exception 'guest_check_required'; end if;
  if exists(select 1 from public.user_invitations where campaign_id=c.id and invited_by=uid)
     or (select count(*) from private.ci27_hosts)>=250 then raise exception 'quota_unavailable'; end if;
  insert into private.ci27_hosts(guest_tag,host,trusted,campaign,screen)
   values(parts[1],uid,t.id,c.id,s.screen) returning * into h;
  -- Never auto-reinstate a previously revoked member.
  insert into public.invitation_campaign_members(campaign_id,user_id,approved_by,presence_valid_until,verification_reference)
   values(c.id,uid,s.issuer,deadline,'gc27-'||parts[1]);
  for n in 1..5 loop
   perform private.issue_campaign_invitation(c.id,gen_random_uuid(),null::text);
  end loop;
 end if;
 if h.screen<>s.screen or not coalesce(private.ci27_new_host(c.id,uid),false)
    or not coalesce(private.campaign_token_authorized(c.id,uid),false)
 then raise exception 'event_unavailable'; end if;
 select jsonb_agg(jsonb_build_object(
   'state',case when used_at is not null then 'used' when expires_at<=stamp then 'expired' else 'ready' end,
   'expires',expires_at,'code',case when used_at is null and expires_at>stamp then code end
  ) order by created_at,request_id) into items from public.user_invitations
  where campaign_id=c.id and invited_by=uid;
 if jsonb_array_length(items) is distinct from 5 then raise exception 'incomplete_batch'; end if;

 -- The account of the venue is reserved at enrolment. A live call starts
 -- separately, so its one-hour clock cannot expire while guests register.
 select id into room_id from public.mokubico_conversas
  where id=h.room and host_id=uid and space='sala' and status='live' for update;
 if p_open then
  if room_id is null then
   if exists(select 1 from public.mokubico_conversas where host_id=uid and status='live') then
    raise exception 'another_live_room';
   end if;
   insert into public.mokubico_conversas(host_id,space,title,livekit_room_name,media_enabled)
     values(uid,'sala','Réveillon 2027','mok-'||uid::text||'-'||floor(extract(epoch from stamp)*1000)::bigint,true)
     returning id into room_id;
   update private.ci27_hosts set room=room_id where host=uid;
  end if;
  -- Calling again synchronises newly redeemed invitations, never a declined one.
  -- No room membership or media permission is granted until native acceptance.
  insert into public.mokubico_sala_invites(conversa_id,user_id,title)
   select distinct room_id,i.used_by,'Réveillon 2027 · A chamada poderá ser projectada no salão. Entras com a câmara e o microfone desligados.' from public.user_invitations i
   join auth.users u on u.id=i.used_by and u.deleted_at is null and (u.banned_until is null or u.banned_until<=stamp)
   where i.campaign_id=c.id and i.invited_by=uid and i.used_at is not null and i.used_by not in(uid,s.screen)
    and not exists(select 1 from public.blocked_users b where
      (b.blocker_id,b.blocked_id) in ((uid,i.used_by),(i.used_by,uid)))
    and not exists(select 1 from public.mokubico_conversa_guests g where g.conversa_id=room_id and g.user_id=i.used_by)
   on conflict do nothing;
  if (select count(*) from (
    select user_id from public.mokubico_conversa_guests where conversa_id=room_id
    union select user_id from public.mokubico_sala_invites where conversa_id=room_id and status='pending'
   ) a where user_id<>uid and user_id<>s.screen)>5 then raise exception 'event_room_full'; end if;
 end if;
 return jsonb_build_object('tickets',items,'venue','reserved','room',room_id);
end $$;
create function public.ci27_receive(p_proof text default null,p_open boolean default false)
returns jsonb language sql security invoker set search_path='' as $$
 select private.ci27_receive(p_proof,p_open);
$$;
revoke all on function private.ci27_receive(text,boolean),public.ci27_receive(text,boolean) from public,anon,authenticated;
grant execute on function private.ci27_receive(text,boolean),public.ci27_receive(text,boolean) to authenticated;

-- Only the event roster is affected. For friends and family, native acceptance
-- of the room invitation is enough. No contacts or friendship graph is built.
create function private.ci27_admission() returns trigger language plpgsql security definer set search_path='' as $$
declare h private.ci27_hosts;
begin
 select * into h from private.ci27_hosts where room=new.conversa_id;
 if not found or new.user_id=h.host then return new; end if;
 perform 1 from public.mokubico_conversas where id=h.room and status='live' for update;
 if not found or auth.uid() is distinct from new.user_id
    or not coalesce(private.ci27_new_host(h.campaign,h.host),false)
    or not coalesce(private.campaign_token_authorized(h.campaign,h.host),false)
    or exists(select 1 from public.blocked_users b where
      (b.blocker_id,b.blocked_id) in ((h.host,new.user_id),(new.user_id,h.host)))
 then raise exception 'event_admission_unavailable'; end if;
 if new.user_id=h.screen then
   if not exists(select 1 from private.ci27_setup where enabled and screen=h.screen and showing=h.room)
   then raise exception 'operator_not_selected'; end if;
 elsif not exists(select 1 from public.user_invitations where campaign_id=h.campaign and invited_by=h.host
        and used_at is not null and used_by=new.user_id)
    or not exists(select 1 from public.mokubico_sala_invites where conversa_id=h.room
        and user_id=new.user_id and status='pending')
    or exists(select 1 from private.ci27_setup s join public.blocked_users b on
       (b.blocker_id,b.blocked_id) in ((h.screen,new.user_id),(new.user_id,h.screen))
       where s.showing=h.room)
 then raise exception 'event_admission_unavailable'; end if;
 return new;
end $$;
revoke all on function private.ci27_admission() from public,anon,authenticated;
create trigger ci27_admission before insert or update of conversa_id,user_id
 on public.mokubico_conversa_guests for each row execute function private.ci27_admission();

-- The venue role is an existing, authenticated account. It sees numbered
-- rooms only and chooses one. Never send 250 pop-ups to the projection desk.
create function private.ci27_booth(p_action text,p_room uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); s private.ci27_setup; rooms jsonb; media text;
begin
 if actor is null then raise exception 'operator_only' using errcode='42501'; end if;
 select * into s from private.ci27_setup where screen=actor for update;
 if not found then raise exception 'operator_only' using errcode='42501'; end if;
 if p_action='stop' then
  if s.showing=p_room then
   delete from public.mokubico_conversa_guests where conversa_id=p_room and user_id=actor;
   update private.ci27_setup set showing=null where singleton;
  end if;
  return jsonb_build_object('stopped',true);
 end if;
 if not s.enabled or not exists(select 1 from auth.users where id=actor and deleted_at is null
       and (banned_until is null or banned_until<=clock_timestamp()) and not coalesce(is_anonymous,false))
 then raise exception 'operator_only' using errcode='42501'; end if;
 if p_action='start' then
   perform 1 from public.mokubico_conversas r join private.ci27_hosts h on h.room=r.id
    where r.id=p_room and h.screen=actor and h.campaign=s.campaign and h.host=r.host_id
      and r.status='live' and r.space='sala' for update of r;
   if not found then raise exception 'room_unavailable'; end if;
 elsif p_action is null or p_action not in ('list','check') then raise exception 'invalid_action';
 end if;

 -- No guest names, contact list, invitation links or chat data in the queue.
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'code',upper(left(r.id::text,8)),
   'guests',(select count(*) from public.mokubico_conversa_guests g where g.conversa_id=r.id and g.user_id not in (h.host,actor)))
   order by r.started_at,r.id),'[]'::jsonb)
 into rooms from public.mokubico_conversas r join private.ci27_hosts h on h.room=r.id and r.host_id=h.host
 where h.screen=actor and h.campaign=s.campaign and r.status='live' and r.space='sala'
   and (p_action='list' or r.id=p_room)
   and private.ci27_new_host(h.campaign,h.host) and private.campaign_token_authorized(h.campaign,h.host)
   and not exists(
    select 1 from public.blocked_users b where
     (b.blocker_id=actor or b.blocked_id=actor) and
     (case when b.blocker_id=actor then b.blocked_id else b.blocker_id end) in
      (select h.host union select g.user_id from public.mokubico_conversa_guests g where g.conversa_id=r.id)
   );
 if p_action='list' then return jsonb_build_object('rooms',rooms); end if;
 if jsonb_array_length(rooms)<>1 or (p_action='check' and s.showing is distinct from p_room)
 then raise exception 'room_unavailable'; end if;
 if p_action='start' then
   if s.showing is distinct from p_room then
    delete from public.mokubico_conversa_guests where conversa_id=s.showing and user_id=actor;
    update private.ci27_setup set showing=p_room where singleton;
   end if;
   insert into public.mokubico_conversa_guests(conversa_id,user_id) values(p_room,actor)
    on conflict(conversa_id,user_id) do nothing;
 end if;
 select livekit_room_name into media from public.mokubico_conversas r
 join public.mokubico_conversa_guests g on g.conversa_id=r.id
 where g.user_id=actor and r.id=p_room and r.status='live';
 if media is null then raise exception 'room_unavailable'; end if;
 return jsonb_build_object('media',media);
end $$;

create function public.ci27_booth(p_action text,p_room uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
 select private.ci27_booth(p_action,p_room);
$$;
revoke all on function private.ci27_booth(text,uuid),public.ci27_booth(text,uuid) from public,anon,authenticated;
grant execute on function private.ci27_booth(text,uuid),public.ci27_booth(text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
