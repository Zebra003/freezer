-- Run once in the Supabase SQL Editor. No passwords or keys belong here.
begin;
create table public.freezer_members (
 email text primary key check (email = lower(email))
);
create table public.batches (
 id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
 name text not null check (length(trim(name)) between 1 and 200),
 quantity integer not null check (quantity between 0 and 1000000),
 unit text not null default 'bags',
 portion text not null default '',
 location text not null default '',
 frozen_on date,
 created_at timestamptz not null default now(),
 notes text not null default '',
 updated_at timestamptz not null default now()
);
create table public.stock_changes (
 id uuid primary key,
 batch_id text not null references public.batches(id),
 delta integer not null,
 actor uuid not null,
 created_at timestamptz not null default now(),
 undone boolean not null default false
);
alter table public.freezer_members enable row level security;
alter table public.batches enable row level security;
alter table public.stock_changes enable row level security;
revoke all on public.freezer_members, public.batches, public.stock_changes from anon, authenticated;
grant select on public.batches, public.stock_changes to authenticated;

create function public.freezer_access() returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists (
 select 1 from public.freezer_members where email = lower(auth.jwt()->>'email'));
$$;
revoke all on function public.freezer_access() from public, anon;
grant execute on function public.freezer_access() to authenticated;
create policy household_read on public.batches for select to authenticated using (public.freezer_access());
create policy household_history on public.stock_changes for select to authenticated using (public.freezer_access());

