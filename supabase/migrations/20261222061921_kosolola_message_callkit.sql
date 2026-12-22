-- Additive; old clients retain their existing alert behavior. No changes to auth or YAMILOOK.
alter table public.native_call_devices add column message_alerts boolean not null default false,
 add column voip_token text unique check (voip_token is null or voip_token ~ '^[0-9a-f]{64,200}$');
alter table public.native_call_devices add constraint kosolola_only_native_extensions check
 (app_bundle_id='com.kosolola.app' or (not message_alerts and voip_token is null));

create table public.kosolola_message_push_queue (
 message_id uuid not null references public.messages(id) on delete cascade,
 device_id uuid not null references public.native_call_devices(id) on delete cascade,
 queued_at timestamptz not null default now(),
 attempted_at timestamptz,
 primary key(message_id,device_id)
);
alter table public.kosolola_message_push_queue enable row level security;
revoke all on public.kosolola_message_push_queue from public,anon,authenticated;
grant all on public.kosolola_message_push_queue to service_role;
create index kosolola_message_push_pending on public.kosolola_message_push_queue(queued_at) where attempted_at is null;

-- The trigger never performs a network request or copies message content.
-- Explicit opt-in per device; do not alert sender, muted conversations or blocked contacts.
create schema if not exists kosolola_push_private;
revoke all on schema kosolola_push_private from public,anon,authenticated;
create function kosolola_push_private.enqueue_message() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.is_deleted is true or new.sender_id is null or new.created_at < now()-interval '2 minutes' or
    new.created_at > now()+interval '5 seconds' or (new.expires_at is not null and new.expires_at <= now()) then return new; end if;
 insert into public.kosolola_message_push_queue(message_id,device_id)
 select new.id,d.id from public.conversation_participants p
 join public.native_call_devices d on d.user_id=p.user_id
 where p.conversation_id=new.conversation_id and p.user_id<>new.sender_id
 and exists(select 1 from public.conversation_participants sender where sender.conversation_id=new.conversation_id and sender.user_id=new.sender_id) and p.is_muted is not true
 and d.app_bundle_id='com.kosolola.app' and d.message_alerts and d.expires_at>now()
 and not exists(select 1 from public.blocked_users b where (b.blocker_id=p.user_id and b.blocked_id=new.sender_id) or (b.blocker_id=new.sender_id and b.blocked_id=p.user_id))
 on conflict do nothing;
 return new;
exception when others then
 -- Alerts must never make a valid chat INSERT fail. Internal monitoring can inspect queue and cron.
 raise warning 'KOSOLOLA push enqueue failed (SQLSTATE %)', SQLSTATE;
 return new;
end; $$;
revoke all on function kosolola_push_private.enqueue_message() from public,anon,authenticated;
create trigger kosolola_message_push_after_insert after insert on public.messages for each row execute function kosolola_push_private.enqueue_message();

-- Single-use capability for the worker. No service-role key in pg_net or cron.
create table kosolola_push_private.worker_nonce (nonce uuid primary key, expires_at timestamptz not null);
create function public.claim_kosolola_message_push(p_nonce uuid)
returns table(message_id uuid,conversation_id uuid,device_id uuid,token text)
language plpgsql security definer set search_path='' as $$
begin
 delete from kosolola_push_private.worker_nonce n where n.nonce=p_nonce and n.expires_at>now();
 if not found then return; end if;
 return query with batch as (
 select q.message_id,q.device_id from public.kosolola_message_push_queue q
 where q.attempted_at is null and q.queued_at>now()-interval '2 minutes'
 order by q.queued_at limit 50 for update skip locked
 ), claimed as (
 update public.kosolola_message_push_queue q set attempted_at=now()
 from batch b where q.message_id=b.message_id and q.device_id=b.device_id returning q.message_id,q.device_id
 )
 select m.id,m.conversation_id,d.id,d.token from claimed q
 join public.messages m on m.id=q.message_id
 join public.native_call_devices d on d.id=q.device_id
 join public.conversation_participants p on p.conversation_id=m.conversation_id and p.user_id=d.user_id
 join auth.sessions s on s.id=d.session_id and s.user_id=d.user_id
 where d.app_bundle_id='com.kosolola.app' and d.message_alerts and d.expires_at>now()
 and (s.not_after is null or s.not_after>now())
 and m.is_deleted is not true and (m.expires_at is null or m.expires_at>now())
 and p.user_id<>m.sender_id and p.is_muted is not true
 and exists(select 1 from public.conversation_participants sender where sender.conversation_id=m.conversation_id and sender.user_id=m.sender_id)
 and (p.last_read_at is null or p.last_read_at<m.created_at)
 and not exists(select 1 from public.blocked_users b where (b.blocker_id=d.user_id and b.blocked_id=m.sender_id) or (b.blocker_id=m.sender_id and b.blocked_id=d.user_id));
end; $$;
revoke all on function public.claim_kosolola_message_push(uuid) from public,anon,authenticated;
grant execute on function public.claim_kosolola_message_push(uuid) to service_role;

-- Restricted to database scheduler owner. No persistent secrets in HTTP headers.
create function kosolola_push_private.dispatch() returns void language plpgsql security definer set search_path='' as $$
declare n uuid;
begin
 delete from kosolola_push_private.worker_nonce where expires_at<=now();
 delete from public.kosolola_message_push_queue where queued_at<now()-interval '1 day';
 if not exists(select 1 from public.kosolola_message_push_queue where attempted_at is null and queued_at>now()-interval '2 minutes') then return; end if;
 if exists(select 1 from kosolola_push_private.worker_nonce) then return; end if;
 n:=gen_random_uuid();
 insert into kosolola_push_private.worker_nonce values(n,now()+interval '30 seconds');
 perform net.http_post(url:='https://rfayqekonkovfbkwjjum.supabase.co/functions/v1/kosolola-message-push',
 headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('nonce',n),timeout_milliseconds:=10000);
end; $$;
revoke all on function kosolola_push_private.dispatch() from public,anon,authenticated;
-- Schedule only after worker has been deployed and the pilot has passed validation.

create function public.claim_kosolola_call_push(p_call uuid,p_device uuid,p_caller uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t text; b text; v text;
begin
 t:=public.claim_native_call_push(p_call,p_device,p_caller);
 if t is null then return null; end if;
 select d.app_bundle_id,d.voip_token into b,v from public.native_call_devices d where d.id=p_device and d.token=t;
 if b is null then return null; end if;
 return jsonb_build_object('token',t,'topic',b,'voip_token',case when b='com.kosolola.app' then v else null end);
end; $$;
revoke all on function public.claim_kosolola_call_push(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_kosolola_call_push(uuid,uuid,uuid) to service_role;
