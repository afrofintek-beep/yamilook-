-- Preserve existing YAMILOOK destinations. The authenticated session remains part of every registration.
alter table public.native_call_devices
 add column app_bundle_id text not null default 'com.yamilook.app'
 check (app_bundle_id in ('com.yamilook.app','com.kosolola.app'));
-- Keep the existing unique(session_id) constraint for legacy clients and rollback.
-- Independently installed applications authenticate with distinct sessions.

-- Reuse the original security-definer eligibility check and row lock. The topic
-- and token are read within that transaction, so a concurrent update cannot
-- point the same claim at a different application. Only service_role can invoke.
create function public.claim_native_call_push_topic(p_call uuid,p_device uuid,p_caller uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t text; b text;
begin
 t := public.claim_native_call_push(p_call,p_device,p_caller);
 if t is null then return null; end if;
 select d.app_bundle_id into b from public.native_call_devices d where d.id=p_device and d.token=t;
 if b is null then return null; end if;
 return jsonb_build_object('token',t,'topic',b);
end; $$;
revoke all on function public.claim_native_call_push_topic(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_native_call_push_topic(uuid,uuid,uuid) to service_role;
