-- Collaborative consumption drafts. Serialised edits, explicit confirmations, existing test payments.
create table massa_juntos.rooms (
 id uuid primary key references massa_juntos.groups(id),
 owner_id uuid not null, title text not null check(length(title) between 1 and 70),
 items jsonb not null, revision integer not null default 1, bill_id uuid,
 final_parts jsonb,
 closed boolean not null default false, created_at timestamptz not null default now()
);
create table massa_juntos.claims (
 room_id uuid references massa_juntos.rooms(id), item_index integer not null,
 user_id uuid not null, primary key(room_id,item_index,user_id)
);
create table massa_juntos.confirmations (
 room_id uuid references massa_juntos.rooms(id), user_id uuid not null,
 revision integer not null, primary key(room_id,user_id)
);
alter table massa_juntos.rooms enable row level security;
alter table massa_juntos.claims enable row level security;
alter table massa_juntos.confirmations enable row level security;
revoke all on massa_juntos.rooms,massa_juntos.claims,massa_juntos.confirmations from public,anon,authenticated;

create function massa_juntos.room_parts(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare item jsonb; i integer:=0; amount bigint; people uuid[]; person uuid; n integer; share bigint;
 totals jsonb:='{}'; result jsonb:='[]'; r massa_juntos.rooms;
begin
 select * into strict r from massa_juntos.rooms where id=p_room;
 totals:=jsonb_build_object(r.owner_id::text,0);
 for person in select member from massa_juntos.members where group_id=p_room loop
   totals:=totals||jsonb_build_object(person::text,0);
 end loop;
 for item in select value from jsonb_array_elements(r.items) loop
   amount:=(item->>'amount')::bigint;
   select array_agg(c.user_id order by (c.user_id=r.owner_id) desc,c.user_id) into people
     from massa_juntos.claims c where c.room_id=p_room and c.item_index=i
     and (c.user_id=r.owner_id or exists(select 1 from massa_juntos.members m where m.group_id=p_room and m.member=c.user_id));
   n:=coalesce(array_length(people,1),0);
   if n>0 then
     for j in 1..n loop
       share:=amount/n + case when j<=amount%n then 1 else 0 end;
       totals:=jsonb_set(totals,array[people[j]::text],to_jsonb((totals->>people[j]::text)::bigint+share));
     end loop;
   end if;
   i:=i+1;
 end loop;
 for person in select key::uuid from jsonb_each(totals) loop
   result:=result||jsonb_build_array(jsonb_build_object('id',person,'amount',(totals->>person::text)::bigint));
 end loop;
 return result;
end $$;
revoke all on function massa_juntos.room_parts(uuid) from public,anon,authenticated;

create function public.massa_juntos_collab(p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); k uuid:=(p_data->>'id')::uuid; r massa_juntos.rooms; g massa_juntos.groups;
 item jsonb; n integer; total bigint:=0; part jsonb; parts jsonb; bills jsonb; token uuid;
begin
 if u is null or u is distinct from (p_data->>'actor')::uuid or payment_point_private.wallet_access_allowed(u) is not true then
   raise exception 'Carteira indisponível' using errcode='42501';
 end if;
 if p_action='list' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'closed',a.closed,'bill',a.bill_id) order by a.created_at desc)
    from massa_juntos.rooms a where a.owner_id=u or exists(select 1 from massa_juntos.members m where m.group_id=a.id and m.member=u)),'[]');
 end if;
 if p_action='inspect' then
   select a.* into r from massa_juntos.rooms a join massa_juntos.groups b on b.id=a.id
     where b.token=(p_data->>'token')::uuid and b.expires>now() and not a.closed and a.bill_id is null;
   if r.id is null then raise exception 'Convite indisponível'; end if;
   if exists(select 1 from public.contacts where is_blocked and (user_id,contact_user_id) in ((u,r.owner_id),(r.owner_id,u)))
     then raise exception 'Convite indisponível'; end if;
   return jsonb_build_object('id',r.id,'title',r.title,'owner',(select username from public.profiles where id=r.owner_id));
 end if;
 if p_action='create' then
   if jsonb_typeof(p_data->'items') is distinct from 'array' or jsonb_array_length(p_data->'items') not between 1 and 50 then raise exception 'Produtos inválidos';end if;
   for item in select value from jsonb_array_elements(p_data->'items') loop
     if item->>'label' is null or length(btrim(item->>'label')) not between 1 and 120 or
       coalesce(item->>'amount','') !~ '^[0-9]+$' or (item->>'amount')::bigint not between 1 and 100000000
       then raise exception 'Produto inválido';end if;
     total:=total+(item->>'amount')::bigint;
   end loop;
   if total>100000000 then raise exception 'Limite de teste excedido';end if;
   perform public.massa_juntos_test('group',jsonb_build_object('actor',u,'id',k,'title',p_data->>'title'));
   insert into massa_juntos.rooms(id,owner_id,title,items) values(k,u,btrim(p_data->>'title'),p_data->'items');
 end if;
 -- Lock before any membership change or consumption edit, including simultaneous clients.
 if p_action='join' then
   select a.id into k from massa_juntos.rooms a join massa_juntos.groups b on b.id=a.id
    where b.token=(p_data->>'token')::uuid and b.expires>now();
 end if;
 select * into r from massa_juntos.rooms where id=k for update;
 if r.id is null then raise exception 'Despesa indisponível';end if;
 if p_action='join' then
   if r.closed or r.bill_id is not null then raise exception 'Despesa fechada';end if;
   if u<>r.owner_id and not exists(select 1 from massa_juntos.members where group_id=k and member=u) then
     perform public.massa_juntos_test('join',jsonb_build_object('actor',u,'token',p_data->>'token'));
     update massa_juntos.rooms set revision=revision+1 where id=k returning * into r;
   end if;
 end if;
 if u<>r.owner_id and not exists(select 1 from massa_juntos.members where group_id=k and member=u) then
   raise exception 'Sem acesso' using errcode='42501';
 end if;
 if exists(select 1 from public.contacts where is_blocked and (user_id,contact_user_id) in ((u,r.owner_id),(r.owner_id,u))) then
   raise exception 'Sem acesso' using errcode='42501';
 end if;
 if p_action in ('claim','confirm','finish','close','leave') then
   if r.closed or r.bill_id is not null then raise exception 'Despesa fechada';end if;
   if (p_data->>'revision')::integer is distinct from r.revision then raise exception 'A divisão mudou. Actualiza e confirma novamente.' using errcode='40001';end if;
   if p_action='claim' then
     n:=(p_data->>'item')::integer;
     if n is null or n<0 or n>=jsonb_array_length(r.items) or jsonb_typeof(p_data->'selected') is distinct from 'boolean' then raise exception 'Produto inválido';end if;
     if (p_data->>'selected')::boolean then
       insert into massa_juntos.claims values(k,n,u) on conflict do nothing;
     else delete from massa_juntos.claims where room_id=k and item_index=n and user_id=u;
     end if;
     update massa_juntos.rooms set revision=revision+1 where id=k returning * into r;
   elsif p_action='leave' then
     if u=r.owner_id then raise exception 'O organizador deve fechar a despesa';end if;
     delete from massa_juntos.claims where room_id=k and user_id=u;
     delete from massa_juntos.members where group_id=k and member=u;
     delete from massa_juntos.confirmations where room_id=k and user_id=u;
     update massa_juntos.rooms set revision=revision+1 where id=k;
     return '{"left":true}'::jsonb;
   elsif p_action='close' then
     if u<>r.owner_id then raise exception 'Só o organizador pode fechar';end if;
     update massa_juntos.rooms set closed=true where id=k returning * into r;
     update massa_juntos.groups set token=null,expires=now() where id=k;
   elsif p_action='confirm' then
     parts:=massa_juntos.room_parts(k);
     if u<>r.owner_id and not exists(select 1 from jsonb_array_elements(parts) p where p->>'id'=u::text and (p->>'amount')::bigint>0)
       then raise exception 'Selecciona os teus consumos ou sai da despesa';end if;
     insert into massa_juntos.confirmations values(k,u,r.revision) on conflict(room_id,user_id) do update set revision=excluded.revision;
   elsif p_action='finish' then
     if u<>r.owner_id then raise exception 'Só o organizador pode criar pedidos';end if;
     parts:=massa_juntos.room_parts(k);
     if jsonb_array_length(parts)<2 then raise exception 'São precisos dois participantes';end if;
     for part in select value from jsonb_array_elements(parts) loop
       if not exists(select 1 from massa_juntos.confirmations c where c.room_id=k and c.user_id=(part->>'id')::uuid and c.revision=r.revision)
         then raise exception 'Faltam confirmações da versão actual';end if;
     end loop;
     select sum((p->>'amount')::bigint) into total from jsonb_array_elements(r.items) p;
     if (select sum((p->>'amount')::bigint) from jsonb_array_elements(parts) p)<>total then raise exception 'Há produtos sem consumidor';end if;
     bills:=public.massa_juntos_test('bill',jsonb_build_object('actor',u,'id',k,'title',r.title,'category','À mesa',
       'phase','after','total',total,'parts',parts));
     update massa_juntos.rooms set bill_id=k,closed=true,final_parts=parts where id=k returning * into r;
     update massa_juntos.groups set token=null,expires=now() where id=k;
   end if;
 elsif p_action not in ('get','join','create') then raise exception 'Acção inválida';end if;
 parts:=coalesce(r.final_parts,massa_juntos.room_parts(k));
 select * into g from massa_juntos.groups where id=k;
 return jsonb_build_object('id',k,'title',r.title,'revision',r.revision,'own',r.owner_id=u,'closed',r.closed,'bill',r.bill_id,
   'token',case when r.owner_id=u and g.expires>now() and not r.closed then g.token end,
   'items',(select jsonb_agg(value||jsonb_build_object('index',ordinality-1,'mine',exists(select 1 from massa_juntos.claims c where c.room_id=k and c.item_index=ordinality-1 and c.user_id=u),
     'count',(select count(*) from massa_juntos.claims c where c.room_id=k and c.item_index=ordinality-1 and (c.user_id=r.owner_id or exists(select 1 from massa_juntos.members m where m.group_id=k and m.member=c.user_id)))))
     from jsonb_array_elements(r.items) with ordinality),
   'participants',(select jsonb_agg(p||jsonb_build_object('name',(select username from public.profiles where id=(p->>'id')::uuid),
     'confirmed',exists(select 1 from massa_juntos.confirmations c where c.room_id=k and c.user_id=(p->>'id')::uuid and c.revision=r.revision)))
     from jsonb_array_elements(parts) p));
end $$;
revoke all on function public.massa_juntos_collab(text,jsonb) from public,anon;
grant execute on function public.massa_juntos_collab(text,jsonb) to authenticated;
NOTIFY pgrst,'reload schema';

-- Group membership may also change through the existing group editor.
create function massa_juntos.membership_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update massa_juntos.rooms set revision=revision+1 where id=coalesce(new.group_id,old.group_id) and not closed;
 return coalesce(new,old);
end $$;
revoke all on function massa_juntos.membership_changed() from public,anon,authenticated;
create trigger juntos_room_membership after insert or delete on massa_juntos.members for each row execute function massa_juntos.membership_changed();

