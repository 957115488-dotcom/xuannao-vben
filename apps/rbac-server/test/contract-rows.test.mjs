import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contractAttachmentRows, effectiveContractStatus } from '../contract-rows.mjs';

test('contract status follows the end and reminder dates', () => {
  const today = '2026-11-28';
  assert.equal(effectiveContractStatus({ endDate: '2026-12-31', remindAt: '2026-12-01', status: 'expired' }, today), 'active');
  assert.equal(effectiveContractStatus({ endDate: '2026-12-31', remindAt: today, status: 'active' }, today), 'expiring');
  assert.equal(effectiveContractStatus({ endDate: '2026-11-27', remindAt: '', status: 'active' }, today), 'expired');
  assert.equal(effectiveContractStatus({ endDate: '2026-12-31', remindAt: '', status: 'expired' }, today), 'active');
  assert.equal(effectiveContractStatus({ endDate: '', remindAt: '', status: '' }, today), '');
});

test('contract files keep their own dates and shared materials appear once', () => {
  const photo = { id: 'photo', category: 'idPhoto', name: 'photo.png' };
  const first = { id: 'a', category: 'contract', contractId: 'first' };
  const second = { id: 'b', category: 'contract', contractId: 'second' };
  const records = [
    { id: 'first', startDate: '2026-01-01', endDate: '2026-12-31', _attachments: [first, second, photo] },
    { id: 'second', startDate: '2027-01-01', endDate: '2027-12-31', _attachments: [first, second, photo] },
  ];
  const rows = contractAttachmentRows(records);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row._attachments[0].id), ['a', 'photo', 'b']);
  assert.deepEqual(rows.map((row) => row.startDate), ['2026-01-01', '', '2027-01-01']);
  assert.equal(rows[1].attachmentName, 'photo.png');
  assert.equal(rows[1].name, 'photo.png');
  assert.equal(records[0]._attachments.length, 3);
});

test('legacy files remain individually visible and empty contract records are retained', () => {
  const rows = contractAttachmentRows([
    { id: 'legacy', _attachments: [{ id: 'a', category: 'contract' }, { id: 'b', category: 'contract' }] },
    { id: 'empty', _attachments: [] },
  ]);
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map((row) => row._rowKey)).size, 3);
  assert.equal(rows[2].id, 'empty');
  assert.deepEqual(rows[2]._attachments, []);
});
