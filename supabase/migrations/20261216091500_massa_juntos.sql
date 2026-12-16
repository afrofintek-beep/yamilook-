-- Sandbox only. No balance writes. Each share uses the existing payment point.
create schema if not exists massa_juntos;
revoke all on schema massa_juntos from public, anon, authenticated;
create table massa_juntos.groups (
 id uuid primary key, owner_id uuid not null, title text not null check(length(title) between 1 and 70),
 token uuid unique default gen_random_uuid(), expires timestamptz default now()+interval '24 hours'
);
create table massa_juntos.members (
 group_id uuid references massa_juntos.groups, member uuid, primary key(group_id,member)
);
create table massa_juntos.bills (
 id uuid primary key, owner_id uuid not null, title text not null check(length(title) between 1 and 70),
 category text not null check(length(category) between 1 and 40), phase text not null check(phase in ('before','during','after')),
 total bigint not null check(total between 1 and 100000000), created timestamptz default now()
);
create table massa_juntos.shares (
 bill uuid references massa_juntos.bills, member uuid, amount bigint not null check(amount between 0 and 100000000),
 request_id uuid unique references public.payment_point_orders(id), primary key(bill,member)
);
alter table massa_juntos.groups enable row level security;
alter table massa_juntos.members enable row level security;
alter table massa_juntos.bills enable row level security;
alter table massa_juntos.shares enable row level security;
revoke all on all tables in schema massa_juntos from public, anon, authenticated;

create function public.massa_juntos_test(p_action text, p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid := auth.uid(); k uuid := (p_data->>'id')::uuid; g massa_juntos.groups;
 part jsonb; person uuid; cents bigint; ref uuid; result jsonb;
begin
 if u is null or u is distinct from (p_data->>'actor')::uuid or payment_point_private.wallet_access_allowed(u) is not true then
   raise exception 'Carteira indisponível' using errcode='42501';
 end if;
 if p_action='group' then
   insert into massa_juntos.groups(id,owner_id,title) values(k,u,btrim(p_data->>'title'));
 elsif p_action='rotate' then
   update massa_juntos.groups set token=gen_random_uuid(),expires=now()+interval '24 hours' where id=k and owner_id=u;
 elsif p_action='close' then
   update massa_juntos.groups set token=null,expires=now() where id=k and owner_id=u;
 elsif p_action='leave' then
   delete from massa_juntos.members where group_id=k and member=u;
 elsif p_action='remove' then
   delete from massa_juntos.members where group_id=k and member=(p_data->>'member')::uuid
     and exists(select 1 from massa_juntos.groups where id=k and owner_id=u);
 elsif p_action in ('inspect','join') then
   select * into g from massa_juntos.groups where token=(p_data->>'token')::uuid and expires>now() for update;
   if g.id is null or g.owner_id=u or exists(select 1 from public.contacts c where c.is_blocked and
     (c.user_id,c.contact_user_id) in ((u,g.owner_id),(g.owner_id,u))) then raise exception 'Convite indisponível'; end if;
   if p_action='inspect' then
     return jsonb_build_object('title',g.title,'owner',(select username from public.profiles where id=g.owner_id));
   end if;
   if (select count(*) from massa_juntos.members where group_id=g.id)>=49 then raise exception 'Grupo completo'; end if;
   insert into massa_juntos.members values(g.id,u) on conflict do nothing;
 elsif p_action='bill' then
   if jsonb_array_length(p_data->'parts') not between 2 and 50 then raise exception 'Participantes inválidos'; end if;
   insert into massa_juntos.bills(id,owner_id,title,category,phase,total)
     values(k,u,btrim(p_data->>'title'),p_data->>'category',p_data->>'phase',(p_data->>'total')::bigint);
   perform public.payment_point_action('merchant');
   for part in select value from jsonb_array_elements(p_data->'parts') loop
     person := (part->>'id')::uuid; cents := (part->>'amount')::bigint; ref := null;
     if person<>u and cents>0 then
       if payment_point_private.wallet_access_allowed(person) is not true or
         exists(select 1 from public.contacts c where c.is_blocked and (c.user_id,c.contact_user_id) in ((u,person),(person,u)))
         or not (exists(select 1 from public.contacts where user_id=u and contact_user_id=person and not is_blocked)
          or exists(select 1 from massa_juntos.members m join massa_juntos.groups a on a.id=m.group_id where a.owner_id=u and m.member=person))
         then raise exception 'Participante indisponível'; end if;
       ref := gen_random_uuid();
       perform public.payment_point_action('create',ref,cents,'JUNTOS · '||btrim(p_data->>'title'));
     elsif person<>u then raise exception 'Parcela inválida';
     end if;
     insert into massa_juntos.shares values(k,person,cents,ref);
   end loop;
   if not exists(select 1 from massa_juntos.shares where bill=k and member=u)
     or (select sum(amount) from massa_juntos.shares where bill=k)<>(p_data->>'total')::bigint
     then raise exception 'Soma inválida'; end if;
 elsif p_action is distinct from 'list' then raise exception 'Acção inválida';
 end if;

 select jsonb_build_object(
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'own',a.owner_id=u,
   'owner',p.username,'token',case when a.owner_id=u and a.expires>now() then a.token end,
   'members',case when a.owner_id=u then coalesce((select jsonb_agg(jsonb_build_object('id',m.member,'name',x.username))
   from massa_juntos.members m join public.profiles x on x.id=m.member where m.group_id=a.id),'[]') else '[]'::jsonb end))
   from massa_juntos.groups a join public.profiles p on p.id=a.owner_id where a.owner_id=u
    or exists(select 1 from massa_juntos.members where group_id=a.id and member=u)),'[]'),
 'bills',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'category',b.category,'phase',b.phase,
   'created',b.created,'total',b.total,'owner',p.username,'own',b.owner_id=u,
   'parts',(select jsonb_agg(jsonb_build_object('name',x.username,'amount',s.amount,'request',s.request_id,
     'status',case when s.member=b.owner_id then 'self' when o.status='paid' and o.buyer_id<>s.member then 'other'
       when o.status='pending' and o.expires_at<=now() then 'expired' else o.status end))
     from massa_juntos.shares s join public.profiles x on x.id=s.member left join public.payment_point_orders o on o.id=s.request_id
     where s.bill=b.id and (b.owner_id=u or s.member=u))) order by b.created desc)
   from massa_juntos.bills b join public.profiles p on p.id=b.owner_id
   where exists(select 1 from massa_juntos.shares where bill=b.id and member=u)),'[]')) into result;
 return result;
end $$;
revoke all on function public.massa_juntos_test(text,jsonb) from public, anon;
grant execute on function public.massa_juntos_test(text,jsonb) to authenticated;
