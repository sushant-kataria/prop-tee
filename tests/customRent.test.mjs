import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTenantBalanceSummary } from '../lib/balances.ts';
import { rentSchedule } from '../lib/rentSchedule.ts';

const tenant = { id: 2, joinDate: '2026-12-26', rentAmount: 6500, status: 'Active' };
const history = [{ tenant_id: 2, event_type: 'Stay', billing_month: '2026-12',
  monthly_rent: 650, next_cycle_start: '2026-12-29' }];
const payment = { tenantId: 2, type: 'Rent', date: '2026-12-28', billing_month: '2026-12', amount: 650 };
const advance = { ...payment, amount: 6800, billing_month: '2027-01' };
test('short stay charge creates no receipt and does not change the regular amount', () => {
  const ledger = payments => computeTenantBalanceSummary(tenant,'2026-12',payments,history);
  assert.equal(ledger([advance]).totalPending,650);
  assert.equal(ledger([{...payment,amount:400}]).totalPending,250);
  assert.equal(ledger([payment]).totalPending,0);
  assert.equal(rentSchedule(tenant,[payment],'2026-12-28',ledger([payment]).allMonthItems).due,'2026-12-29');
  assert.equal(computeTenantBalanceSummary(tenant,'2027-01',[payment],history).currentMonthExpected,6500);
});
test('early regular payment uses the agreed start across the year boundary', () => {
  const payments = [payment,advance];
  for (const today of ['2026-12-28','2027-01-15','2027-02-01']) {
    const ledger = computeTenantBalanceSummary(tenant,today.slice(0,7),payments,
      [...history,{tenant_id:2,event_type:'Stay',billing_month:'2027-01',monthly_rent:6500}]);
    assert.equal(ledger.previousPendingTotal,0);
    assert.equal(rentSchedule(tenant,payments,today,ledger.allMonthItems).due,'2027-01-29');
  }
});