create function public.save_batch(p_id text, p_name text, p_quantity integer, p_unit text,
 p_portion text, p_location text, p_frozen_on date, p_notes text, p_create boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if not public.freezer_access() then raise exception 'Household access required'; end if;
 if p_create then
  insert into public.batches(id,name,quantity,unit,portion,location,frozen_on,notes)
  values(p_id,trim(p_name),p_quantity,p_unit,p_portion,p_location,p_frozen_on,p_notes);
 else
  -- Quantity is changed only through adjust_stock, never by overwriting a stale count.
  update public.batches set name=trim(p_name),unit=p_unit,portion=p_portion,
   location=p_location,frozen_on=p_frozen_on,notes=p_notes,updated_at=now() where id=p_id;
  if not found then raise exception 'Batch not found'; end if;
 end if;
end; $$;

create function public.adjust_stock(p_id text, p_delta integer, p_request uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare current_quantity integer; prior public.stock_changes;
begin
 if not public.freezer_access() then raise exception 'Household access required'; end if;
 if p_delta = 0 or p_delta not between -1000000 and 1000000 then raise exception 'Invalid quantity'; end if;
 select quantity into current_quantity from public.batches where id=p_id for update;
 if not found then raise exception 'Batch not found'; end if;
 select * into prior from public.stock_changes where id=p_request;
 if found then
  if prior.batch_id <> p_id or prior.delta <> p_delta or prior.actor <> auth.uid() then
   raise exception 'Request ID already used';
  end if;
  return p_request;
 end if;
 if current_quantity + p_delta not between 0 and 1000000 then raise exception 'Not enough stock, or quantity too large'; end if;
 update public.batches set quantity=quantity+p_delta,updated_at=now() where id=p_id;
 insert into public.stock_changes(id,batch_id,delta,actor) values(p_request,p_id,p_delta,auth.uid());
 return p_request;
end; $$;

create function public.undo_stock(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare change public.stock_changes; current_quantity integer;
begin
 if not public.freezer_access() then raise exception 'Household access required'; end if;
 select * into change from public.stock_changes where id=p_request;
 if not found then raise exception 'Change not found'; end if;
 -- Same lock order as adjust_stock: batch first, then change.
 select quantity into current_quantity from public.batches where id=change.batch_id for update;
 select * into change from public.stock_changes where id=p_request for update;
 if change.actor <> auth.uid() then raise exception 'You can only undo your own changes'; end if;
 if change.undone then return; end if;
 if current_quantity-change.delta not between 0 and 1000000 then raise exception 'Cannot undo: stock has since been used'; end if;
 update public.batches set quantity=quantity-change.delta,updated_at=now() where id=change.batch_id;
 update public.stock_changes set undone=true where id=p_request;
end; $$;
revoke all on function public.save_batch(text,text,integer,text,text,text,date,text,boolean) from public, anon;
revoke all on function public.adjust_stock(text,integer,uuid) from public, anon;
revoke all on function public.undo_stock(uuid) from public, anon;
grant execute on function public.save_batch(text,text,integer,text,text,text,date,text,boolean) to authenticated;
grant execute on function public.adjust_stock(text,integer,uuid) to authenticated;
grant execute on function public.undo_stock(uuid) to authenticated;
commit;

-- NEXT: run this separately with your actual sign-in email (lowercase):
-- insert into public.freezer_members(email) values ('your-email@example.com');
-- Add your partner with another INSERT. All listed members share this inventory.

-- Location hierarchy for new installations
-- Run in Supabase SQL Editor. Safe to rerun; preserves existing locations and QR codes.
begin;
alter table public.batches add column if not exists freezer_name text not null default '';
alter table public.batches add column if not exists compartment text not null default '';
alter table public.batches add column if not exists container text not null default '';

create or replace function public.save_batch_v2(
 p_id text, p_name text, p_quantity integer, p_unit text,
 p_freezer_name text, p_compartment text, p_container text,
 p_portion text, p_frozen_on date, p_notes text, p_create boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare full_location text;
begin
 if not public.freezer_access() then raise exception 'Household access required'; end if;
 if p_freezer_name is null or length(trim(p_freezer_name)) not between 1 and 100 then
  raise exception 'Choose a freezer';
 end if;
 if length(p_compartment)>100 or length(p_container)>100 then raise exception 'Location name too long'; end if;
 if coalesce(trim(p_container),'')<>'' and coalesce(trim(p_compartment),'')='' then
  raise exception 'Choose a drawer or shelf before a bag or box';
 end if;
 full_location=concat_ws(' → ',trim(p_freezer_name),nullif(trim(p_compartment),''),nullif(trim(p_container),''));
 if p_create then
  insert into public.batches(id,name,quantity,unit,freezer_name,compartment,container,location,portion,frozen_on,notes)
  values(p_id,trim(p_name),p_quantity,p_unit,trim(p_freezer_name),coalesce(trim(p_compartment),''),
   coalesce(trim(p_container),''),full_location,p_portion,p_frozen_on,p_notes);
 else
  update public.batches set name=trim(p_name),unit=p_unit,freezer_name=trim(p_freezer_name),
   compartment=coalesce(trim(p_compartment),''),container=coalesce(trim(p_container),''),
   location=full_location,portion=p_portion,frozen_on=p_frozen_on,notes=p_notes,updated_at=now() where id=p_id;
  if not found then raise exception 'Batch not found'; end if;
 end if;
end; $$;
revoke all on function public.save_batch_v2(text,text,integer,text,text,text,text,text,date,text,boolean) from public, anon;
grant execute on function public.save_batch_v2(text,text,integer,text,text,text,text,text,date,text,boolean) to authenticated;
commit;
alter table public.batches
 add column if not exists easy_meal boolean not null default false,
 add column if not exists serving_note text not null default '';

create or replace function public.save_batch_v3(
 p_id text, p_name text, p_quantity integer, p_unit text,
 p_freezer_name text, p_compartment text, p_container text,
 p_portion text, p_frozen_on date, p_notes text, p_create boolean,
 p_easy_meal boolean, p_serving_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
 perform public.save_batch_v2(p_id,p_name,p_quantity,p_unit,p_freezer_name,
  p_compartment,p_container,p_portion,p_frozen_on,p_notes,p_create);
 update public.batches set easy_meal=p_easy_meal, serving_note=trim(coalesce(p_serving_note,''))
 where id=p_id;
end; $$;
revoke all on function public.save_batch_v3(text,text,integer,text,text,text,text,text,date,text,boolean,boolean,text) from public, anon;
grant execute on function public.save_batch_v3(text,text,integer,text,text,text,text,text,date,text,boolean,boolean,text) to authenticated;
