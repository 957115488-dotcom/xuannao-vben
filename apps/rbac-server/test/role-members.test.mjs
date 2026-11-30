import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';

test('role members: admin-only, tenant isolation, immediate grants, stale-write rejection and atomic rollback', async t => {
  const { server, store } = createApp({ testFixtures: true, dbPath: join(mkdtempSync(join(tmpdir(), 'vben-role-members-')), 'test.sqlite') });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close(); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, token, method = 'GET', body) => {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, ...(await response.json()) };
  };
  const login = async username => (await call('/auth/login', '', 'POST', { username, password: 'Vben#2026!' })).data.accessToken;
  const rootToken = await login('vben'), memberToken = await login('jack');
  const s = store.load(), root = s.users.find(u => u.username === 'vben'), member = s.users.find(u => u.username === 'jack');
  const role = { id: 'member-test-role', tenantId: root.tenantId, name: '成员配置验证', enabled: true, description: '', policies: { project: { scope: 'all', actions: ['read'], deptIds: [], fields: { name: { read: 'full', write: false } } } } };
  store.put('roles', role);
  store.put('users', { ...member, id: 'foreign-member', username: 'foreign-member', tenantId: 'other-tenant' });
  store.put('roles', { ...role, id: 'foreign-role', tenantId: 'other-tenant' });
  const path = `/rbac/roles/${role.id}/members`;
  const update = (userIds, expectedUserIds = [], token = rootToken) => call(path, token, 'PUT', { userIds, expectedUserIds });
  const previousRoles = [...member.roleIds];
  const before = (await call('/rbac/resources?type=project', memberToken)).data.total;
  assert.equal((await update([member.id], [], memberToken)).status, 403);
  assert.equal((await update(['foreign-member'])).status, 400);
  assert.equal((await call('/rbac/roles/foreign-role/members', rootToken, 'PUT', { userIds: [], expectedUserIds: [] })).status, 404);
  assert.equal((await update([root.id])).status, 400);
  assert.equal((await call(`/rbac/roles/${s.roles.find(r => r.system).id}/members`, rootToken, 'PUT', { userIds: [], expectedUserIds: [root.id] })).status, 400);
  const added = await update([member.id]);
  assert.equal(added.status, 200); assert.deepEqual(added.data, { added: 1, removed: 0, total: 1 });
  assert.deepEqual(store.load().users.find(u => u.id === member.id).roleIds, [...previousRoles, role.id]);
  assert((await call('/rbac/resources?type=project', memberToken)).data.total > before);
  assert.equal((await update([])).status, 409);
  assert.equal((await update([], [member.id])).status, 200);
  assert.equal((await call('/rbac/resources?type=project', memberToken)).data.total, before);
  assert.deepEqual(store.load().users.find(u => u.id === member.id).roleIds, previousRoles);
  const put = store.put;
  let writes = 0;
  store.put = (...args) => { if (args[0] === 'users' && ++writes === 2) throw new Error('intentional member assignment failure'); return put(...args); };
  try { assert.equal((await update([member.id, s.users.find(u => u.username === 'finance').id])).status, 500); }
  finally { store.put = put; }
  assert.equal(store.load().users.filter(u => u.roleIds.includes(role.id)).length, 0);
});
