-- Run only on the isolated staging branch, with an unused Redmi/iOS1 pair.
-- Temporary request, authenticated receiver checks, no changes committed.
begin;
do $$
declare
 a uuid := (select id from public.profiles where username='kumosi_redmi');
 b uuid := (select id from public.profiles where username='kumosi_ios1');
 req uuid := gen_random_uuid();
begin
 if exists(select 1 from public.contacts where user_id in (a,b) and contact_user_id in (a,b)) then raise exception 'fixture conflict'; end if;
 insert into public.friend_requests(id,sender_id,receiver_id) values(req,a,b);
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 begin
  perform public.respond_friend_request(req,true);
  raise exception 'sender accepted';
 exception when others then if sqlerrm <> 'request_unavailable' then raise; end if; end;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 begin
  perform public.respond_friend_request(req,false);
  if not exists(select 1 from public.friend_requests where id=req and status='rejected') then raise exception 'reject failed'; end if;
  if exists(select 1 from public.contacts where user_id=b and contact_user_id=a) then raise exception 'unexpected contact'; end if;
  raise exception 'undo rejection' using errcode='ZX001';
 exception when sqlstate 'ZX001' then null; end;
 perform public.respond_friend_request(req,true);
 perform public.respond_friend_request(req,true);
 reset role;
 if (select count(*) from public.contacts where (user_id=a and contact_user_id=b) or (user_id=b and contact_user_id=a))<>2 then raise exception 'missing pair'; end if;
 if not exists(select 1 from public.friend_requests where id=req and status='accepted') then raise exception 'missing acceptance'; end if;
end $$;
select 'passed' as checks;
rollback;
