-- A random receipt per delivery. No account session or APNs token in the status request.
alter table public.native_call_deliveries add column ring_ticket uuid;
revoke all on public.native_call_deliveries from public, anon, authenticated;

create or replace function public.claim_kosolola_call_push(p_call uuid,p_device uuid,p_caller uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t text; b text; v text; ticket uuid;
begin
 t:=public.claim_native_call_push(p_call,p_device,p_caller);
 if t is null then return null; end if;
 select d.app_bundle_id,d.voip_token into b,v from public.native_call_devices d where d.id=p_device and d.token=t;
 if b is null then return null; end if;
 if b='com.kosolola.app' and v is not null then
   update public.native_call_deliveries set ring_ticket=gen_random_uuid()
   where call_id=p_call and device_id=p_device returning ring_ticket into ticket;
 end if;
 return jsonb_build_object('ring_ticket',ticket,'token',t,'topic',b,'voip_token',case when b in ('com.kosolola.app','com.yamilook.app') then v else null end);
end; $$;
revoke all on function public.claim_kosolola_call_push(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_kosolola_call_push(uuid,uuid,uuid) to service_role;

-- Invalid, stale and ended calls all return false. No access to call content.
create function public.kosolola_still_ringing(p_call uuid,p_ticket uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
   select 1 from public.native_call_deliveries n
   join public.native_call_devices d on d.id=n.device_id
   join public.calls c on c.id=n.call_id
   join public.call_participants p on p.call_id=c.id and p.user_id=d.user_id
   where n.call_id=p_call and n.ring_ticket=p_ticket
     and n.attempted_at > now()-interval '90 seconds'
     and d.app_bundle_id='com.kosolola.app' and d.expires_at>now() and d.voip_token is not null
     and c.created_at>now()-interval '90 seconds' and c.ended_at is null
     and c.status='ringing' and p.status='ringing' and not c.is_group_call
 );
$$;
revoke all on function public.kosolola_still_ringing(uuid,uuid) from public;
grant execute on function public.kosolola_still_ringing(uuid,uuid) to anon,authenticated;
