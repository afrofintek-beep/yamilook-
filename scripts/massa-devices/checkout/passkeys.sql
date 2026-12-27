-- Only for massa-unitel-sandbox. No active origin until the HTTPS deployment is verified.
create table wallet_security.tap_site (
 single boolean primary key default true check(single),
 rp text not null check(rp ~ '^[a-z0-9][a-z0-9.-]+[.][a-z]+$' and rp not like '%.localhost' and rp not like '%yamilook.com' and rp not like '%kosolola.com')
);
create table wallet_security.tap_keys (
 holder uuid primary key references auth.users(id) on delete cascade,
 rp text not null, credential text unique not null, key_bytes bytea not null,
 counter bigint not null check(counter>=0), created_at timestamptz default now() not null
);
create table wallet_security.tap_challenges (
 challenge text primary key, holder uuid not null references auth.users(id) on delete cascade,
 sid uuid not null, rp text not null, purpose text not null check(purpose in ('register','authorize')),
 operation jsonb, expires_at timestamptz not null, unique(holder,sid),
 check((purpose='authorize')=(operation is not null))
);
alter table wallet_security.tap_site enable row level security;
alter table wallet_security.tap_keys enable row level security;
alter table wallet_security.tap_challenges enable row level security;
revoke all on wallet_security.tap_site,wallet_security.tap_keys,wallet_security.tap_challenges from public,anon,authenticated;

create function public.massa_key_start(p_action text,p_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); session uuid:=(auth.jwt()->>'session_id')::uuid;
 site text; cred text; op jsonb; receipt jsonb; token text; until_ts timestamptz;
begin
 select rp into site from wallet_security.tap_site;
 if site is null or me is null or public.has_wallet_access() is not true or auth.jwt()->>'aal' is distinct from 'aal2'
 or not exists(select from auth.sessions where user_id=me and id=session and (not_after is null or not_after>now()))
 then raise exception 'Sessão de teste e segundo factor necessários';end if;
 select credential into cred from wallet_security.tap_keys where holder=me and rp=site;
 if p_action='status' then return jsonb_build_object('rp',site,'registered',cred is not null);end if;
 until_ts:=clock_timestamp()+interval '90 seconds';
 if p_action='register' and cred is null and p_id is null then
   op:=null;
 elsif p_action in ('pay','refund') and cred is not null then
   receipt:=public.massa_tap_receipt(p_id);
   if p_action='pay' then
     if receipt->>'status'<>'pending' or (receipt->>'own')::boolean then raise exception 'Pedido indisponível';end if;
     until_ts:=least(until_ts,(receipt->>'expires_at')::timestamptz);
   else
     if receipt->>'status'<>'paid' or not (receipt->>'own')::boolean or not (receipt->>'balanced')::boolean
     then raise exception 'Reembolso indisponível';end if;
   end if;
   op:=jsonb_build_object('action',p_action,'id',p_id,'amount',(receipt->>'amount')::bigint,
        'destination',receipt->>'destination','currency','AOA');
 else raise exception 'Operação ou chave indisponível';end if;
 token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 insert into wallet_security.tap_challenges as c(challenge,holder,sid,rp,purpose,operation,expires_at)
 values(token,me,session,site,case when op is null then 'register' else 'authorize' end,op,until_ts)
 on conflict(holder,sid) do update set challenge=excluded.challenge,rp=excluded.rp,purpose=excluded.purpose,
   operation=excluded.operation,expires_at=excluded.expires_at;
 return jsonb_build_object('challenge',token,'rp',site,'credential',cred,'operation',op,'expires_at',until_ts);
end $$;
revoke all on function public.massa_key_start(text,uuid) from public,anon;
grant execute on function public.massa_key_start(text,uuid) to authenticated;

create function public.massa_key_read(p_holder uuid,p_session uuid,p_challenge text,p_id text)
returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('purpose',c.purpose,'rp',c.rp,'operation',c.operation,'counter',k.counter,'key',encode(k.key_bytes,'base64'))
 from wallet_security.tap_challenges c join wallet_security.tap_site s using(rp)
 join auth.sessions a on a.id=c.sid and a.user_id=c.holder and (a.not_after is null or a.not_after>now())
 left join wallet_security.tap_keys k on k.holder=c.holder and k.credential=p_id and k.rp=c.rp
 where c.challenge=p_challenge and c.holder=p_holder and c.sid=p_session and c.expires_at>clock_timestamp()
$$;

create function public.massa_key_finish(p_holder uuid,p_session uuid,p_challenge text,p_id text,p_purpose text,
 p_operation jsonb,p_key text,p_counter bigint,p_relying_party text) returns void
language plpgsql security definer set search_path='' as $$
declare c wallet_security.tap_challenges;
begin
 if not exists(select from auth.sessions where user_id=p_holder and id=p_session and (not_after is null or not_after>now()))
 or payment_point_private.wallet_access_allowed(p_holder) is not true then raise exception 'Sessão inválida';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_holder::text,0));
 delete from wallet_security.tap_challenges where holder=p_holder and sid=p_session and challenge=p_challenge
 and purpose=p_purpose and rp=p_relying_party and rp=(select rp from wallet_security.tap_site)
 and operation is not distinct from p_operation and expires_at>clock_timestamp() returning * into c;
 if not found then raise exception 'Confirmação indisponível';end if;
 if c.purpose='register' then
   insert into wallet_security.tap_keys(holder,rp,credential,key_bytes,counter)
   values(c.holder,c.rp,p_id,decode(p_key,'base64'),p_counter);
 else
   update wallet_security.tap_keys set counter=p_counter where holder=c.holder and credential=p_id and rp=c.rp
     and (p_counter>counter or (p_counter=0 and counter=0));
   if not found then raise exception 'Chave indisponível';end if;
   delete from wallet_security.approvals where holder=p_holder and expires_at<=clock_timestamp();
   insert into wallet_security.approvals(holder,session_id,operation,expires_at)
   values(c.holder,c.sid,c.operation,least(c.expires_at,clock_timestamp()+interval '30 seconds'))
   on conflict(holder,session_id,operation) do update set expires_at=excluded.expires_at;
 end if;
end $$;
revoke all on function public.massa_key_read(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.massa_key_finish(uuid,uuid,text,text,text,jsonb,text,bigint,text) from public,anon,authenticated;
grant execute on function public.massa_key_read(uuid,uuid,text,text) to service_role;
grant execute on function public.massa_key_finish(uuid,uuid,text,text,text,jsonb,text,bigint,text) to service_role;
