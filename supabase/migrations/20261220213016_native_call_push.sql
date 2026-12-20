-- APNs registration is bound to the authenticated login session. Revoked or
-- expired sessions are excluded during delivery, even if logout was offline.
create table public.native_call_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null references auth.sessions(id) on delete cascade,
 token text not null unique check (token ~ '^[0-9a-f]{64,200}$'),
 expires_at timestamptz not null,
 unique(session_id)
);
alter table public.native_call_devices enable row level security;
revoke all on public.native_call_devices from public, anon, authenticated;
grant all on public.native_call_devices to service_role;
create index native_call_devices_user on public.native_call_devices(user_id, expires_at);
create table public.native_call_deliveries (
 call_id uuid not null references public.calls(id) on delete cascade,
 device_id uuid not null references public.native_call_devices(id) on delete cascade,
 attempted_at timestamptz not null default now(),
 primary key(call_id,device_id)
);
alter table public.native_call_deliveries enable row level security;
revoke all on public.native_call_deliveries from public, anon, authenticated;
grant all on public.native_call_deliveries to service_role;
create index native_call_deliveries_recent on public.native_call_deliveries(device_id, attempted_at);

-- Caller is supplied only by the server after getUser validates its JWT.
-- Locked device row serializes deduplication and rate limits across requests.
create function public.claim_native_call_push(p_call uuid, p_device uuid, p_caller uuid)
-- Definer is required to inspect auth.sessions, which service_role cannot read.
-- EXECUTE is restricted to service_role below; all relations are qualified.
returns text language plpgsql security definer set search_path = '' as $$
declare d public.native_call_devices;
begin
 select * into d from public.native_call_devices where id=p_device for update;
 if not found or d.expires_at <= now() then return null; end if;
 if not exists(select 1 from auth.sessions s where s.id=d.session_id and s.user_id=d.user_id
   and (s.not_after is null or s.not_after > now())) then return null; end if;
 if not exists(select 1 from public.calls c join public.call_participants p on p.call_id=c.id
   where c.id=p_call and c.initiator_id=p_caller and c.status='ringing'
   and c.created_at > now()-interval '90 seconds' and c.created_at <= now()+interval '5 seconds'
   and p.user_id=d.user_id and p.user_id<>p_caller and p.status='ringing') then return null; end if;
 if exists(select 1 from public.blocked_users where
   (blocker_id=d.user_id and blocked_id=p_caller) or
   (blocker_id=p_caller and blocked_id=d.user_id)) then return null; end if;
 if (select count(*) from public.native_call_deliveries where device_id=p_device
   and attempted_at>now()-interval '1 minute')>=5 then return null; end if;
 insert into public.native_call_deliveries(call_id,device_id) values(p_call,p_device) on conflict do nothing;
 if not found then return null; end if;
 return d.token;
end; $$;
revoke all on function public.claim_native_call_push(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_native_call_push(uuid,uuid,uuid) to service_role;
