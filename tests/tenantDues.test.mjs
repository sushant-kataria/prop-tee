import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// The app's imports leave out ".ts"; add it so plain Node can run them.
registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier, context); }
    catch (err) { if (specifier.startsWith('.')) return next(specifier + '.ts', context); throw err; }
  },
});
const { computeTenantBalanceSummary } = await import('../lib/balances.ts');
const { tenantDues } = await import('../lib/tenantDues.ts');

const today = '2026-12-22';
const tenant = { id: 9, status: 'Active', rentAmount: 4500 };
const pay = (amount, billing_month, type = 'Rent') => ({ tenantId: 9, type, date: billing_month + '-05', amount, billing_month });
const charge = (billing_month, monthly_rent = 4500, event_type = 'Stay', extra = {}) =>
  ({ tenant_id: 9, billing_month, event_type, monthly_rent, ...extra });
// Everyone else in the PG, which only the owner's screens can see.
const others = { payments: [{ ...pay(6500, '2026-12'), tenantId: 22 }], history: [{ ...charge('2026-12', 6500), tenant_id: 22 }] };

function dues(payments, roomHistory) {
  const mine = tenantDues(tenant, { payments, roomHistory, monthBilled: true }, today);
  const owner = computeTenantBalanceSummary(tenant, '2026-12', [...payments, ...others.payments], [...roomHistory, ...others.history]);
  assert.deepEqual(mine.summary, owner);
  return mine;
}

test('an unpaid earlier month is still owed after this month is paid', () => {
  const result = dues([pay(4500, '2026-12')], [charge('2026-11'), charge('2026-12')]);
  assert.equal(result.total, 4500);
  assert.deepEqual(result.unpaid.map(m => m.month), ['2026-11']);
});

test('a room move counts the month once', () => {
  assert.equal(dues([], [charge('2026-12', 4500, 'Transferred'), charge('2026-12', 4800)]).total, 4800);
});

test('waived months and deposits', () => {
  assert.equal(dues([], [charge('2026-12', 0, 'Stay', { waived_rent: 4500 })]).total, 0);
  assert.equal(dues([pay(2000, '2026-12', 'Security Deposit')], [charge('2026-12')]).total, 4500);
});

test('money paid beyond one month clears the other', () => {
  assert.equal(dues([pay(9000, '2026-11')], [charge('2026-11'), charge('2026-12')]).total, 0);
});

test('no charge this month means nothing owed only once the month has been billed', () => {
  assert.equal(dues([], []).total, 0);
  assert.equal(tenantDues(tenant, { payments: [], roomHistory: [], monthBilled: false }, today).total, 4500);
});
