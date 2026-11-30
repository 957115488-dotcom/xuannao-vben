import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { databaseConfig } from '../database-config.mjs';
import { openMysqlStore } from '../mysql/store.mjs';
import { schema } from '../relational/store.mjs';
import { createApp } from '../server.mjs';
import { nextId, isSnowflake } from '../snowflake.mjs';
import { deliverOfficeReminders } from '../office-notifications.mjs';

const database = process.env.RBAC_TEST_RELATIONAL_DATABASE;
test('relational MySQL: typed schema, roundtrip, foreign keys, rollback and HTTP authentication', {
  skip: !database,
}, async (t) => {
  assert.match(database, /^vben_admin_relational_stage\d+$/); // Never run writes against the live database.
  const config = { ...databaseConfig().mysql, database, layout: 'relational' };
  const store = openMysqlStore(config);
  t.after(() => store.close());
  const baseline = store.load();
  const root = baseline.users.find(u => u.username === 'vben');
  const marker = new Error('intentional rollback');

  await t.test('no doc/JSON business columns and no generic hr_records table', () => {
    const rows = store.db.prepare('SELECT TABLE_NAME AS name,COLUMN_NAME AS col,DATA_TYPE AS kind FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=?').all(database);
    assert(!rows.some(r => r.col === 'doc' || r.kind === 'json' || r.name === 'hr_records'));
    assert.equal(rows.find(r => r.name === 'oa_payroll' && r.col === 'base_salary').kind, 'decimal');
    assert(!rows.some(r => r.name === 'attachments' && r.col === 'data'));
  });
  await t.test('every populated business schema saves nested values and rolls back atomically', () => {
    assert.throws(() => store.transaction(() => {
      const chosen = schema.roots.map(r => [r.source, baseline[r.source].find(d => !['resources', 'hr_records'].includes(r.source) || d.type === r.key)]).filter(([, d]) => d);
      for (const [source, doc] of chosen) store.put(source, doc);
      const result = store.load();
      for (const [source, doc] of chosen) assert.deepEqual(result[source].find(d => d.id === doc.id), doc);
      throw marker;
    }), error => error === marker);
    assert.deepEqual(store.load(), baseline);
  });
  await t.test('unknown fields and invalid references cannot leave partial role assignments', () => {
    assert.throws(() => store.put('users', { ...root, undeclaredField: true }), /Schema migration required/);
    assert.deepEqual(store.load().users.find(u => u.id === root.id), root);
    assert.throws(() => store.put('users', { ...root, deptId: 'nonexistent-department' }), /Relational write failed/);
    assert.deepEqual(store.load().users.find(u => u.id === root.id), root);
  });
  await t.test('separate connections observe committed changes and restart persistence', () => {
    const id = nextId();
    try {
      store.put('depts', { id, tenantId: root.tenantId, name: '关系表验证', parentId: root.deptId });
      const other = openMysqlStore(config);
      try {
        const row = other.load().depts.find(d => d.id === id);
        assert.equal(row.name, '关系表验证');
        other.put('depts', { ...row, name: '跨连接更新' });
        assert.equal(store.load().depts.find(d => d.id === id).name, '跨连接更新');
      } finally { other.close(); }
    } finally { store.remove('depts', id); }
  });
  await t.test('historical orphan references are retained but cannot spread to new rows', () => {
    const issue = store.db.prepare("SELECT record_id FROM migration_reference_issues WHERE table_name='attendance' LIMIT 1").get();
    assert(issue);
    const original = store.load().attendance.find(row => row.id === issue.record_id);
    assert.throws(() => store.put('attendance', { ...original, id: nextId() }), /Relational write failed/);
    assert.throws(() => store.transaction(() => { store.put('attendance', original); throw marker; }), error => error === marker);
  });
  await t.test('HTTP user creation, sign-in, role checks, update and deletion', async () => {
    const oldDatabase = process.env.MYSQL_DATABASE, oldLayout = process.env.RBAC_SCHEMA;
    process.env.MYSQL_DATABASE = database; process.env.RBAC_SCHEMA = 'relational';
    const { server, store: appStore } = createApp();
    if (oldDatabase === undefined) delete process.env.MYSQL_DATABASE; else process.env.MYSQL_DATABASE = oldDatabase;
    if (oldLayout === undefined) delete process.env.RBAC_SCHEMA; else process.env.RBAC_SCHEMA = oldLayout;
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    async function call(path, method = 'GET', body, token) {
      const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, ...(await response.json()) };
    }
    let id, adminToken, userToken;
    let membershipRoleId;
    let createdGrades = [];
    try {
      const rootLogin = await call('/auth/login', 'POST', { username: 'vben', password: process.env.RBAC_TEST_ADMIN_PASSWORD || 'Vben#2026!' });
      assert.equal(rootLogin.status, 200, 'Isolated database administrator login failed');
      adminToken = rootLogin.data.accessToken;
      const department = baseline.depts.find(d => d.id === root.deptId);
      const position = { deptId: department.name, name: '部门关联测试_' + randomUUID().slice(0, 8), category: '技术岗' };
      const positionResult = await call('/oa/hr/job-grade/position', 'POST', position, adminToken);
      assert.equal(positionResult.status, 200, positionResult.message);
      createdGrades = positionResult.data.grades;
      assert.equal(createdGrades.length, 3);
      assert.equal(positionResult.data.deptId, department.id);
      assert.equal((await call('/oa/hr/job-grade/position', 'POST', { ...position, deptId: department.id }, adminToken)).status, 409);
      const gradeUpdate = await call('/oa/hr/job-grade/' + createdGrades[0], 'PUT', { deptId: department.name, salaryBand: '20K-30K' }, adminToken);
      assert.equal(gradeUpdate.status, 200, gradeUpdate.message);
      assert.equal(appStore.load().hr_records.find(r => r.id === createdGrades[0]).deptId, department.id);
      assert.equal(appStore.load().hr_records.find(r => r.id === createdGrades[0]).salaryBand, '20K-30K');
      const body = { username: 'relcheck_' + randomUUID().slice(0, 8), realName: '关系表验证', password: 'Test#2026!', enabled: true, deptId: root.deptId, roleIds: [baseline.roles.find(r => r.code === 'staff').id] };
      const created = await call('/rbac/users', 'POST', body, adminToken);
      assert.equal(created.status, 200, created.message); id = created.data.id;
      assert(isSnowflake(id));
      const login = await call('/auth/login', 'POST', body);
      assert.equal(login.status, 200); userToken = login.data.accessToken;
      assert.equal((await call('/rbac/audit', 'GET', null, userToken)).status, 403);
      const membershipRole = await call('/rbac/roles', 'POST', { name: '成员关联验证', enabled: true, policies: {} }, adminToken);
      assert.equal(membershipRole.status, 200, membershipRole.message);
      membershipRoleId = membershipRole.data.id;
      const membersPath = '/rbac/roles/' + membershipRoleId + '/members';
      assert.equal((await call(membersPath, 'PUT', { userIds: [id], expectedUserIds: [] }, userToken)).status, 403);
      assert.equal((await call(membersPath, 'PUT', { userIds: [id], expectedUserIds: [] }, adminToken)).status, 200);
      assert.deepEqual(appStore.load().users.find(u => u.id === id).roleIds, [...body.roleIds, membershipRoleId]);
      assert.equal((await call(membersPath, 'PUT', { userIds: [], expectedUserIds: [] }, adminToken)).status, 409);
      assert.equal((await call(membersPath, 'PUT', { userIds: [], expectedUserIds: [id] }, adminToken)).status, 200);
      assert.deepEqual(appStore.load().users.find(u => u.id === id).roleIds, body.roleIds);
      const updated = await call('/rbac/users/' + id, 'PUT', { ...body, realName: '关系表更新验证', password: '' }, adminToken);
      assert.equal(updated.status, 200, updated.message);
      assert.equal((await call('/user/info', 'GET', null, userToken)).data.realName, '关系表更新验证');
    } finally {
      for (const gradeId of createdGrades) appStore.remove('hr_records', gradeId);
      if (userToken) await call('/auth/logout', 'POST', null, userToken);
      if (id) assert.equal((await call('/rbac/users/' + id, 'DELETE', null, adminToken)).status, 200);
      if (membershipRoleId) assert.equal((await call('/rbac/roles/' + membershipRoleId, 'DELETE', null, adminToken)).status, 200);
      if (adminToken) await call('/auth/logout', 'POST', null, adminToken);
      server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); appStore.close();
    }
  });
  await t.test('all database primary keys are BIGINT Snowflakes, including system records', () => {
    const columns = store.db.prepare("SELECT TABLE_NAME AS tbl,COLUMN_NAME AS col,COLUMN_TYPE AS kind FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND COLUMN_KEY='PRI'").all(database);
    const declared = [...readFileSync(new URL('../relational/schema.sql', import.meta.url), 'utf8').matchAll(/CREATE TABLE (?:`([^`]+)`|(\w+))/g)].map(match => match[1] || match[2]);
    assert.deepEqual(new Set(columns.map(column => column.tbl)), new Set(declared));
    const seen = new Set();
    for (const column of columns) {
      assert.equal(column.kind, 'bigint unsigned', column.tbl);
      const values = store.db.prepare(`SELECT \`${column.col}\` AS id FROM \`${column.tbl}\``).all();
      assert(values.every(r => isSnowflake(r.id)), column.tbl);
      for (const { id } of values) { assert(!seen.has(id), 'Primary key reused across tables'); seen.add(id); }
    }
  });
  await t.test('database constraints reject short numeric IDs and duplicate role codes', () => {
    assert.throws(() => store.db.prepare('INSERT INTO record_keys (id,business_key,record_id) VALUES (?,?,?)').run('123', 'invalid-snowflake-test', nextId()), error => error.code === 3819);
    const role = baseline.roles.find(r => r.code === 'staff');
    assert.throws(() => store.put('roles', { ...role, id: nextId() }), /Relational write failed/);
  });
  await t.test('stable notification IDs persist across polls and registry reconnects', () => {
    const time = Date.now();
    deliverOfficeReminders(store, time);
    assert.equal(deliverOfficeReminders(store, time), 0);
    const key = 'snowflake-test:' + randomUUID();
    const id = store.stableId(key);
    const other = openMysqlStore(config);
    try { assert.equal(other.stableId(key), id); } finally { other.close(); }
    assert(isSnowflake(id));
  });
});
