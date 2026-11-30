import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server.mjs';
import { hashPassword, openStore, verifyPassword } from '../store.mjs';
import { fullFields, projectResource } from '../engine.mjs';

test('RBAC + row scope + instance grants + field enforcement', async t => {
  const runtime = fileURLToPath(new URL('../../../.rbac-runtime/tests/', import.meta.url));
  mkdirSync(runtime, { recursive: true });
  const dbPath = `${runtime}${randomUUID()}.sqlite`;
  const { server, store } = createApp({ testFixtures: true, dbPath });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, { token, method = 'GET', data, cookie, origin } = {}) => {
    const response = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) }, body: data ? JSON.stringify(data) : undefined });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const login = async username => { const r = await request('/api/auth/login', { method: 'POST', data: { username, password: 'Vben#2026!' } }); assert.equal(r.status, 200); return { token: r.body.data.accessToken, cookie: r.cookie }; };
  const root = await login('vben');
  const manager = await login('admin');
  const jack = await login('jack');
  t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); store.close(); });
  await t.test('requires authentication and rejects forged tokens', async () => {
    assert.equal((await request('/api/rbac/resources')).status, 401);
    assert.equal((await request('/api/rbac/resources', { token: 'a'.repeat(64) })).status, 401);
    assert.equal((await request('/api/auth/login', { method: 'POST', data: { username: 'vben', password: 'bad' } })).status, 401);
  });
  await t.test('legacy demo passwords are upgraded and new passwords require strength', async () => {
    const legacyPath = `${runtime}${randomUUID()}.sqlite`;
    const legacyStore = openStore(legacyPath, { testFixtures: true });
    const legacyUser = legacyStore.load().users.find(u => u.id === 'u-jack');
    legacyStore.put('users', { ...legacyUser, passwordHash: hashPassword('123456') });
    legacyStore.close();
    const upgradedStore = openStore(legacyPath, { testFixtures: true });
    const upgradedUser = upgradedStore.load().users.find(u => u.id === 'u-jack');
    assert.equal(verifyPassword('Vben#2026!', upgradedUser.passwordHash), true);
    upgradedStore.close();
    const weak = await request('/api/rbac/users', { ...root, method: 'POST', data: { username: 'weak-password', realName: '弱密码用户', password: 'Password123', enabled: true, deptId: 'company', roleIds: ['staff'] } });
    assert.equal(weak.status, 400);
    assert.equal(store.load().users.some(u => u.username === 'weak-password'), false);
  });
  await t.test('login rate limits survive process restarts', async () => {
    const first = createApp({ testFixtures: true, dbPath });
    first.server.listen(0, '127.0.0.1'); await once(first.server, 'listening');
    const firstBase = `http://127.0.0.1:${first.server.address().port}`;
    for (let index = 0; index < 8; index += 1) {
      const response = await fetch(`${firstBase}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'rate-limit-user', password: 'wrong' }) });
      assert.equal(response.status, 401);
    }
    first.server.closeAllConnections(); await new Promise(resolve => first.server.close(resolve)); first.store.close();
    const second = createApp({ testFixtures: true, dbPath });
    second.server.listen(0, '127.0.0.1'); await once(second.server, 'listening');
    const response = await fetch(`http://127.0.0.1:${second.server.address().port}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'rate-limit-user', password: 'wrong' }) });
    assert.equal(response.status, 429);
    second.server.closeAllConnections(); await new Promise(resolve => second.server.close(resolve)); second.store.close();
  });
  await t.test('scope filters rows BEFORE pagination and count', async () => {
    assert.equal((await request('/api/rbac/resources?type=project', root)).body.data.total, 3);
    assert.equal((await request('/api/rbac/resources?type=project', manager)).body.data.total, 2);
    const r = await request('/api/rbac/resources?type=project&size=1', jack);
    assert.equal(r.body.data.total, 1); assert.equal(r.body.data.items[0].id, 'project-2');
  });
  await t.test('ID lookup cannot bypass row scope', async () => {
    assert.equal((await request('/api/rbac/resources/project-3', jack)).status, 404);
    assert.equal((await request('/api/rbac/resources/project-3', manager)).status, 404);
  });
  await t.test('hidden fields are absent and phone is masked in API response', async () => {
    const { body } = await request('/api/rbac/resources/project-2', jack);
    assert.equal(body.data.phone, '138****0001');
    assert.equal(Object.hasOwn(body.data, 'cost'), false); assert.equal(Object.hasOwn(body.data, 'email'), false);
    const rootRow = (await request('/api/rbac/resources/project-2', root)).body.data;
    assert.equal(rootRow.cost, 33000); assert.equal(rootRow.email, 'jack@example.com');
  });
  await t.test('search cannot probe hidden field values', async () => {
    assert.equal((await request('/api/rbac/resources?type=project&q=jack%40example.com', jack)).body.data.total, 0);
    assert.equal((await request('/api/rbac/resources?type=project&q=33000', jack)).body.data.total, 0);
  });
  await t.test('explicit resource grant crosses departments only for authorized fields', async () => {
    const row = (await request('/api/rbac/resources/document-3', jack)).body.data;
    assert.equal(row.id, 'document-3'); assert.equal(Object.hasOwn(row, 'budget'), false); assert.equal(Object.hasOwn(row, 'ownerId'), false);
    assert.equal((await request('/api/rbac/resources?type=document', jack)).body.data.total, 2);
    assert.equal((await request('/api/rbac/resources/document-3', { ...jack, method: 'PUT', data: { notes: 'bypass' } })).status, 403);
  });
  await t.test('rejects hidden and readonly field writes without partial mutation', async () => {
    assert.equal((await request('/api/rbac/resources/project-2', { ...jack, method: 'PUT', data: { notes: 'should not save', cost: 1 } })).status, 403);
    assert.equal((await request('/api/rbac/resources/project-2', { ...jack, method: 'PUT', data: { budget: 1 } })).status, 403);
    assert.notEqual((await request('/api/rbac/resources/project-2', root)).body.data.notes, 'should not save');
    assert.equal((await request('/api/rbac/resources/project-2', { ...jack, method: 'PUT', data: { notes: 'authorized change' } })).status, 200);
  });
  await t.test('prevents metadata escalation and protected admin mutation', async () => {
    assert.equal((await request('/api/rbac/resources/project-2', { ...jack, method: 'PUT', data: { tenantId: 'evil' } })).status, 400);
    assert.equal((await request('/api/rbac/roles', { ...jack, method: 'POST', data: { system: true } })).status, 403);
    assert.equal((await request('/api/rbac/roles/super', { ...root, method: 'DELETE' })).status, 400);
    assert.equal((await request('/api/rbac/users/u-vben', { ...root, method: 'DELETE' })).status, 400);
  });
  await t.test('creation checks write fields and scope; delete checks action', async () => {
    assert.equal((await request('/api/rbac/resources', { ...jack, method: 'POST', data: { type: 'project', name: 'bad', cost: 1 } })).status, 403);
    const r = await request('/api/rbac/resources', { ...jack, method: 'POST', data: { type: 'project', name: 'my new project', status: 'active', notes: 'saved' } });
    assert.equal(r.status, 200);
    assert.equal((await request(`/api/rbac/resources/${r.body.data.id}`, jack)).body.data.ownerId, 'u-jack');
    assert.equal((await request(`/api/rbac/resources/${r.body.data.id}`, { ...jack, method: 'DELETE' })).status, 403);
    assert.equal((await request(`/api/rbac/resources/${r.body.data.id}`, { ...root, method: 'DELETE' })).status, 200);
  });
  await t.test('export is separately authorized and applies field policy', async () => {
    assert.deepEqual((await request('/api/rbac/resources/export?type=project', jack)).body.data, []);
    const r = await request('/api/rbac/resources/export?type=project', manager);
    assert.equal(r.body.data.length, 2); assert.equal(Object.hasOwn(r.body.data[0], 'cost'), false); assert.equal(Object.hasOwn(r.body.data[0], '_access'), false);
  });
  await t.test('custom scope, dept scope, none scope and revocation apply to existing session', async () => {
    const original = store.load().roles.find(r => r.id === 'manager');
    for (const [scope, deptIds, count] of [['custom', ['finance'], 1], ['dept', [], 1], ['none', [], 0], ['all', [], 3]]) {
      const changed = structuredClone(original); changed.policies.project.scope = scope; changed.policies.project.deptIds = deptIds;
      assert.equal((await request('/api/rbac/roles/manager', { ...root, method: 'PUT', data: changed })).status, 200);
      assert.equal((await request('/api/rbac/resources?type=project', manager)).body.data.total, count);
    }
    await request('/api/rbac/roles/manager', { ...root, method: 'PUT', data: { ...original, enabled: false } });
    assert.equal((await request('/api/rbac/resources?type=project', manager)).body.data.total, 0);
    await request('/api/rbac/roles/manager', { ...root, method: 'PUT', data: original });
  });
  await t.test('instance authorization can be revoked immediately', async () => {
    const original = store.load().grants[0];
    assert.equal((await request('/api/rbac/grants/grant-example', { ...root, method: 'PUT', data: { ...original, enabled: false } })).status, 200);
    assert.equal((await request('/api/rbac/resources/document-3', jack)).status, 404);
    await request('/api/rbac/grants/grant-example', { ...root, method: 'PUT', data: { ...original, expiresAt: '2020-01-01T00:00:00Z' } });
    assert.equal((await request('/api/rbac/resources/document-3', jack)).status, 404);
    await request('/api/rbac/grants/grant-example', { ...root, method: 'PUT', data: original });
  });
  await t.test('multiple roles do not leak narrow-scope fields into broad-scope rows', () => {
    const state = store.load(); const actor = state.users.find(u => u.id === 'u-jack');
    const extra = { id: 'broad', tenantId: actor.tenantId, enabled: true, name: 'broad', policies: { project: { scope: 'all', actions: ['read'], fields: { name: { read: 'full', write: false } } } } };
    state.roles.push(extra); actor.roleIds.push('broad');
    state.roles.find(r => r.id === 'staff').policies.project.fields = fullFields();
    const own = projectResource(state, actor, state.resources.find(r => r.id === 'project-2'));
    const other = projectResource(state, actor, state.resources.find(r => r.id === 'project-3'));
    assert.equal(own.cost, 33000); assert.equal(Object.hasOwn(other, 'cost'), false);
  });
  await t.test('tenant boundary applies even to administrators', () => {
    const state = store.load(); const actor = state.users.find(u => u.id === 'u-vben');
    assert.equal(projectResource(state, actor, { ...state.resources[0], tenantId: 'different-tenant' }), null);
  });
  await t.test('role/user/dept creation, assignment and durable persistence', async () => {
    const department = await request('/api/rbac/depts', { ...root, method: 'POST', data: { name: '测试部门', parentId: 'company' } }); assert.equal(department.status, 200);
    const template = store.load().roles.find(r => r.id === 'staff');
    const role = await request('/api/rbac/roles', { ...root, method: 'POST', data: { ...template, name: '测试角色', system: true } }); assert.equal(role.status, 200); assert.equal(role.body.data.system, undefined);
    const user = await request('/api/rbac/users', { ...root, method: 'POST', data: { username: 'test-member', realName: '测试成员', password: 'Test123456!', enabled: true, deptId: department.body.data.id, roleIds: [role.body.data.id] } }); assert.equal(user.status, 200); assert.equal(user.body.data.passwordHash, undefined);
    const reopened = openStore(dbPath); assert.equal(reopened.load().users.some(u => u.username === 'test-member'), true); reopened.close();
    assert.equal((await request(`/api/rbac/roles/${role.body.data.id}`, { ...root, method: 'DELETE' })).status, 409);
    assert.equal((await request(`/api/rbac/depts/${department.body.data.id}`, { ...root, method: 'PUT', data: { name: '循环', parentId: department.body.data.id } })).status, 400);
    const employee = { ...store.load().employees[0], id: 'employee-dept-ref', deptId: department.body.data.id };
    store.put('employees', employee);
    assert.equal((await request(`/api/rbac/depts/${department.body.data.id}`, { ...root, method: 'DELETE' })).status, 409);
    store.remove('employees', employee.id);
    await request(`/api/rbac/users/${user.body.data.id}`, { ...root, method: 'DELETE' });
    await request(`/api/rbac/roles/${role.body.data.id}`, { ...root, method: 'DELETE' });
    await request(`/api/rbac/depts/${department.body.data.id}`, { ...root, method: 'DELETE' });
  });
  await t.test('write policy cannot conceal editable fields', async () => {
    const r = store.load().roles.find(r => r.id === 'staff'); r.policies.project.fields.cost = { read: 'hidden', write: true };
    assert.equal((await request('/api/rbac/roles/staff', { ...root, method: 'PUT', data: r })).status, 400);
  });
  await t.test('disabled user loses active session immediately', async () => {
    const original = store.load().users.find(u => u.id === 'u-admin');
    await request('/api/rbac/users/u-admin', { ...root, method: 'PUT', data: { ...original, enabled: false } });
    assert.equal((await request('/api/rbac/context', manager)).status, 401);
    await request('/api/rbac/users/u-admin', { ...root, method: 'PUT', data: original });
  });
  await t.test('refresh rotates access tokens and logout revokes session', async () => {
    const current = await login('admin');
    const refreshed = await request('/api/auth/refresh', { method: 'POST', cookie: current.cookie });
    assert.equal(refreshed.status, 200);
    assert.equal((await request('/api/rbac/context', current)).status, 401);
    const next = { token: refreshed.body.data, cookie: refreshed.cookie };
    assert.equal((await request('/api/rbac/context', next)).status, 200);
    await request('/api/auth/logout', { ...next, method: 'POST' });
    assert.equal((await request('/api/rbac/context', next)).status, 401);
  });
  await t.test('hostile origin rejected and audit is admin-only without secrets', async () => {
    assert.equal((await request('/api/rbac/context', { ...root, origin: 'https://attacker.example' })).status, 403);
    assert.equal((await request('/api/rbac/audit', jack)).status, 403);
    const audit = await request('/api/rbac/audit', root);
    assert.equal(audit.status, 200); assert.ok(audit.body.data.some(a => a.action === '拒绝访问'));
    assert.equal(JSON.stringify(audit.body).includes(root.token), false);
    assert.equal(JSON.stringify(audit.body).includes('passwordHash'), false);
  });
});
