import test from 'node:test';
import assert from 'node:assert/strict';
import { canCarryStay, computeTenantBalanceSummary } from '../lib/balances.ts';
import { rentSchedule } from '../lib/rentSchedule.ts';

const tenant = { id: 1, status: 'Active', joinDate: '2026-12-25', rentAmount: 4800 };
const stay = { tenant_id: 1, billing_month: '2026-12', event_type: 'Stay', monthly_rent: 4800 };
const other = { ...stay, tenant_id: 2, billing_month: '2027-01' };
const rent = { tenantId: 1, date: '2026-12-25', type: 'Rent', billing_month: '2026-12', amount: 4800 };
const jan = (payments, t=tenant, extra=[]) => computeTenantBalanceSummary(t,'2027-01',payments,[stay,other,...extra],'2026-12');
test('another January booking cannot hide a continuing stay', () => {
  const result = jan([rent]);
  assert.equal(result.currentMonthBalance,4800);
  assert.equal(result.previousPendingTotal,0);
  assert.equal(result.allMonthItems[0].recordedCharge,false);
  assert.equal(rentSchedule(tenant,[rent],'2026-12-29',result.allMonthItems).due,'2027-01-25');
  assert.equal(canCarryStay(tenant,'2027-01','2027-01',true),true);
  assert.equal(canCarryStay({...tenant,status:'Notice Period'},'2027-01','2026-12',true),true);
});
test('advance, partial advance and prior balance stay separate', () => {
  const advance = {...rent, billing_month:'2027-01'};
  assert.equal(jan([rent,advance]).totalPending,0);
  assert.equal(jan([rent,{...advance,amount:1000}]).currentMonthBalance,3800);
  assert.equal(jan([{...advance,amount:5100}]).previousPendingTotal,4800);
});
test('respect historical gaps, joining, departure, shared rent and explicit charges', () => {
  assert.equal(canCarryStay(tenant,'2026-12','2027-01',true),false);
  assert.equal(canCarryStay(tenant,'2026-11','2026-12',false),false);
  for (const patch of [{status:'Left'}, {joinDate:'2027-02-01'}, {application_status:'pending'}, {rentAmount:0}])
    assert.equal(jan([rent],{...tenant,...patch}).currentMonthExpected,0);
  for (const monthly_rent of [0,650])
    assert.equal(jan([rent],tenant,[{...other,tenant_id:1,monthly_rent}]).currentMonthExpected,monthly_rent);
});
