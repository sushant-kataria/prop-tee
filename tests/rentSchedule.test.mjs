import test from 'node:test';
import assert from 'node:assert/strict';
import { indiaToday, rentSchedule } from '../lib/rentSchedule.ts';

const resident = { id: 9, status: 'Active', joinDate: '2026-08-10' };
const rent = { tenantId: '9', date: '2026-11-15', type: 'Rent', amount: 6500 };
const schedule = (payments, tenant = resident) => rentSchedule(tenant, payments, '2026-12-12');

test('only the most recent rent received for this resident sets the cycle', () => {
  const result = schedule([rent, { ...rent, date: '2026-09-10' },
    ...[{ type: 'Security Deposit' }, { amount: 0 }, { tenantId: 22 }, { date: '2026-12-13' }]
      .map(change => ({ ...rent, date: '2026-12-11', ...change }))]);
  assert.equal(result.start, '2026-11-15');
  assert.equal(result.due, '2026-12-15');
  assert.equal(result.label, 'Due in 3 days');
});

test('fixed cycles roll over on the first after the paid month', () => {
  for (const id of [83, '84']) {
    const result = schedule([{ ...rent, tenantId: id, date: '2026-12-10', billing_month: '2026-12' }], { ...resident, id });
    assert.equal(result.start, '2026-12-01');
    assert.equal(result.due, '2027-01-01');
  }
});

test('clamp missing days and use Indian midnight for filters', () => {
  assert.equal(schedule([{ ...rent, date: '2024-01-31' }]).due, '2024-02-29');
  assert.equal(schedule([{ ...rent, date: '2026-01-31' }]).due, '2026-02-28');
  assert.equal(indiaToday(Date.parse('2026-12-11T18:30Z')), '2026-12-12');
  for (const [day, group] of [[11,'Overdue'],[12,'Due today'],[13,'Next 7 days'],[19,'Next 7 days'],[20,'Later']]) {
    assert.equal(schedule([{ ...rent, date: '2026-11-' + day }]).group, group);
  }
});

test('first rent and excluded residents', () => {
  assert.equal(schedule([]).due, resident.joinDate);
  assert.equal(schedule([], { id: 9 }), null);
  assert.equal(schedule([rent], { ...resident, status: 'Left' }), null);
  assert.equal(schedule([rent], { ...resident, application_status: 'pending' }), null);
});

// The dues ledger's months, as lib/balances.ts returns them.
const owed = (month, expected, paid) => ({ month, expected, paid, remainingDue: Math.max(0, expected - paid) });
const ruled = (payments, months, tenant = { ...resident, rentAmount: 6500 }, today = '2026-12-22') =>
  rentSchedule(tenant, payments, today, months);
const pay = (date, amount, billing_month) => ({ tenantId: 9, type: 'Rent', date, amount, billing_month });

test('a part payment lowers the balance and leaves the due date alone', () => {
  const october = [owed('2026-10', 6500, 6500)];
  const before = ruled([pay('2026-11-09', 6500, '2026-10')], [...october, owed('2026-11', 6500, 0), owed('2026-12', 6500, 0)]);
  const after = ruled([pay('2026-11-09', 6500, '2026-10'), pay('2026-12-19', 5000, '2026-11')],
    [...october, owed('2026-11', 6500, 5000), owed('2026-12', 6500, 0)]);
  assert.equal(before.due, '2026-12-09');
  assert.equal(after.due, '2026-12-09');
  assert.equal(after.group, 'Overdue');
  assert.equal(after.overdueAmount, 1500);
  assert.deepEqual(after.overdueMonths, ['2026-11']);
});

test('clearing a month in full starts the next cycle from that day', () => {
  const result = ruled([pay('2026-12-01', 2000, '2026-11'), pay('2026-12-07', 4500, '2026-11')],
    [owed('2026-11', 6500, 6500), owed('2026-12', 6500, 0)]);
  assert.equal(result.due, '2027-01-07');
  assert.equal(result.overdueAmount, 0);
});

test('nobody is overdue with nothing owed, and rent is never due before its month', () => {
  const result = ruled([pay('2026-11-20', 6500, '2026-12')], [owed('2026-12', 6500, 6500)]);
  assert.equal(result.due, '2027-01-01');
  assert.equal(result.group, 'Later');
});

test('rent paid ahead moves the next due date past that month', () => {
  const result = ruled([pay('2026-12-05', 6500, '2026-12'), pay('2026-12-20', 6500, '2027-01')], [owed('2026-12', 6500, 6500)]);
  assert.equal(result.due, '2027-02-01');
});

test('fixed tenants stay on the first of the month under the ledger rule', () => {
  const result = ruled([], [owed('2026-12', 4500, 1000)], { ...resident, id: 83, rentAmount: 4500 });
  assert.equal(result.due, '2026-12-01');
  assert.equal(result.overdueAmount, 3500);
});
