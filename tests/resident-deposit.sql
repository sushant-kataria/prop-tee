-- Run on a disposable Postgres database with no tenants table.
create table public.tenants(id integer primary key, status text, application_status text, approved_at timestamptz, room text);
insert into tenants values (1,'Active',null,null,'101'),(2,'Left','approved',now(),'102'),(3,'Notice Period','pending',null,null);
\ir ../supabase/migrations/20261216000000_refundable_security_deposit.sql
do $$
begin
  assert (select count(*) from tenants where deposit_amount=0)=3;
  update tenants set application_status='approved', room='111' where id=1;
  assert (select deposit_amount from tenants where id=1)=0;
  begin
    insert into tenants(id,status,application_status) values(4,'Active','approved');
    raise exception 'Admission bypass';
  exception when raise_exception then
    if sqlerrm not like 'Confirm the refundable%' then raise; end if;
  end;
  insert into tenants(id,status,application_status,deposit_method) values(4,'Active','approved','Cash');
  insert into tenants(id,status,application_status) values(5,'Notice Period','pending');
  assert (select deposit_amount from tenants where id=5)=0;
  update tenants set application_status='approved',status='Active',approved_at=now(),deposit_method='UPI' where id=3;
  update tenants set room='110',status='Notice Period' where id=4;
  assert (select sum(deposit_amount) from tenants)=4000;
  begin
    update tenants set deposit_refund_method='Cash' where id=4;
    raise exception 'Early return';
  exception when raise_exception then
    if sqlerrm not like 'Only an outstanding%' then raise; end if;
  end;
  update tenants set status='Left' where id=4;
  assert (select deposit_refunded_at is null from tenants where id=4);
  update tenants set deposit_refund_method='Bank transfer' where id=4;
  assert (select deposit_refunded_at >= deposit_received_at from tenants where id=4);
  begin
    update tenants set deposit_refund_method='UPI' where id=4;
    raise exception 'Duplicate return';
  exception when raise_exception then
    if sqlerrm not like 'Only an outstanding%' then raise; end if;
  end;
  begin
    delete from tenants where id=3;
    raise exception 'Deleted deposit';
  exception when raise_exception then
    if sqlerrm not like 'Keep the deposit%' then raise; end if;
  end;
end $$;
