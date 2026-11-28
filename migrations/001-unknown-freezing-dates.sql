-- Safe to rerun. Keeps existing batches, quantities and printed QR links.
begin;
alter table public.batches alter column frozen_on drop not null;
-- Older entries have no reliable inventory-entry timestamp: leave those NULL.
alter table public.batches add column if not exists created_at timestamptz;
alter table public.batches alter column created_at set default now();
commit;
