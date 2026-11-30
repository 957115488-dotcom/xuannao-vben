import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterFinanceRows } from '../finance-list.mjs';
const departments = [
  { id: 'root', parentId: '' },
  { id: 'child', parentId: 'root' },
  { id: 'other', parentId: '' },
];
const rows = [
  {
    id: 'a',
    deptId: 'root',
    partnerId: 'customer',
    date: '2026-11-01',
    amount: 20,
  },
  {
    id: 'b',
    deptId: 'child',
    partnerId: 'customer',
    date: '2026-11-30',
    amount: 10,
  },
  {
    id: 'c',
    deptId: 'other',
    partnerId: 'customer',
    date: '2026-11-15',
    amount: 30,
  },
  {
    id: 'd',
    deptId: 'child',
    partnerId: 'supplier',
    date: '2026-12-01',
    amount: 40,
  },
];
const filter = (params) =>
  filterFinanceRows(
    rows,
    departments,
    new URL(`http://local?${new URLSearchParams(params)}`),
  );
test('finance list: combines department descendants, partner and inclusive dates before sorting', () => {
  const result = filter({
    deptId: 'root',
    partnerId: 'customer',
    from: '2026-11-01',
    to: '2026-11-30',
    columnSort: JSON.stringify({ keys: ['amount'], order: 'asc' }),
  });
  assert.deepEqual(
    result.map((r) => r.id),
    ['b', 'a'],
  );
  assert.equal(
    result.reduce((n, r) => n + r.amount, 0),
    30,
  );
  assert.deepEqual(
    rows.map((r) => r.id),
    ['a', 'b', 'c', 'd'],
  );
});
test('finance list: exact department and unknown scope do not broaden results', () => {
  assert.deepEqual(
    filter({ deptId: 'root', includeChildren: 'false' }).map((r) => r.id),
    ['a'],
  );
  assert.deepEqual(filter({ deptId: 'missing' }), []);
});
test('finance list: range excludes missing dates; cyclic departments terminate', () => {
  const result = filterFinanceRows(
    [
      { id: 'none', deptId: 'a' },
      { id: 'dated', deptId: 'b', startDate: '2026-11-01' },
    ],
    [
      { id: 'a', parentId: 'b' },
      { id: 'b', parentId: 'a' },
    ],
    new URL('http://local?deptId=a&from=2026-11-01'),
  );
  assert.deepEqual(
    result.map((r) => r.id),
    ['dated'],
  );
});
