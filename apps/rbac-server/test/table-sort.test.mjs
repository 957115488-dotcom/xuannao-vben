import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortTableRows } from '../table-sort.mjs';
import { openStore } from '../store.mjs';
import { migrateOa } from '../oa-model.mjs';
import { handleOa } from '../oa.mjs';
const query = (keys, order, labels) =>
  new URL(
    `http://localhost/?columnSort=${encodeURIComponent(JSON.stringify({ keys, order, labels }))}`,
  );

test('sort numbers, display labels and dates without moving missing fields to the top or mutating input', () => {
  const rows = [
    { id: 1, amount: 10, dept: 'a' },
    { id: 2, amount: 2, dept: 'z' },
    { id: 3 },
  ];
  assert.deepEqual(
    sortTableRows(rows, query(['amount'], 'asc')).map((r) => r.id),
    [2, 1, 3],
  );
  assert.deepEqual(
    sortTableRows(rows, query(['amount'], 'desc')).map((r) => r.id),
    [1, 2, 3],
  );
  assert.deepEqual(
    sortTableRows(
      rows,
      query(['dept'], 'asc', { a: '研发中心', z: '财务中心' }),
    ).map((r) => r.id),
    [2, 1, 3],
  );
  assert.deepEqual(sortTableRows(rows, query(['salary'], 'desc')), rows);
  assert.equal(sortTableRows(rows, new URL('http://localhost')), rows);
  assert.deepEqual(
    sortTableRows(
      [{ at: '2026-01-01T02:00:00+08:00' }, { at: '2025-12-31T19:00:00Z' }],
      query(['at'], 'asc'),
    )[0].at,
    '2026-01-01T02:00:00+08:00',
  );
  assert.throws(() => sortTableRows(rows, query(['_access'], 'asc')), {
    status: 400,
  });
  assert.throws(
    () => sortTableRows(rows, new URL('http://localhost/?columnSort=bad')),
    { status: 400 },
  );
});

test('HR sorting orders all authorized results before pagination and cancel restores source order', (t) => {
  const store = openStore(':memory:');
  migrateOa(store);
  t.after(() => store.close());
  const actor = store.load().users.find((u) => u.username === 'vben');
  for (let i = 0; i < 25; i++)
    store.put('hr_records', {
      id: `sort-${i}`,
      type: 'oa_recruitment',
      tenantId: actor.tenantId,
      ownerId: actor.id,
      deptId: actor.deptId,
      name: `排序候选人 ${i}`,
      position: '排序验证',
      stage: 'open',
    });
  const list = (order, page = 1) => {
    const url = query(['name'], order);
    url.pathname = '/api/oa/hr/recruitment';
    url.searchParams.set('q', '排序候选人');
    url.searchParams.set('page', String(page));
    if (!order) url.searchParams.delete('columnSort');
    let result;
    assert(
      handleOa({
        path: url.pathname,
        url,
        method: 'GET',
        body: {},
        state: store.load(),
        actor,
        store,
        send: (data) => {
          result = data;
        },
      }),
    );
    return result;
  };
  assert.equal(list('desc').total, 25);
  assert.equal(list('desc').items[0].name, '排序候选人 24');
  assert.equal(list('desc', 2).items[0].name, '排序候选人 4');
  assert.equal(list('asc').items[0].name, '排序候选人 0');
  assert.equal(list(null).items[0].name, '排序候选人 0');
});
