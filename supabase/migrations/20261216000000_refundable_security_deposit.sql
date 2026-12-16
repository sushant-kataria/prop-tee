-- Existing residents have no recorded deposit. Never infer a receipt from rent.
begin;
alter table public.tenants
  add column deposit_amount integer not null default 0,
  add column deposit_received_at timestamptz,
  add column deposit_method text,
  add column deposit_refunded_at timestamptz,
  add column deposit_refund_method text,
  add constraint deposit_valid check (
    (deposit_amount = 0 and deposit_received_at is null and deposit_method is null
      and deposit_refunded_at is null and deposit_refund_method is null)
    or (deposit_amount = 2000 and deposit_received_at is not null
      and deposit_method is not null and deposit_method in ('Cash','UPI','Bank transfer')
      and ((deposit_refunded_at is null and deposit_refund_method is null)
        or (deposit_refunded_at is not null and deposit_refunded_at >= deposit_received_at
          and deposit_refund_method is not null and deposit_refund_method in ('Cash','UPI','Bank transfer'))))
  );

create function public.enforce_resident_deposit() returns trigger
language plpgsql set search_path = pg_catalog as $$
declare joining boolean;
begin
  if tg_op = 'DELETE' then
    if old.deposit_amount > 0 then
      raise exception 'Keep the deposit history. Use move out instead of deleting this resident.';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    joining := new.status in ('Active','Notice Period') and coalesce(new.application_status,'approved') = 'approved';
  else
    joining := old.application_status in ('pending','rejected') and new.application_status = 'approved'
      and old.deposit_amount = 0 and old.approved_at is null;
  end if;
  if current_user in ('anon','authenticated') then
    if tg_op = 'INSERT' then
      if joining or new.deposit_amount <> 0 then raise exception 'Owner confirmation required.'; end if;
    elsif joining or (new.deposit_amount,new.deposit_method,new.deposit_received_at,new.deposit_refund_method,new.deposit_refunded_at)
      is distinct from (old.deposit_amount,old.deposit_method,old.deposit_received_at,old.deposit_refund_method,old.deposit_refunded_at) then
      raise exception 'Owner confirmation required.';
    end if;
  end if;
  if joining then
    if new.deposit_method is null then
      raise exception 'Confirm the refundable ₹2,000 security deposit before admission.';
    end if;
    new.deposit_amount := 2000;
    new.deposit_received_at := clock_timestamp();
    new.deposit_refunded_at := null;
    new.deposit_refund_method := null;
  elsif tg_op = 'INSERT' then
    if new.deposit_amount <> 0 then raise exception 'Collect the deposit on admission.'; end if;
  else
    if (new.deposit_amount,new.deposit_received_at,new.deposit_method)
       is distinct from (old.deposit_amount,old.deposit_received_at,old.deposit_method) then
      raise exception 'The original deposit cannot be changed.';
    end if;
    if (new.deposit_refunded_at,new.deposit_refund_method)
       is distinct from (old.deposit_refunded_at,old.deposit_refund_method) then
      if old.status is distinct from 'Left' or new.status is distinct from 'Left'
        or old.deposit_amount <> 2000 or old.deposit_refunded_at is not null
        or new.deposit_refund_method is null then
        raise exception 'Only an outstanding deposit after move-out can be refunded.';
      end if;
      new.deposit_refunded_at := clock_timestamp();
    end if;
  end if;
  return new;
end $$;
create trigger enforce_resident_deposit before insert or update or delete on public.tenants
for each row execute function public.enforce_resident_deposit();
commit;
