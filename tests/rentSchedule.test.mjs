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
