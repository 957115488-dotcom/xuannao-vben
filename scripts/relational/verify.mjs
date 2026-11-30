import { readFileSync, writeFileSync } from 'node:fs';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { relationalStore } from '../../apps/rbac-server/relational/store.mjs';
const targetName = process.argv[2];
if (!/^vben_admin_relational_[a-z0-9_]+$/.test(targetName)) throw new Error('Invalid target');
const directory = '.rbac-runtime/relational-backups/' + targetName;
const snapshot = JSON.parse(readFileSync(directory + '/source-snapshot.json')).tables;
const db = new MysqlDatabase({ ...databaseConfig().mysql, database: targetName });
const store = relationalStore(db);
function canonical(source, doc) {
  const writes = [];
  const dry = relationalStore({ exec() {}, prepare(sql) { return { run(...values) { if (sql.startsWith('INSERT INTO')) writes.push({ sql, values }); } }; } }, { initialize: true });
  dry.put(source, doc);
  return writes.sort((a, b) => (a.sql + String(a.values[0])).localeCompare(b.sql + String(b.values[0])));
}
try {
  const loaded = store.load(), failures = [];
  let records = 0;
  for (const [source, docs] of Object.entries(loaded)) {
    const originals = snapshot[source];
    if (docs.length !== originals.length) failures.push(source + ': count mismatch');
    for (const row of originals) {
      const before = canonical(source, JSON.parse(row.doc));
      const after = canonical(source, docs.find(d => d.id === row.id));
      if (JSON.stringify(before) !== JSON.stringify(after)) failures.push(source + '/' + row.id);
      records++;
    }
  }
  const report = { targetName, records, failures };
  writeFileSync(directory + '/post-start-verification.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, failures: failures.slice(0, 10), failureCount: failures.length }));
  if (failures.length) process.exitCode = 1;
} finally { db.close(); }
