import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createApp } from '../server.mjs';
import { openStore } from '../store.mjs';
import { migrateHr } from '../hr-model.mjs';
import { FINANCE_FIELDS } from '../finance-model.mjs';
import { assertFinancePolicy } from '../finance-policy.mjs';
import { authorizedMenus } from '../menus.mjs';
import { MATERIAL_DIRECTORY } from '../material-directory.mjs';
import { pruneMaterialFiles } from '../material-files.mjs';

test('pruning keeps nested business attachments and removes only unreferenced expired files', () => {
  const kept = '11111111-1111-4111-8111-111111111111', orphan = '22222222-2222-4222-8222-222222222222';
  for (const id of [kept, orphan]) {
    for (const ext of ['json', 'bin']) writeFileSync(join(MATERIAL_DIRECTORY, `${id}.${ext}`), ext === 'json' ? '{}' : 'content');
    utimesSync(join(MATERIAL_DIRECTORY, `${id}.json`), new Date(0), new Date(0));
  }
  pruneMaterialFiles({ attachments: [], hr_records: [{ files: [{ fileId: kept }] }] });
  assert(existsSync(join(MATERIAL_DIRECTORY, `${kept}.bin`)));
  assert(!existsSync(join(MATERIAL_DIRECTORY, `${orphan}.bin`)));
});

test('persistent empty databases never seed demonstration accounts', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rbac-production-'));
  try { assert.throws(() => openStore(join(directory, 'empty.sqlite')), /不会自动生成演示/); }
  finally { rmSync(directory, { recursive: true, force: true }); }
});

test('production HR migrations do not fabricate people, salaries, grades or recruitment', () => {
  const store = openStore(':memory:');
  try {
    store.demoMode = false;
    migrateHr(store);
    assert.equal(store.load().hr_records.length, 0);
    assert.equal(store.load().employees.length, 0);
    migrateHr(store);
    assert.equal(store.load().hr_records.length, 0);
  } finally { store.close(); }
});

test('partial finance visibility is rejected at configuration and omitted from navigation', () => {
  const store = openStore(':memory:');
  try {
    const state = store.load(), actor = state.users.find(u => u.username === 'jack');
    const policy = { scope: 'self', actions: ['read'], fields: Object.fromEntries(Object.keys(FINANCE_FIELDS.fin_bill).map(key => [key, { read: 'full', write: false }])) };
    policy.fields.notes.read = 'hidden';
    assert.throws(() => assertFinancePolicy('fin_bill', policy), { status: 400 });
    actor.roleIds = ['limited'];
    state.roles.push({ id: 'limited', enabled: true, tenantId: actor.tenantId, policies: { fin_bill: policy } });
    const flat = routes => routes.flatMap(r => [r, ...flat(r.children || [])]);
    assert(!flat(authorizedMenus(state, actor)).some(r => r.path === '/business/finance/expenses'));
    policy.fields.notes.read = 'full';
    assert.doesNotThrow(() => assertFinancePolicy('fin_bill', policy));
    assert(flat(authorizedMenus(state, actor)).some(r => r.path === '/business/finance/expenses'));
  } finally { store.close(); }
});

test('HTTP deletion preserves assignments and OA references; demo generation is retired', async t => {
  const { server, store } = createApp({ dbPath: ':memory:' });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); store.close(); });
  let token;
  const call = async (path, method = 'GET', body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, ...await r.json() };
  };
  token = (await call('/auth/login', 'POST', { username: 'vben', password: 'Vben#2026!' })).data.accessToken;
  for (const path of ['/rbac/staffing', '/rbac/personnel-demo']) for (const method of ['GET', 'POST']) assert.equal((await call(path, method, method === 'POST' ? {} : undefined)).status, 410);
  const user = (await call('/rbac/users', 'POST', { username: 'reference_test', realName: '隔离验证', password: 'Audit#2026!', enabled: true, deptId: 'sales', roleIds: ['staff'] })).data;
  store.put('hr_records', { id: 'assignment-reference', type: 'biz_tasks', tenantId: user.tenantId, ownerId: 'u-vben', deptId: 'company', assigneeId: user.id, status: 'draft', name: '隔离任务' });
  assert.equal((await call(`/rbac/users/${user.id}`, 'DELETE')).status, 409);
  assert(store.load().users.some(u => u.id === user.id));
  store.remove('hr_records', 'assignment-reference');
  assert.equal((await call(`/rbac/users/${user.id}`, 'DELETE')).status, 200);
  const dept = (await call('/rbac/depts', 'POST', { name: '隔离部门', parentId: 'company' })).data;
  store.put('hr_records', { id: 'oa-reference', type: 'oa_training', tenantId: dept.tenantId, ownerId: 'u-vben', deptId: dept.id, name: '隔离培训' });
  assert.equal((await call(`/rbac/depts/${dept.id}`, 'DELETE')).status, 409);
  store.remove('hr_records', 'oa-reference');
  assert.equal((await call(`/rbac/depts/${dept.id}`, 'DELETE')).status, 200);
  assert.equal((await call('/auth/change-password', 'POST', { currentPassword: 'wrong', newPassword: 'Changed#2026!' })).status, 400);
  assert.equal((await call('/auth/change-password', 'POST', { currentPassword: 'Vben#2026!', newPassword: 'weak' })).status, 400);
  assert.equal((await call('/auth/change-password', 'POST', { currentPassword: 'Vben#2026!', newPassword: 'Changed#2026!' })).status, 200);
  assert.equal((await call('/rbac/context')).status, 401);
  assert.equal((await call('/auth/login', 'POST', { username: 'vben', password: 'Vben#2026!' })).status, 401);
  assert.equal((await call('/auth/login', 'POST', { username: 'vben', password: 'Changed#2026!' })).status, 200);
});
