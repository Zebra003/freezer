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
