import { MysqlDatabase } from './database.mjs';
import { relationalStore } from '../relational/store.mjs';

const tables = ['users', 'roles', 'depts', 'resources', 'grants', 'employees', 'attendance', 'leaves', 'hr_records', 'attachments'];
export function openMysqlStore(config) {
  const db = new MysqlDatabase(config);
  if (config.layout === 'relational') {
    try { return relationalStore(db); } catch (error) { db.close(); throw error; }
  }
  const checkedTable = (table) => {
    if (!tables.includes(table)) throw new Error('Invalid table');
    return table;
  };
  const load = () => Object.fromEntries(tables.map((table) => [table,
    db.prepare(`SELECT doc FROM ${table}`).all().map((row) => JSON.parse(row.doc)),
  ]));
  const put = (table, value) => db.prepare(
    `INSERT INTO ${checkedTable(table)}(id,doc) VALUES (?,?) ON DUPLICATE KEY UPDATE doc=VALUES(doc)`,
  ).run(value.id, JSON.stringify(value));
  const remove = (table, id) => db.prepare(`DELETE FROM ${checkedTable(table)} WHERE id=?`).run(id);
  const audit = (user, action, target, detail = '') => db.prepare(
    'INSERT INTO audit(time,tenantId,actor,action,target,detail) VALUES (?,?,?,?,?,?)',
  ).run(new Date().toISOString(), user.tenantId, user.username, action, target, detail);
  let inTransaction = false;
  const transaction = (operation) => {
    if (inTransaction) throw new Error('Nested MySQL transaction is not supported');
    db.exec('START TRANSACTION'); inTransaction = true;
    try {
      const result = operation();
      if (result?.then) throw new Error('Store transactions must be synchronous');
      db.exec('COMMIT'); return result;
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* A failed connection rolls back on disconnect. */ }
      throw error;
    } finally { inTransaction = false; }
  };
  try {
    // Fail closed: a missing schema or empty users table must not silently seed a new site.
    load();
    for (const table of ['sessions', 'login_attempts', 'audit', 'module_migrations'])
      db.prepare(`SELECT * FROM ${table} LIMIT 0`).all();
    if (!db.prepare('SELECT id FROM users LIMIT 1').get())
      throw new Error('MySQL has no users; import the existing site data first');
  } catch (error) { db.close(); throw error; }
  return { db, load, put, remove, audit, transaction, storage: 'mysql', close: () => db.close() };
}
