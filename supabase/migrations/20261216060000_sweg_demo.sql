-- Demonstration ledger only. No wallet, taxes or gateway side effects.
create table public.sweg_demo (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.business_profiles(id) on delete cascade,
 owner_id uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 channel text not null check(channel in ('YAMILOOK','KOSOLOLA')),
 qty integer not null check(qty between 1 and 999),
 cents integer not null check(cents between 1 and 100000000),
 ft text not null default 'Pending' check(ft in ('Pending','Issued','Rejected')),
 nc text check(nc is null or nc in ('Pending','Issued','Rejected') and ft='Issued'),
 credit_at timestamptz
);
create index sweg_demo_history on public.sweg_demo(business_id,owner_id,created_at desc);
alter table public.sweg_demo enable row level security;
revoke all on public.sweg_demo from public,anon,authenticated;
grant select,insert(business_id,channel,qty,cents),update(ft,nc) on public.sweg_demo to authenticated;
create policy own_demo on public.sweg_demo for all to authenticated using (
 owner_id=(select auth.uid()) and exists(select 1 from public.business_profiles b
 where b.id=sweg_demo.business_id and b.user_id=(select auth.uid()))
);
create function public.sweg_demo_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.ft='Pending' and new.ft in ('Issued','Rejected') and new.nc is null then return new; end if;
 if old.ft='Issued' and new.ft='Issued' then
   if old.nc is null and new.nc='Pending' then new.credit_at:=now(); return new; end if;
   if old.nc='Pending' and new.nc in ('Issued','Rejected') then return new; end if;
 end if;
 raise exception 'Invalid simulation transition';
end $$;
create trigger validate_sweg_demo before update on public.sweg_demo
for each row execute function public.sweg_demo_guard();
