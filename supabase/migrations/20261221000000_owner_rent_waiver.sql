alter table public.room_history add column waived_rent numeric, add column waiver_reason text;

-- Tag the owner's earlier manual correction only if its original audit note matches.
update public.room_history set waived_rent=4500, waiver_reason='No December rent due after move-out on 5 Dec.'
where tenant_id=72 and id=184 and billing_month='2026-12' and monthly_rent=0
  and notes like '%Owner waived ₹4,500 on 21 Dec 2026. No December rent due after move-out on 5 Dec.';

create function public.waive_unpaid_month(p_tenant bigint, p_month text, p_expected numeric, p_reason text)
returns boolean language plpgsql security invoker set search_path = pg_catalog as $$
declare charge numeric; credit numeric;
begin
  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
    or p_expected is null or p_expected <= 0 or coalesce(length(trim(p_reason)),0) not between 1 and 240
    then return false; end if;
  perform 1 from public.tenants where id=p_tenant for update;
  if not found then return false; end if;
  perform 1 from public.room_history where tenant_id=p_tenant and billing_month=p_month for update;
  select max(monthly_rent) into charge from public.room_history
    where tenant_id=p_tenant and billing_month=p_month and event_type in ('Stay','Transferred','Moved Out');
  if charge is distinct from p_expected or exists (
    select 1 from public.payment_claims where tenant_id=p_tenant and billing_month=p_month and status='pending'
  ) then return false; end if;
  -- Check payments and the surplus allocated to earlier months by lib/balances.ts.
  with rents as (
    select billing_month m, max(monthly_rent) rent from public.room_history
    where tenant_id=p_tenant and event_type in ('Stay','Transferred','Moved Out') group by 1
  ), paid as (
    select coalesce(nullif(billing_month,''),left(date,7)) m,sum(amount) amount from public.payments
    where "tenantId"=p_tenant and coalesce(nullif(type,''),'Rent')='Rent' group by 1
  )
  select coalesce(sum(case when m=p_month then amount when m<p_month then amount-rent
    else greatest(amount-rent,0) end),0) into credit
    from (select m,rent,coalesce(amount,0) amount from rents left join paid using(m) where rent>0) b;
  if credit>0 or exists (select 1 from public.payments where "tenantId"=p_tenant
    and coalesce(nullif(type,''),'Rent')='Rent' and coalesce(nullif(billing_month,''),left(date,7))=p_month)
    then return false; end if;
  update public.room_history set waived_rent=monthly_rent, waiver_reason=trim(p_reason),
    notes=concat_ws(E'\n',nullif(notes,''),format('Owner waived ₹%s on %s. %s',charge,now(),trim(p_reason))),
    monthly_rent=0
  where tenant_id=p_tenant and billing_month=p_month and event_type in ('Stay','Transferred','Moved Out') and monthly_rent>0;
  return found;
end $$;
revoke all on function public.waive_unpaid_month(bigint,text,numeric,text) from public, anon, authenticated;
grant execute on function public.waive_unpaid_month(bigint,text,numeric,text) to service_role;
