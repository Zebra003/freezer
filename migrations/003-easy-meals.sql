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
