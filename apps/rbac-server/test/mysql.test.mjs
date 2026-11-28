import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../server.mjs';
import { databaseConfig } from '../database-config.mjs';
import { bind } from '../mysql/client.mjs';
import { openMysqlStore } from '../mysql/store.mjs';

test('MySQL parameter binding preserves empty strings and rejects invalid parameters', () => {
  assert.equal(bind('SELECT ?,?,?', ['', null, 0]), "SELECT '',NULL,0");
  assert.equal(bind('SELECT ?', ["' OR 1=1 --"]), 'SELECT CONVERT(0x27204f5220313d31202d2d USING utf8mb4)');
  assert.throws(() => bind('SELECT ?', []), /Missing/);
  assert.throws(() => bind('SELECT 1', ['extra']), /Extra/);
  assert.throws(() => bind('SELECT ?', [Infinity]), /Unsafe/);
});

test('local MySQL transaction, persistence, session SQL and HTTP integration', {
  skip: process.env.RBAC_TEST_MYSQL !== '1',
}, async (t) => {
  const config = databaseConfig();
  assert.equal(config.storage, 'mysql');
  const store = openMysqlStore(config.mysql);
  const id = `mysql-check-${randomUUID()}`;
  const doc = { id, name: "中文😀 O'Reilly ? \\ \n", empty: '', nested: { yes: true }, list: [null, 42] };
  const marker = new Error('rollback-check');
  try {
    assert.throws(() => store.transaction(() => {
      store.put('resources', doc);
      assert.deepEqual(JSON.parse(store.db.prepare('SELECT doc FROM resources WHERE id=?').get(id).doc), doc);
      store.put('resources', { ...doc, name: '更新' });
      assert.equal(JSON.parse(store.db.prepare('SELECT doc FROM resources WHERE id=?').get(id).doc).name, '更新');
      const record = store.db.prepare('INSERT INTO login_attempts(key,count,until) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN login_attempts.until>? THEN login_attempts.count+1 ELSE 1 END, until=excluded.until');
      record.run(id, 200, 100); record.run(id, 200, 100);
      assert.equal(store.db.prepare('SELECT count,until FROM login_attempts WHERE key=?').get(id).count, 2);
      record.run(id, 400, 300);
      assert.equal(store.db.prepare('SELECT count FROM login_attempts WHERE key=?').get(id).count, 1);
      store.db.prepare('DELETE FROM login_attempts WHERE key=?').run(id);
      const token = randomUUID().replaceAll('-', '').padEnd(64, '0');
      store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(token, token, id, Date.now(), Date.now() + 1000);
      assert.equal(store.db.prepare('SELECT * FROM sessions WHERE token=?').get(token).userId, id);
      throw marker;
    }), (error) => error === marker);
    assert.equal(store.db.prepare('SELECT id FROM resources WHERE id=?').get(id), undefined);
    assert.equal(store.db.prepare('SELECT userId FROM sessions WHERE userId=?').get(id), undefined);
    store.transaction(() => store.put('resources', doc));
    const reopened = openMysqlStore(config.mysql);
    try { assert.deepEqual(JSON.parse(reopened.db.prepare('SELECT doc FROM resources WHERE id=?').get(id).doc), doc); }
    finally { reopened.close(); }
  } finally { store.remove('resources', id); store.close(); }

  const { server, store: appStore } = createApp();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); appStore.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const health = await (await fetch(base + '/health')).json();
  assert.equal(health.data.storage, 'mysql');
  assert.equal((await fetch(base + '/api/oa/employees')).status, 401);
  const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'vben', password: 'Vben#2026!' }) });
  assert.equal(login.status, 200);
  const token = (await login.json()).data.accessToken;
  const headers = { Authorization: `Bearer ${token}` };
  const context = await (await fetch(base + '/api/oa/context', { headers })).json();
  assert(context.data.depts.some(dept => dept.parentId));
  const employees = await (await fetch(base + '/api/oa/employees', { headers })).json();
  assert.equal(employees.data.total, appStore.load().employees.length);
  const refresh = await fetch(base + '/api/auth/refresh', { method: 'POST', headers: { Cookie: login.headers.get('set-cookie').split(';')[0] } });
  assert.equal(refresh.status, 200);
  const refreshedToken = (await refresh.json()).data.accessToken;
  const logout = await fetch(base + '/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${refreshedToken}`, Cookie: refresh.headers.get('set-cookie').split(';')[0] } });
  assert.equal(logout.status, 200);
  assert.equal((await fetch(base + '/api/oa/employees', { headers: { Authorization: `Bearer ${refreshedToken}` } })).status, 401);
});
