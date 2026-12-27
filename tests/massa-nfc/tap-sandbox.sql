-- Empty isolated sandbox only. Synthetic accounts rolled back.
begin;
do $$
declare actor uuid; tag_id uuid; ref uuid; i int;
begin
 for i in 1..21 loop
  actor:=gen_random_uuid();
  insert into auth.users(id,email,raw_user_meta_data) values(actor,actor::text||'@example.invalid','{}');
  insert into public.profiles(id,display_name,username) values(actor,'NFC teste','nfc'||left(actor::text,8)) on conflict(id) do nothing;
  insert into public.wallet_pilot_access(user_id,granted_by) values(actor,actor);
  insert into public.payment_point_wallets(user_id,merchant) values(actor,true) on conflict(user_id) do update set merchant=true;
  if i<=20 then insert into payment_point_private.nfc_merchants values(i,actor,true); end if;
 end loop;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','session_id',gen_random_uuid())::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',(select seller from payment_point_private.nfc_merchants where slot=1),'role','authenticated','session_id',gen_random_uuid())::text,true);
 ref:=public.massa_tap('issue',2500000);
 if ref is distinct from public.massa_tap('issue',2500000) then raise exception 'duplicate'; end if;
 if not exists(select from public.payment_point_orders where id=ref and expires_at-created_at=interval '30 seconds') then raise exception 'expiry'; end if;
 begin
  perform public.massa_tap('issue',2500001);
  raise exception 'too high';
 exception when others then if sqlerrm not like '%inválido%' then raise;end if;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','session_id',gen_random_uuid())::text,true);
 begin
  perform public.payment_point_action('pay',ref);
  raise exception 'debited';
 exception when others then if sqlerrm not like '%chave%' and sqlerrm not like '%limite%' then raise;end if;end;
 select token into tag_id from payment_point_private.nfc_cards limit 1;
 ref:=(public.massa_nfc(tag_id,2500)#>>'{}')::uuid;
 if public.massa_nfc(tag_id,2500) is distinct from to_jsonb(ref) then raise exception 'retry';end if;
 perform public.payment_point_action('view',ref);
begin
 perform public.payment_point_action('pay',ref);
 raise exception 'unexpected debit';
 exception when others then if sqlerrm not like '%chave%' then raise;end if; end;
end $$;
select count(*) cards,count(distinct slot) merchants,(select count(*) from payment_point_private.nfc_requests) requests from payment_point_private.nfc_cards;
rollback;