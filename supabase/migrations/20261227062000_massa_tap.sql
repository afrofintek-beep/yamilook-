-- Only the NFC sandbox lane. One merchant order is payable once, independent of transport.
alter table payment_point_private.nfc_requests alter column payer drop not null;
alter table payment_point_private.nfc_requests add column nearby boolean not null default false;
create table payment_point_private.tap_days(
 actor uuid, local_day date, total bigint not null check(total between 1 and 10000000),primary key(actor,local_day));
create table payment_point_private.tap_paid(
 ref uuid primary key,actor uuid not null,paid_at timestamptz not null);
create index tap_velocity on payment_point_private.tap_paid(actor,paid_at);
create table payment_point_private.tap_frozen(actor uuid primary key, stopped timestamptz default now());
revoke all on payment_point_private.tap_days,payment_point_private.tap_paid,payment_point_private.tap_frozen from public,anon,authenticated;

create function payment_point_private.tap_check(a uuid,b uuid) returns void
language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(4512,least(hashtext(a::text),hashtext(b::text)));
 perform pg_advisory_xact_lock(4512,greatest(hashtext(a::text),hashtext(b::text)));
 if exists(select from payment_point_private.tap_frozen where actor in (a,b)) then raise exception 'Pagamentos por aproximação suspensos'; end if;
end $$;

