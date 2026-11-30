import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { capture, saveProfile } from './profile.mjs';
const db = new MysqlDatabase(databaseConfig().mysql);
try {
  db.exec('START TRANSACTION READ ONLY');
  for (const table of ['users', 'roles', 'depts', 'resources', 'grants', 'employees', 'attendance', 'leaves', 'hr_records', 'attachments']) {
    for (const row of db.prepare(`SELECT doc FROM ${table}`).all()) capture(table, JSON.parse(row.doc));
  }
  db.exec('ROLLBACK');
  saveProfile('live');
} finally { db.close(); }
