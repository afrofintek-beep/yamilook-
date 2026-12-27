-- Staging only. No accounts enrolled by default. One slot per approved merchant.
create table payment_point_private.nfc_merchants (
 slot smallint primary key check(slot between 1 and 20),
 seller uuid unique not null references public.payment_point_wallets(user_id),
 enabled boolean not null default false
);
create table payment_point_private.nfc_cards (
 slot smallint references payment_point_private.nfc_merchants not null,
 position smallint check(position between 1 and 5) not null,
 token uuid primary key default overlay(gen_random_uuid()::text placing '8' from 15 for 1)::uuid,
 enabled boolean not null default true,
 unique(slot,position)
);
create table payment_point_private.nfc_requests (
 id uuid primary key references public.payment_point_orders,
 payer uuid not null, token uuid not null references payment_point_private.nfc_cards
);
revoke all on payment_point_private.nfc_merchants, payment_point_private.nfc_cards,
 payment_point_private.nfc_requests from public, anon, authenticated;

create function payment_point_private.issue_nfc() returns trigger
language plpgsql set search_path='' as $$
begin
 insert into payment_point_private.nfc_cards(slot,position) select new.slot,i from generate_series(1,5) i;
 return new;
end $$;
create trigger issue_nfc after insert on payment_point_private.nfc_merchants
 for each row execute function payment_point_private.issue_nfc();

create function public.massa_nfc(tag uuid default null, cents bigint default null)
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
 if cents is null then return jsonb_build_object('seller',recipient,'name',label); end if;
 if cents not between 1 and 100000000 then raise exception 'Valor inválido'; end if;
 perform pg_advisory_xact_lock(hashtext(me::text));
 if exists(select 1 from payment_point_private.nfc_requests r join public.payment_point_orders o using(id)
   where r.payer=me and r.token=tag and o.status='pending' and o.expires_at>now()) then
   select o.id into ref from payment_point_private.nfc_requests r join public.payment_point_orders o using(id)
    where r.payer=me and r.token=tag and o.status='pending' and o.expires_at>now() and o.amount=cents;
   if ref is null then raise exception 'Pedido pendente'; end if;
   return to_jsonb(ref);
 end if;
 insert into public.payment_point_orders(id,seller_id,amount,description,expires_at)
 values(ref,recipient,cents,'NFC · MASSA/KUMBU · Simulação',now()+interval '5 minutes');
 insert into payment_point_private.nfc_requests values(ref,me,tag);
 return to_jsonb(ref);
end $$;
revoke all on function public.massa_nfc(uuid,bigint) from public,anon;
grant execute on function public.massa_nfc(uuid,bigint) to authenticated;

-- Keep existing wallet debit approval, double entry and refund machinery.
create function payment_point_private.guard_nfc() returns trigger
language plpgsql security definer set search_path='' as $$
declare req payment_point_private.nfc_requests;
begin
 select * into req from payment_point_private.nfc_requests where id=old.id;
 if not found then return new; end if;
 if new.payment_provider is not null or new.amount<>old.amount or new.seller_id<>old.seller_id then
  raise exception 'Apenas saldo simulado';
 end if;
 if new.status='paid' and old.status='pending' then
  perform 1 from payment_point_private.nfc_cards c join payment_point_private.nfc_merchants m using(slot)
   join public.payment_point_wallets w on w.user_id=m.seller
   where c.token=req.token and c.enabled and m.enabled and m.seller=new.seller_id and w.merchant
   and req.payer=auth.uid() and req.payer=new.buyer_id and old.expires_at>clock_timestamp()
   and payment_point_private.wallet_access_allowed(m.seller) for share of c,m;
  if not found then raise exception 'Pagamento NFC indisponível'; end if;
 end if;
 return new;
end $$;
create trigger guard_nfc before update on public.payment_point_orders
 for each row execute function payment_point_private.guard_nfc();
