alter table public.room_history
  add column custom_rent_reason text,
  add column next_cycle_start date;

-- A room change in the same month must carry the agreed charge forward.
create function public.keep_custom_month_rent() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
declare previous public.room_history%rowtype;
begin
  if new.event_type in ('Stay','Transferred','Moved Out') then
    if tg_op='INSERT' then
      select * into previous from public.room_history where tenant_id=new.tenant_id
        and billing_month=new.billing_month and custom_rent_reason is not null
        and monthly_rent>0 limit 1;
      if found then
        new.monthly_rent:=previous.monthly_rent;
        new.custom_rent_reason:=previous.custom_rent_reason;
        new.next_cycle_start:=previous.next_cycle_start;
      end if;
    elsif old.custom_rent_reason is not null and new.monthly_rent=0 then
      new.custom_rent_reason:=null;
      new.next_cycle_start:=null;
    end if;
  end if;
  return new;
end $$;
create trigger keep_custom_month_rent before insert or update of monthly_rent
  on public.room_history for each row execute function public.keep_custom_month_rent();

create function public.set_custom_month_rent(p_tenant bigint,p_month text,p_expected numeric,
  p_amount numeric,p_reason text,p_start date)
returns boolean language plpgsql security invoker set search_path=pg_catalog as $$
declare charge numeric;
begin
  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    or p_expected is null or p_expected<=0 or p_amount is null or p_amount<>trunc(p_amount)
    or p_amount not between 1 and 999999 or coalesce(length(trim(p_reason)),0) not between 1 and 240
    or (p_start is not null and to_char(p_start,'YYYY-MM')<>p_month)
    then return false; end if;
  perform 1 from public.tenants where id=p_tenant for update;
  if not found then return false; end if;
  perform 1 from public.room_history where tenant_id=p_tenant and billing_month=p_month for update;
  select max(monthly_rent) into charge from public.room_history
    where tenant_id=p_tenant and billing_month=p_month and event_type in ('Stay','Transferred','Moved Out');
  if charge is distinct from p_expected or exists (
    select 1 from public.payment_claims where tenant_id=p_tenant and billing_month=p_month and status='pending'
  ) then return false; end if;
  update public.room_history set monthly_rent=p_amount, custom_rent_reason=trim(p_reason), next_cycle_start=p_start,
    notes=concat_ws(E'\n',nullif(notes,''),format('Owner changed rent from ₹%s to ₹%s on %s. %s',monthly_rent,p_amount,now(),trim(p_reason)))
    where tenant_id=p_tenant and billing_month=p_month and event_type in ('Stay','Transferred','Moved Out')
      and monthly_rent>0;
  return found;
end $$;
revoke all on function public.set_custom_month_rent(bigint,text,numeric,numeric,text,date) from public,anon,authenticated;
grant execute on function public.set_custom_month_rent(bigint,text,numeric,numeric,text,date) to service_role;