create function public.massa_tap(op text, cents bigint default null, peer uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); merchant uuid; card uuid; ref uuid; previous bigint; via_ble boolean;
begin
 if me is null then raise exception 'Sessão necessária'; end if;
 if op='freeze' then
  perform pg_advisory_xact_lock(4512,hashtext(me::text));
  insert into payment_point_private.tap_frozen(actor) values(me) on conflict do nothing;
  return me;
 end if;
 if public.has_wallet_access() is not true then raise exception 'Acesso reservado'; end if;
 if op='resolve' then
  if peer is null or to_regprocedure('public.kumosi_exchange(text,uuid)') is null then raise exception 'KUMOSI indisponível'; end if;
  select (public.kumosi_exchange('resolve',peer)#>>'{}')::uuid into merchant;
  perform payment_point_private.tap_check(me,merchant);
  select o.id into ref from public.payment_point_orders o join payment_point_private.nfc_requests r using(id)
   where o.seller_id=merchant and r.nearby and r.payer is null and o.status='pending' and o.expires_at>clock_timestamp();
  if ref is null then raise exception 'Sem cobrança activa'; end if;
  return ref;
 end if;
 if op is null or op not in ('issue','nearby') or cents is null or cents not between 1 and 2500000 then raise exception 'Valor ou pedido inválido'; end if;
 if op='nearby' then
  if to_regprocedure('public.kumosi_exchange(text,uuid)') is null then raise exception 'KUMOSI indisponível'; end if;
  perform public.kumosi_exchange('check',null);
 end if;
 perform payment_point_private.tap_check(me,me);
 select c.token into card from payment_point_private.nfc_cards c join payment_point_private.nfc_merchants m using(slot)
 join public.payment_point_wallets w on w.user_id=m.seller
 where m.seller=me and c.enabled and m.enabled and w.merchant order by c.position limit 1 for share of c,m;
 if card is null then raise exception 'Comerciante fora do piloto'; end if;
 select o.id,o.amount,r.nearby into ref,previous,via_ble from public.payment_point_orders o join payment_point_private.nfc_requests r using(id)
  where o.seller_id=me and r.payer is null and o.status='pending' and o.expires_at>clock_timestamp() limit 1;
 if found then
  if previous<>cents or via_ble<>(op='nearby') then raise exception 'Aguarde o fim do pedido anterior'; end if;
  return ref;
 end if;
 ref:=gen_random_uuid();
 insert into public.payment_point_orders(id,seller_id,amount,description,expires_at)
 values(ref,me,cents,'NFC · MASSA/KUMBU · TAP · Simulação',now()+interval '30 seconds');
 insert into payment_point_private.nfc_requests(id,token,nearby) values(ref,card,op='nearby');
 return ref;
end $$;
revoke all on function public.massa_tap(text,bigint,uuid) from public,anon;
grant execute on function public.massa_tap(text,bigint,uuid) to authenticated;

create or replace function public.massa_nfc(tag uuid default null, cents bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); recipient uuid; ref uuid:=gen_random_uuid(); label text;
begin
 if me is null or public.has_wallet_access() is not true then raise exception 'Acesso reservado'; end if;
 if tag is null then
  return coalesce((select jsonb_agg(jsonb_build_object('token',c.token,'number',c.position) order by c.position)
    from payment_point_private.nfc_cards c join payment_point_private.nfc_merchants m using(slot)
    where m.seller=me and m.enabled and c.enabled),'[]'::jsonb);
 end if;
 select m.seller,p.display_name into recipient,label
 from payment_point_private.nfc_cards c join payment_point_private.nfc_merchants m using(slot)
 join public.payment_point_wallets w on w.user_id=m.seller
 join public.profiles p on p.id=m.seller
 where c.token=tag and c.enabled and m.enabled and w.merchant and m.seller<>me
 and payment_point_private.wallet_access_allowed(m.seller) for share of c,m;
 if recipient is null then raise exception 'Cartão indisponível'; end if;
 perform payment_point_private.tap_check(me,recipient);
 if cents is null then return jsonb_build_object('seller',recipient,'name',label); end if;
 if cents not between 1 and 2500000 then raise exception 'Valor inválido'; end if;
 perform pg_advisory_xact_lock(hashtext(me::text));
 if exists(select 1 from payment_point_private.nfc_requests r join public.payment_point_orders o using(id)
   where r.payer=me and r.token=tag and o.status='pending' and o.expires_at>now()) then
   select o.id into ref from payment_point_private.nfc_requests r join public.payment_point_orders o using(id)
    where r.payer=me and r.token=tag and o.status='pending' and o.expires_at>now() and o.amount=cents;
   if ref is null then raise exception 'Pedido pendente'; end if;
   return to_jsonb(ref);
 end if;
 insert into public.payment_point_orders(id,seller_id,amount,description,expires_at)
 values(ref,recipient,cents,'NFC · MASSA/KUMBU · Simulação',now()+interval '30 seconds');
 insert into payment_point_private.nfc_requests(id,payer,token) values(ref,me,tag);
 return to_jsonb(ref);
end $$;
revoke all on function public.massa_nfc(uuid,bigint) from public,anon;
grant execute on function public.massa_nfc(uuid,bigint) to authenticated;

-- Keep existing wallet debit approval, double entry and refund machinery.
create or replace function payment_point_private.guard_nfc() returns trigger
language plpgsql security definer set search_path='' as $$
declare req payment_point_private.nfc_requests; stamp timestamptz; day_key date;
begin
 select * into req from payment_point_private.nfc_requests where id=old.id;
 if not found then return new; end if;
 if new.payment_provider is not null or new.amount<>old.amount or new.seller_id<>old.seller_id then
  raise exception 'Apenas saldo simulado';
 end if;
 if new.status='paid' and old.status='pending' then
  perform payment_point_private.tap_check(new.buyer_id,new.seller_id);
  stamp:=clock_timestamp();
  day_key:=(stamp at time zone 'Africa/Luanda')::date;
  if new.amount>2500000 or old.created_at+interval '30 seconds'<=stamp then raise exception 'Limite NFC ou prazo excedido'; end if;
  if (select count(*) from payment_point_private.tap_paid where actor=new.buyer_id and paid_at>stamp-interval '60 seconds')>=3 then
    raise exception 'Pagamentos demasiado frequentes. Aguarde um minuto.';
  end if;
  insert into payment_point_private.tap_days as d values(new.buyer_id,day_key,new.amount)
    on conflict(actor,local_day) do update set total=d.total+excluded.total where d.total+excluded.total<=10000000;
  if not found then raise exception 'Limite diário de 100.000 Kz'; end if;
  insert into payment_point_private.tap_paid values(new.id,new.buyer_id,stamp);
  perform 1 from payment_point_private.nfc_cards c join payment_point_private.nfc_merchants m using(slot)
   join public.payment_point_wallets w on w.user_id=m.seller
   where c.token=req.token and c.enabled and m.enabled and m.seller=new.seller_id and w.merchant
   and (req.payer is null or req.payer=auth.uid()) and auth.uid()=new.buyer_id and new.buyer_id<>new.seller_id and old.expires_at>clock_timestamp()
   and payment_point_private.wallet_access_allowed(m.seller) for share of c,m;
  if not found then raise exception 'Pagamento NFC indisponível'; end if;
 end if;
 return new;
end $$;
