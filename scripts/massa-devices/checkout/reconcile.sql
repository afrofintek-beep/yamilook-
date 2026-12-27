-- MASSA QAS only. Apply manually outside the production migration path.
create function payment_point_private.tap_balanced(ref uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((
 select o.payment_provider is null and o.status in ('paid','refunded')
 and o.buyer_id is not null and o.buyer_id<>o.seller_id
 and exists(select from payment_point_private.tap_paid t where t.ref=o.id and t.actor=o.buyer_id)
 and l.npay=1 and l.buyer=-o.amount and l.seller=o.amount
 and l.bad=0 and l.delta=0
 and case when o.status='paid' then l.nback=0 else
   l.nback=1 and l.giveback=o.amount and l.takeback=-o.amount end
 from public.payment_point_orders o
 join payment_point_private.nfc_requests n on n.id=o.id and not n.nearby and n.payer is null
 cross join lateral (
   select count(distinct journal_id) filter(where operation='payment') npay,
    count(distinct journal_id) filter(where operation='refund') nback,
    sum(amount) filter(where operation='payment' and user_id=o.buyer_id) buyer,
    sum(amount) filter(where operation='payment' and user_id=o.seller_id) seller,
    sum(amount) filter(where operation='refund' and user_id=o.buyer_id) giveback,
    sum(amount) filter(where operation='refund' and user_id=o.seller_id) takeback,
    count(*) filter(where (case
     when operation='payment' and user_id=o.buyer_id then amount<0
     when operation='payment' and user_id=o.seller_id then amount>0
     when operation='refund' and user_id=o.buyer_id then amount>0
     when operation='refund' and user_id=o.seller_id then amount<0
     else false end) is not true) bad, sum(amount) delta
   from public.payment_point_entries where reference=o.id
 ) l where o.id=ref),false)
$$;
revoke all on function payment_point_private.tap_balanced(uuid) from public,anon,authenticated;

create function public.massa_tap_receipt(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=auth.uid(); result jsonb;
begin
 if me is null or public.has_wallet_access() is not true then raise exception 'Acesso reservado'; end if;
 select jsonb_build_object('id',o.id,'amount',o.amount,'seller_id',o.seller_id,
   'seller_name',p.display_name,'own',o.seller_id=me,'expires_at',o.expires_at,
   'status',case when o.status='pending' and o.expires_at<=clock_timestamp() then 'expired' else o.status end,
   'balanced',payment_point_private.tap_balanced(o.id),
   'destination',case when o.seller_id=me then o.buyer_id else o.seller_id end)
 into result from public.payment_point_orders o
 join payment_point_private.nfc_requests n on n.id=o.id and n.payer is null and not n.nearby
 join public.profiles p on p.id=o.seller_id
 where o.id=p_id and o.payment_provider is null
 and (o.seller_id=me or o.buyer_id=me or (o.status='pending' and o.expires_at>clock_timestamp()));
 if result is null then raise exception 'Pedido indisponível ou expirado';end if;
 return result;
end $$;
revoke all on function public.massa_tap_receipt(uuid) from public,anon;
grant execute on function public.massa_tap_receipt(uuid) to authenticated;

-- The operator supplies reviewed, authorised AO test wallets only. No automatic invitations.
create function payment_point_private.expand_tap(target_count integer, new_shops uuid[])
returns integer language plpgsql security invoker set search_path='' as $$
declare seen integer; expected integer; shop uuid;
begin
 perform pg_advisory_xact_lock(7218961);
 lock table payment_point_private.nfc_merchants in share row exclusive mode;
 expected:=case target_count when 5 then 1 when 20 then 5 else null end;
 select count(*) into seen from payment_point_private.nfc_merchants;
 if expected is null or seen<>expected or cardinality(new_shops) is distinct from target_count-expected
 or exists(select from payment_point_private.nfc_merchants where not enabled or slot>expected)
 then raise exception 'Lote ou sequência inválidos';end if;
 if exists(select from payment_point_private.nfc_merchants m where
   not exists(select from public.payment_point_orders o where o.seller_id=m.seller and o.status='refunded'
     and o.amount=250000 and payment_point_private.tap_balanced(o.id))
   or exists(select from public.payment_point_orders o join payment_point_private.nfc_requests n using(id)
     where o.seller_id=m.seller and ((o.status='pending' and o.expires_at>clock_timestamp())
      or (o.status in ('paid','refunded') and not payment_point_private.tap_balanced(o.id))))
   or exists(select from payment_point_private.tap_frozen where actor=m.seller))
 then raise exception 'Concluir e reconciliar o pagamento de 2.500 Kz e a devolução em cada loja';end if;
 foreach shop in array new_shops loop
   if not exists(select from public.payment_point_wallets w join public.profiles p on p.id=w.user_id
     join public.wallet_pilot_access a on a.user_id=w.user_id where w.user_id=shop and w.merchant and p.country_code='AO')
     or exists(select from payment_point_private.tap_frozen where actor=shop)
   then raise exception 'Loja não elegível';end if;
   seen:=seen+1;
   insert into payment_point_private.nfc_merchants(slot,seller,enabled) values(seen,shop,true);
 end loop;
 return seen;
end $$;
revoke all on function payment_point_private.expand_tap(integer,uuid[]) from public,anon,authenticated,service_role;
