-- Re-check both participants on debit even if the order reference was forwarded.
create function payment_point_private.tap_nearby_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.status='pending' and new.status='paid' and exists(
  select from payment_point_private.nfc_requests where id=old.id and nearby
 ) then
  if to_regprocedure('public.kumosi_exchange(text,uuid)') is null then raise exception 'KUMOSI indisponível'; end if;
  perform public.kumosi_exchange('check',null);
  perform 1 from public.kumosi_session s join public.afro_card c on c.token=s.card
    where s.holder=new.seller_id and s.expires_at>clock_timestamp() and c.state='active'
    and public.kumosi_allowed(new.seller_id) and not exists(
      select from public.blocked_users where (blocker_id,blocked_id) in
        ((new.seller_id,new.buyer_id),(new.buyer_id,new.seller_id))
    ) for share of s,c;
  if not found then raise exception 'Sessão KUMOSI indisponível'; end if;
 end if;
 return new;
end $$;
create trigger tap_nearby_guard before update on public.payment_point_orders
 for each row execute function payment_point_private.tap_nearby_guard();
