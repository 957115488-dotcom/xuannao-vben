import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { relationalStore, quote, schema } from '../../apps/rbac-server/relational/store.mjs';
import { installReferences } from '../../apps/rbac-server/relational/foreign-keys.mjs';

const config = databaseConfig().mysql;
const targetName = process.argv[2];
if (!targetName || !/^vben_admin_relational_[a-z0-9_]+$/.test(targetName) || targetName === config.database)
  throw new Error('Supply a new vben_admin_relational_* database name; source is never modified');
const source = new MysqlDatabase(config);
let target;
const snapshot = {};
try {
  if (!source.prepare('SHOW COLUMNS FROM users').all().some(column => column.Field === 'doc'))
    throw new Error('This migration requires the legacy id/doc source database. Select it explicitly with MYSQL_DATABASE; never re-import an already migrated database.');
  source.exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
  for (const entry of source.prepare('SHOW TABLES').all()) {
    const name = Object.values(entry)[0];
    snapshot[name] = source.prepare(`SELECT * FROM ${quote(name)}`).all();
  }
  source.exec('COMMIT');
  const directory = resolve('.rbac-runtime/relational-backups', targetName);
  mkdirSync(directory, { recursive: true });
  writeFileSync(resolve(directory, 'source-snapshot.json'), JSON.stringify({ database: config.database, capturedAt: new Date().toISOString(), tables: snapshot }));
  source.exec(`CREATE DATABASE ${quote(targetName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin`);
  target = new MysqlDatabase({ ...config, database: targetName });
  for (const sql of readFileSync('apps/rbac-server/relational/schema.sql', 'utf8').replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) target.exec(sql);
  const store = relationalStore(target);
  let count = 0;
  store.transaction(() => {
    for (const [table, rows] of Object.entries(snapshot)) {
      if (rows[0] && Object.hasOwn(rows[0], 'doc') || schema.roots.some(r => r.source === table)) {
        for (const row of rows) { store.put(table, JSON.parse(row.doc)); count++; }
      } else {
        for (const row of rows) {
          const keys = Object.keys(row);
          target.prepare(`INSERT INTO ${quote(table)} (${keys.map(quote).join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...keys.map(k => row[k]));
        }
      }
    }
  });
  // Compare a canonical relational encoding before and after reload. This checks
  // every scalar and nested item, including array ordering and permission maps.
  function canonical(collection, doc) {
    const writes = [];
    const dry = relationalStore({ exec() {}, prepare(sql) { return { run(...values) { if (sql.startsWith('INSERT INTO')) writes.push({ sql, values }); } }; } }, { initialize: true });
    dry.put(collection, doc);
    return writes.sort((a, b) => (a.sql + String(a.values[0])).localeCompare(b.sql + String(b.values[0])));
  }
  const loaded = store.load();
  const failures = [];
  for (const [collection, docs] of Object.entries(loaded)) {
    const originals = snapshot[collection] || [];
    if (originals.length !== docs.length) failures.push(`${collection}: count ${originals.length} != ${docs.length}`);
    const indexed = new Map(docs.map(doc => [doc.id, doc]));
    for (const row of originals) {
      const before = canonical(collection, JSON.parse(row.doc));
      const after = canonical(collection, indexed.get(row.id));
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        const first = before.findIndex((write, i) => JSON.stringify(write) !== JSON.stringify(after[i]));
        failures.push(`${collection}/${row.id}: canonical mismatch at ${before[first]?.sql.split(' ')[2]}`);
      }
    }
  }
  const references = failures.length ? null : installReferences(target);
  writeFileSync(resolve(directory, 'verification.json'), JSON.stringify({ targetName, records: count, tables: schema.tables.length, failures, references }, null, 2));
  console.log(JSON.stringify({ targetName, records: count, tables: schema.tables.length, failures: failures.slice(0, 15), failureCount: failures.length, references }));
  if (failures.length) process.exitCode = 1;
} finally { target?.close(); source.close(); }
