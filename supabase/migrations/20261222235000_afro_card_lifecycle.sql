create table public.afro_card (
 token uuid primary key default gen_random_uuid(),
 holder uuid not null references auth.users(id) on delete cascade,
 variant text not null check (variant in ('personal','business','institution')),
 state text not null default 'active' check (state in ('active','paused','revoked')),
 issued timestamptz not null default now(),
 changed timestamptz not null default now()
);
create unique index afro_live on public.afro_card(holder,variant) where state <> 'revoked';
alter table public.afro_card enable row level security;
revoke all on public.afro_card from public,anon,authenticated;

create function public.afro_card_action(op text, ref_id uuid default null, style_id text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
 if me is null then raise exception 'Login required'; end if;
 if op='resolve' then
   return (select to_jsonb(holder) from public.afro_card where token=ref_id and state='active');
 elsif op='issue' then
   insert into public.afro_card(holder,variant) values(me,style_id);
 elsif op in ('pause','resume','revoke') then
   update public.afro_card set changed=now(), state=case op when 'pause' then 'paused' when 'resume' then 'active' else 'revoked' end
   where holder=me and token=ref_id and ((op='pause' and state='active') or (op='resume' and state='paused') or (op='revoke' and state<>'revoked'));
   if not found then raise exception 'Unavailable'; end if;
 elsif op is distinct from 'list' then raise exception 'Unknown operation';
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('token',token,'variant',variant,'state',state) order by issued),'[]'::jsonb)
 from public.afro_card where holder=me and state<>'revoked');
end $$;
revoke all on function public.afro_card_action(text,uuid,text) from public,anon;
grant execute on function public.afro_card_action(text,uuid,text) to authenticated;
