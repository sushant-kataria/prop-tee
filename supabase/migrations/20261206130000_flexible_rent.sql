-- Flexible rent: rates are set once in settings, and each tenant is marked as a bed or the
-- whole room, with or without the geyser. Rent is worked out from those.
-- This migration does not change anyone's current rent: where today's rent doesn't match the
-- rates, it is kept as that tenant's custom rent (rent_override).

alter table public.settings
  add column if not exists rate_single numeric not null default 6500,
  add column if not exists rate_double_bed numeric not null default 4500,
  add column if not exists rate_double_whole numeric not null default 8000,
  add column if not exists rate_triple_bed numeric not null default 3500,
  add column if not exists geyser_charge numeric not null default 300;

alter table public.tenants
  add column if not exists occupancy text not null default 'bed',
  add column if not exists uses_geyser boolean not null default false,
  add column if not exists rent_override numeric;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tenants_occupancy_check') then
    alter table public.tenants
      add constraint tenants_occupancy_check check (occupancy in ('bed', 'whole_room'));
  end if;
end $$;

-- Backfill flags for tenants who have a room, guessing from today's rent.
with rates as (
  select
    coalesce((select rate_single from public.settings order by id limit 1), 6500) as single,
    coalesce((select rate_double_bed from public.settings order by id limit 1), 4500) as double_bed,
    coalesce((select rate_double_whole from public.settings order by id limit 1), 8000) as double_whole,
    coalesce((select rate_triple_bed from public.settings order by id limit 1), 3500) as triple_bed,
    coalesce((select geyser_charge from public.settings order by id limit 1), 300) as geyser
),
guess as (
  select
    t.id,
    t."rentAmount" as rent,
    case when r.type = 'Double' and coalesce(t."rentAmount", 0) >= 7500 then 'whole_room' else 'bed' end as occ,
    r.type
  from public.tenants t
  join public.rooms r on r.number = t."roomNumber"
),
base as (
  select g.*,
    case
      when g.type = 'Single' then rates.single
      when g.type = 'Double' and g.occ = 'whole_room' then rates.double_whole
      when g.type = 'Double' then rates.double_bed
      when g.type = 'Triple' then rates.triple_bed
      else null
    end as base_rent,
    rates.geyser
  from guess g cross join rates
)
update public.tenants t
set
  occupancy = b.occ,
  uses_geyser = (b.base_rent is not null and b.rent = b.base_rent + b.geyser),
  rent_override = case
    when b.base_rent is null then b.rent
    when b.rent = b.base_rent or b.rent = b.base_rent + b.geyser then null
    else b.rent
  end
from base b
where t.id = b.id;
