import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isKycPending } from '../supabase/functions/pg-api/kyc.ts';

const living = { status: 'Active', application_status: 'approved' };

test('a current tenant with nothing filled is on the list, on notice or not', () => {
  assert.equal(isKycPending(living), true);
  assert.equal(isKycPending({ ...living, status: 'Notice Period' }), true);
  assert.equal(isKycPending({ ...living, photo: '', has_photo: false, father_name: null }), true);
});

test('any sign of a filled form takes them off', () => {
  for (const filled of [
    { application_submitted_at: '2026-12-01' }, { has_photo: true }, { photo: 'x' }, { has_id_file_1: true },
    { has_id_file_2: true }, { id_file_1: 'x' }, { id_file_2: 'x' }, { father_name: 'x' }, { home_address: 'x' },
  ]) assert.equal(isKycPending({ ...living, ...filled }), false, JSON.stringify(filled));
});

test('new, denied and past tenants are not on the list', () => {
  for (const application_status of ['pending', null, 'rejected']) {
    assert.equal(isKycPending({ ...living, application_status }), false);
  }
  assert.equal(isKycPending({ ...living, status: 'Left' }), false);
});

test('the caretaker gets yes or no, and none of the fields behind it', () => {
  const src = readFileSync(new URL('../supabase/functions/pg-api/index.ts', import.meta.url), 'utf8');
  const hidden = src.match(/CARETAKER_HIDDEN_TENANT_FIELDS = (\[[\s\S]*?\]);/)[1];
  const body = src.match(/function caretakerTenantRow\(row: any\) \{([\s\S]*?)\n\}/)[1].replace(': Record<string, unknown>', '');
  const toRow = new Function('isKycPending', 'CARETAKER_HIDDEN_TENANT_FIELDS', 'row', body);
  const run = (row) => toRow(isKycPending, JSON.parse(hidden.replace(/,\s*\]/, ']')), row);
  assert.deepEqual(run({ id: 1, name: 'A', ...living, father_name: null, has_photo: false }), { id: 1, name: 'A', ...living, kyc_pending: true });
  assert.deepEqual(
    run({ id: 2, ...living, application_submitted_at: 'd', application_token: 't', photo: 'p', has_photo: true, id_file_1: 'f',
      has_id_file_1: true, has_id_file_2: true, father_name: 'F', home_address: 'H', email: 'e' }),
    { id: 2, ...living, kyc_pending: false });
});
