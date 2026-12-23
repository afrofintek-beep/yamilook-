alter table public.native_call_devices
 drop constraint kosolola_only_native_extensions,
 add constraint native_extensions_by_bundle check (
   app_bundle_id='com.kosolola.app' or
   (not message_alerts and (voip_token is null or app_bundle_id='com.yamilook.app'))
 );

create or replace function public.claim_kosolola_call_push(p_call uuid,p_device uuid,p_caller uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t text; b text; v text;
begin
 t:=public.claim_native_call_push(p_call,p_device,p_caller);
 if t is null then return null; end if;
 select d.app_bundle_id,d.voip_token into b,v from public.native_call_devices d where d.id=p_device and d.token=t;
 if b is null then return null; end if;
 return jsonb_build_object('token',t,'topic',b,'voip_token',case when b in ('com.kosolola.app','com.yamilook.app') then v else null end);
end; $$;
revoke all on function public.claim_kosolola_call_push(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_kosolola_call_push(uuid,uuid,uuid) to service_role;
