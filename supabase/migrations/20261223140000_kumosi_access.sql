-- Pilot access is denied until an administrator approves it.
create table public.kumosi_access (
 user_id uuid primary key references auth.users on delete cascade,
 state text not null check(state in ('pending','approved','denied','suspended')),
 expires_at timestamptz, changed_at timestamptz not null default now()
);
create table public.kumosi_audit (
 id bigint generated always as identity primary key,
 actor uuid references auth.users on delete set null,
 subject uuid references auth.users on delete set null,
 state text not null, reason text not null default '', created_at timestamptz not null default now()
);
create table public.kumosi_session (
 token uuid primary key default gen_random_uuid(),
 card uuid not null references public.afro_card(token) on delete cascade,
 holder uuid not null references auth.users on delete cascade,
 expires_at timestamptz not null default now()+interval '2 minutes'
);
alter table public.kumosi_access enable row level security;
alter table public.kumosi_audit enable row level security;
alter table public.kumosi_session enable row level security;
revoke all on public.kumosi_access,public.kumosi_audit,public.kumosi_session from public,anon,authenticated;
create function public.kumosi_allowed(who uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.kumosi_access where user_id=who and state='approved' and expires_at>now());
$$;
revoke all on function public.kumosi_allowed(uuid) from public,anon,authenticated;
create function public.kumosi_access_action(op text, target uuid default null, decision text default null, reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); adm boolean; result jsonb;
begin
 if me is null then raise exception 'authentication_required'; end if;
 adm:=coalesce(public.has_role(me,'admin'),false);
 if op='request' then
  insert into public.kumosi_access(user_id,state) values(me,'pending') on conflict(user_id) do nothing;
 elsif op in ('list','decide','audit') then
  if not adm then raise exception 'admin_required'; end if;
  if op='list' then return (select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('display_name',p.display_name,'username',p.username)),'[]') from public.kumosi_access a left join public.public_profiles p on p.id=a.user_id); end if;
  if op='audit' then return (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from (select * from public.kumosi_audit order by id desc limit 100) a); end if;
  if target is null or decision not in ('approved','denied','suspended') or decision is null or length(reason)>500 then raise exception 'invalid_decision'; end if;
  insert into public.kumosi_access(user_id,state,expires_at) values(target,decision,case when decision='approved' then now()+interval '30 days' end)
   on conflict(user_id) do update set state=excluded.state,expires_at=excluded.expires_at,changed_at=now();
  insert into public.kumosi_audit(actor,subject,state,reason) values(me,target,decision,coalesce(reason,''));
  delete from public.kumosi_session where holder=target;
 elsif op<>'status' then raise exception 'invalid_operation'; end if;
 select to_jsonb(a) into result from public.kumosi_access a where user_id=me;
 return coalesce(result,jsonb_build_object('state','none'))||jsonb_build_object('allowed',public.kumosi_allowed(me),'admin',adm);
end $$;
create function public.kumosi_exchange(op text, ref_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); peer uuid; session_token uuid;
begin
 if me is null then raise exception 'authentication_required'; end if;
 if op='stop' then delete from public.kumosi_session where holder=me; return 'true'; end if;
 -- Locks serialize suspension against session creation and request submission.
 perform 1 from public.kumosi_access where user_id=me for share;
 if not public.kumosi_allowed(me) then raise exception 'kumosi_access_required'; end if;
 if op='check' then return 'true'; end if;
 if op='host' then
  perform 1 from public.afro_card where token=ref_id and holder=me and state='active' for share;
  if not found then raise exception 'card_unavailable'; end if;
  delete from public.kumosi_session where holder=me or expires_at<now();
  insert into public.kumosi_session(card,holder) values(ref_id,me) returning kumosi_session.token into session_token;
  return to_jsonb(session_token);
 end if;
 select s.holder into peer from public.kumosi_session s join public.afro_card c on c.token=s.card
 where s.token=ref_id and s.expires_at>now() and c.state='active' for share of c;
 perform 1 from public.kumosi_access where user_id=peer for share;
 if peer is null or peer=me or not public.kumosi_allowed(peer) then raise exception 'peer_unavailable'; end if;
 if exists(select 1 from public.blocked_users where (blocker_id=me and blocked_id=peer) or (blocker_id=peer and blocked_id=me)) then raise exception 'peer_unavailable'; end if;
 if op='resolve' then return to_jsonb(peer); end if;
 if op='request' then
  perform pg_advisory_xact_lock(hashtextextended(least(me::text,peer::text)||greatest(me::text,peer::text),0));
  if exists(select 1 from public.friend_requests where ((sender_id=me and receiver_id=peer) or (sender_id=peer and receiver_id=me)) and status in ('pending','accepted','blocked')) then raise exception 'request_exists'; end if;
  insert into public.friend_requests(sender_id,receiver_id) values(me,peer);
  return 'true';
 end if;
 raise exception 'invalid_operation';
end $$;
revoke all on function public.kumosi_access_action(text,uuid,text,text),public.kumosi_exchange(text,uuid) from public,anon;
grant execute on function public.kumosi_access_action(text,uuid,text,text),public.kumosi_exchange(text,uuid) to authenticated;
