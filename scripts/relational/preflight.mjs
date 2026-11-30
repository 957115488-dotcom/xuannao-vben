import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { relationalStore } from '../../apps/rbac-server/relational/store.mjs';
const source = new MysqlDatabase(databaseConfig().mysql);
const dry = relationalStore({ exec() {}, prepare() { return { run() {} }; } }, { initialize: true });
let records = 0, failures = 0;
try {
  for (const table of ['users', 'roles', 'depts', 'resources', 'grants', 'employees', 'attendance', 'leaves', 'hr_records', 'attachments']) {
    for (const row of source.prepare(`SELECT doc FROM ${table}`).all()) {
      const doc = JSON.parse(row.doc);
      try { dry.put(table, doc); records++; }
      catch (error) { console.error(table, doc.type || '', error.message); failures++; }
    }
  }
} finally { source.close(); }
console.log({ records, failures });
if (failures) process.exitCode = 1;
