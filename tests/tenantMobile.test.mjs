import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileKey, phoneMatches } from '../supabase/functions/pg-api/kyc.ts';

test('owner and KYC inputs match Indian phone formats without arbitrary truncation', () => {
  for (const phone of ['+91 98765-43210', '919876543210', '09876543210', '9876543210']) {
    assert.equal(mobileKey(phone), '9876543210');
  }
  for (const phone of ['+1 9876543210', '1234', '', null, '5559876543210', 'a9876543210']) {
    assert.equal(mobileKey(phone), '');
  }
});

test('match only current records and surface ambiguity instead of choosing the first', () => {
  const current = {phone: '+91 98765 43210', status: 'Active'};
  const past = {phone: '9876543210', status: 'Left'};
  const pending = {phone: '9876543210', status: 'Notice Period'};
  assert.deepEqual(phoneMatches([past, current], past.phone), [current]);
  assert.equal(phoneMatches([pending, current], past.phone).length, 2);
  current.phone = '9876543211';
  assert.deepEqual(phoneMatches([past, current], past.phone), []);
  assert.deepEqual(phoneMatches([past, current], current.phone), [current]);
});
