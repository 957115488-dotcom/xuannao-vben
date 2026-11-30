import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { TYPES, FIELDS, fullFields } from './engine.mjs';
import { databaseConfig } from './database-config.mjs';
import { openMysqlStore } from './mysql/store.mjs';

const DEMO_PASSWORD = 'Vben#2026!';
const DEMO_USER_IDS = new Set(['u-vben', 'u-admin', 'u-jack', 'u-finance']);
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export function openStore(path, { testFixtures = false } = {}) {
  const config = databaseConfig();
  if (!path && config.storage === 'mysql') return openMysqlStore(config.mysql);
  if (!path && config.storage !== 'sqlite') throw new Error('Unknown RBAC_STORAGE');
  path ||= process.env.RBAC_DB || fileURLToPath(new URL('./data/rbac.sqlite', import.meta.url));
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  for (const table of ['users', 'roles', 'depts', 'resources', 'grants', 'employees', 'attendance', 'leaves', 'hr_records', 'attachments']) db.exec(`CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY, doc TEXT NOT NULL)`);
  db.exec('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, refresh TEXT UNIQUE, userId TEXT, expires INTEGER, refreshExpires INTEGER); CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, time TEXT, tenantId TEXT, actor TEXT, action TEXT, target TEXT, detail TEXT);');
  const tables = ['users', 'roles', 'depts', 'resources', 'grants', 'employees', 'attendance', 'leaves', 'hr_records', 'attachments'];
  const load = () => Object.fromEntries(tables.map(t => [t, db.prepare(`SELECT doc FROM ${t}`).all().map(r => JSON.parse(r.doc))]));
  const put = (table, value) => {
    if (!tables.includes(table)) throw new Error('Invalid table');
    db.prepare(`INSERT INTO ${table}(id,doc) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET doc=excluded.doc`).run(value.id, JSON.stringify(value));
  };
  const remove = (table, id) => { if (!tables.includes(table)) throw new Error('Invalid table'); db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id); };
  const audit = (user, action, target, detail = '') => db.prepare('INSERT INTO audit(time,tenantId,actor,action,target,detail) VALUES (?,?,?,?,?,?)').run(new Date().toISOString(), user.tenantId, user.username, action, target, detail);
  const transaction = fn => { db.exec('BEGIN IMMEDIATE'); try { const result = fn(); db.exec('COMMIT'); return result; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  if (!db.prepare('SELECT id FROM users LIMIT 1').get()) {
    if (path !== ':memory:' && !testFixtures) { db.close(); throw new Error('数据库尚未初始化：请创建真实管理员；正式数据库不会自动生成演示账号或业务数据'); }
    transaction(() => seed(put));
  }
  transaction(() => {
    for (const row of db.prepare('SELECT doc FROM users').all()) {
      const user = JSON.parse(row.doc);
      if (DEMO_USER_IDS.has(user.id) && verifyPassword('123456', user.passwordHash)) {
        put('users', { ...user, passwordHash: hashPassword(DEMO_PASSWORD) });
      }
    }
  });
  return { db, load, put, remove, audit, transaction, demoMode: path === ':memory:' || testFixtures, storage: 'sqlite', close: () => db.close() };
}
function seed(put) {
  const tenantId = 'demo-company';
  const depts = [{ id: 'company', name: '玄脑科技', parentId: '' }, { id: 'sales', name: '销售部', parentId: 'company' }, { id: 'sales-east', name: '华东销售组', parentId: 'sales' }, { id: 'finance', name: '财务部', parentId: 'company' }];
  depts.forEach(d => put('depts', { ...d, tenantId }));
  const staffFields = Object.fromEntries(FIELDS.map(f => [f, { read: ['email', 'cost', 'contacts'].includes(f) ? 'hidden' : f === 'phone' ? 'mask' : 'full', write: ['name', 'status', 'notes'].includes(f) }]));
  const managerFields = Object.fromEntries(FIELDS.map(f => [f, { read: f === 'cost' ? 'hidden' : 'full', write: !['cost', 'deptId', 'ownerId'].includes(f) }]));
  const policies = (scope, actions, fields) => Object.fromEntries(TYPES.map(t => [t, { scope, actions, fields, deptIds: [] }]));
  put('roles', { id: 'super', tenantId, name: '系统管理员', enabled: true, system: true, description: '管理角色、用户、授权和所有数据；内置角色不可修改', policies: policies('all', ['read', 'create', 'update', 'delete', 'export'], fullFields()) });
  put('roles', { id: 'manager', tenantId, name: '部门负责人', enabled: true, description: '本部门及下级部门；内部成本不可见', policies: policies('dept_tree', ['read', 'create', 'update', 'export'], managerFields) });
  put('roles', { id: 'staff', tenantId, name: '普通成员', enabled: true, description: '仅本人；电话脱敏，邮箱与成本隐藏', policies: policies('self', ['read', 'create', 'update'], staffFields) });
  const users = [{ id: 'u-vben', username: 'vben', realName: '系统管理员', deptId: 'company', roleIds: ['super'] }, { id: 'u-admin', username: 'admin', realName: '销售负责人', deptId: 'sales', roleIds: ['manager'] }, { id: 'u-jack', username: 'jack', realName: '销售成员 Jack', deptId: 'sales-east', roleIds: ['staff'] }, { id: 'u-finance', username: 'finance', realName: '财务成员', deptId: 'finance', roleIds: ['staff'] }];
  users.forEach(u => put('users', { ...u, tenantId, enabled: true, passwordHash: hashPassword(DEMO_PASSWORD) }));
  for (const [ti, type] of TYPES.entries()) {
    for (const [i, owner] of users.slice(1).entries()) {
      const id = `${type}-${i + 1}`;
      const prefixes = { project: '项目', customer: '客户', document: '文档' };
      put('resources', { id, tenantId, type, name: `${['销售平台', '华东业务', '年度财务'][i]} · ${prefixes[type]}`, status: 'active', deptId: owner.deptId, ownerId: owner.id, phone: `1380000000${i}`, email: `${owner.username}@example.com`, budget: 80000 + ti * 10000 + i * 5000, cost: 32000 + i * 1000, notes: '演示业务数据，可编辑；权限由后端实时校验。' });
    }
  }
  put('grants', { id: 'grant-example', tenantId, resourceId: 'document-3', subjectType: 'user', subjectId: 'u-jack', enabled: true, expiresAt: '', actions: ['read'], fields: Object.fromEntries(FIELDS.map(f => [f, { read: ['name', 'status', 'notes'].includes(f) ? 'full' : 'hidden', write: false }])) });
}

