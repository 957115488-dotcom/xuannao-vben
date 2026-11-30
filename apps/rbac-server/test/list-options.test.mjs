import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.mjs';
import { departmentFilter, listPageSize } from '../list-options.mjs';

test('resource lists and exports share department scope and paginate the complete result', async (t) => {
  const { server, store } = createApp({ dbPath: ':memory:' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'vben', password: 'Vben#2026!' }),
  }).then((r) => r.json());
  const headers = { Authorization: `Bearer ${login.data.accessToken}` };
  const source = store.load().resources.find((row) => row.type === 'project');
  for (let i = 0; i < 63; i++)
    store.put('resources', {
      ...source,
      id: `list-check-${i}`,
      name: `list-check-${i}`,
      deptId: i < 60 ? 'sales-east' : 'finance',
    });
  const get = async (path) =>
    (await fetch(base + path, { headers }).then((r) => r.json())).data;
  const query = '?type=project&q=list-check&deptId=sales&size=50';
  const first = await get('/rbac/resources' + query);
  const second = await get('/rbac/resources' + query + '&page=2');
  assert.equal(first.total, 60);
  assert.equal(first.items.length, 50);
  assert.equal(second.items.length, 10);
  assert.equal(
    new Set([...first.items, ...second.items].map((row) => row.id)).size,
    60,
  );
  assert.equal(
    (await get('/rbac/resources' + query + '&includeChildren=false')).total,
    0,
  );
  const exported = await get('/rbac/resources/export' + query);
  assert.equal(exported.length, 60);
  assert.ok(exported.every((row) => row.deptId === 'sales-east'));
});
test('department filtering includes descendants only when enabled and never matches masked rows', () => {
  const depts = [
    { id: 'a', name: 'A', parentId: '' },
    { id: 'b', name: 'B', parentId: 'a' },
  ];
  const rows = [
    { deptId: 'a' },
    { deptId: 'b' },
    { deptId: 'B' },
    { deptId: '***' },
    { name: 'hidden' },
    { deptId: 'other' },
  ];
  assert.deepEqual(
    departmentFilter(rows, new URL('http://local/?deptId=a'), depts),
    rows.slice(0, 3),
  );
  assert.deepEqual(
    departmentFilter(
      rows,
      new URL('http://local/?deptId=a&includeChildren=false'),
      depts,
    ),
    rows.slice(0, 1),
  );
  assert.equal(departmentFilter(rows, new URL('http://local/'), depts), rows);
});
test('list size defaults remain unchanged and invalid sizes are bounded', () => {
  for (const [value, expected] of [
    ['', 20],
    ['50', 50],
    ['100', 100],
    ['999', 20],
    ['-1', 20],
    ['NaN', 20],
  ])
    assert.equal(
      listPageSize(new URL('http://local/?size=' + value)),
      expected,
    );
});
