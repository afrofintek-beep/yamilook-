create or replace function public.chuva_event_card() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('name',trim(b.business_name),'logo',b.logo_url,'cover',b.cover_image_url,
 'moderator',coalesce(auth.uid()=b.user_id or exists(select 1 from private.ci27_staff s where s.member=auth.uid() and s.duty in ('owner','coord')),false))
from public.business_event_pages e join public.business_profiles b on b.id=e.business_id where e.slug='reveillon-2027' and b.is_active
$$;
revoke all on function public.chuva_event_card() from public;
grant execute on function public.chuva_event_card() to anon,authenticated;
create or replace function public.chuva_moderate(item uuid, hide boolean) returns text language plpgsql security definer set search_path='' as $$
declare payload text;
begin
 if auth.uid() is null or not coalesce((public.chuva_event_card()->>'moderator')::boolean,false) then raise exception 'Acesso reservado'; end if;
 payload:=item::text||'|'||case when hide then 'hide' else 'show' end||'|'||(floor(extract(epoch from now()))::bigint+40)::text;
 return (select split_part(payload,'|',3)||'.'||encode(extensions.hmac(convert_to('ci27|album|'||payload,'UTF8'),s.proof_key,'sha256'),'hex') from private.ci27_setup s where singleton);
end $$;
revoke all on function public.chuva_moderate(uuid,boolean) from public,anon;
grant execute on function public.chuva_moderate(uuid,boolean) to authenticated;