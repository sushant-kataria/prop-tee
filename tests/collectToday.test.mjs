// The rent rule end to end: the dues ledger (lib/balances) feeding the due date and the Collect list.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
after(() => vite.close());
const { collectList } = await vite.ssrLoadModule('/lib/collectToday.ts');
const { computeTenantBalanceSummary } = await vite.ssrLoadModule('/lib/balances.ts');
const { rentSchedule } = await vite.ssrLoadModule('/lib/rentSchedule.ts');

const today = '2026-12-22';
const tenant = { id: 9, name: 'Test', status: 'Active', joinDate: '2026-10-05', rentAmount: 6000 };
const stay = (billing_month, monthly_rent = 6000, more = {}) =>
  ({ tenant_id: 9, billing_month, event_type: 'Stay', room_number: '101', monthly_rent, ...more });
const paid = (date, amount, billing_month = date.slice(0, 7)) =>
  ({ tenantId: '9', type: 'Rent', date, amount, billing_month });
const months = [stay('2026-10'), stay('2026-11'), stay('2026-12')];
const settled = [paid('2026-10-05', 6000), paid('2026-11-08', 6000)];
const list = (payments, history = months, t = tenant) => collectList([t], payments, history, today);
const cycle = (payments, history = months) =>
  rentSchedule(tenant, payments, today, computeTenantBalanceSummary(tenant, '2026-12', payments, history).allMonthItems);

test('a part payment lowers the amount to collect and stays overdue', () => {
  const before = list(settled).today[0];
  const after = list([...settled, paid('2026-12-19', 500)]).today[0];
  assert.equal(before.cycle.due, '2026-12-08');
  assert.equal(after.cycle.due, '2026-12-08');
  assert.deepEqual([before.amount, after.amount], [6000, 5500]);
});

test('a tenant who moved rooms owes the larger rent once, not both rows', () => {
  const moved = [stay('2026-10'), stay('2026-11'),
    stay('2026-12', 5000, { event_type: 'Transferred' }), stay('2026-12', 7000, { room_number: '104' })];
  const row = list(settled, moved).today[0];
  assert.equal(row.amount, 7000);
  assert.equal(row.cycle.due, '2026-12-08');
  assert.equal(list([...settled, paid('2026-12-10', 7000)], moved).today.length, 0);
});

test('a waived month is not asked for and does not make anyone overdue', () => {
  const waived = [stay('2026-10'), stay('2026-11'), stay('2026-12', 0, { waived_rent: 6000 })];
  assert.deepEqual(list(settled, waived), { today: [], coming: [] });
  assert.equal(cycle(settled, waived).overdueAmount, 0);
  // An older unpaid month is still owed when a later one is waived.
  assert.equal(list([settled[0]], waived).today[0].amount, 6000);
});

test('a tenant who owes nothing is never listed or overdue', () => {
  const all = [...settled, paid('2026-12-01', 6000)];
  assert.deepEqual(list(all), { today: [], coming: [] });
  assert.notEqual(cycle(all).group, 'Overdue');
  const free = { ...tenant, rentAmount: 0 };
  assert.deepEqual(list([], [stay('2026-12', 0)], free), { today: [], coming: [] });
});

test('a promise for a later day waits, and is asked for once it arrives', () => {
  const promise = followup_date => list(settled, months, { ...tenant, followup_date });
  assert.equal(promise('2026-12-25').coming.length, 1);
  assert.equal(promise('2026-12-25').today.length, 0);
  assert.equal(promise(today).today[0].promised, true);
});
