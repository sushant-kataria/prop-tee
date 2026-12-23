// The rent dates shown on Home and in the tenant login.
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
const { rentDatesText } = await import('../lib/collectToday.ts');

const today = '2026-12-22';
const tenant = { id: 9, status: 'Active', joinDate: '2026-10-05', rentAmount: 6000 };
const history = ['2026-10', '2026-11', '2026-12'].map(billing_month =>
  ({ tenant_id: 9, billing_month, event_type: 'Stay', monthly_rent: 6000 }));
const paid = (date, amount = 6000) => ({ tenantId: 9, type: 'Rent', date, amount, billing_month: date.slice(0, 7) });
const owing = [paid('2026-10-05'), paid('2026-11-08')];
const text = (payments, more = {}, rows = history) => rentDatesText({ ...tenant, ...more }, payments, rows, today);

test('the usual due day shows with and without a promise, and a promise does not change it', () => {
  assert.equal(text(owing), 'Rent due 8 Dec');
  assert.equal(text(owing, { followup_date: '2026-12-25' }), 'Promised 25 Dec · Rent due 8 Dec');
});

test('a paid-up tenant shows the next due day and no old promise', () => {
  const all = [...owing, paid('2026-12-09')];
  assert.equal(text(all, { followup_date: '2026-12-09' }), 'Rent due 9 Jan');
  assert.equal(text(all, { followup_date: '2027-01-15' }), 'Promised 15 Jan · Rent due 9 Jan');
});

test('an older part-unpaid month does not hide the latest rent day', () => {
  assert.equal(text([paid('2026-10-05', 5500), paid('2026-11-08')]), 'Rent due 5 Oct, then 8 Dec');
});

test('no date for former tenants or someone with no rent of their own', () => {
  assert.equal(text(owing, { status: 'Left' }), '');
  assert.equal(text([], { rentAmount: 0 }, [{ ...history[2], monthly_rent: 0 }]), '');
});
