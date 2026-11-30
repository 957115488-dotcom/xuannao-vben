import assert from 'node:assert/strict';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { quote, schema } from '../../apps/rbac-server/relational/store.mjs';
import { isSnowflake } from '../../apps/rbac-server/snowflake.mjs';
const config = { ...databaseConfig().mysql, idStrategy: 'legacy' };
const db = new MysqlDatabase(config);
try {
  const columns = db.prepare('SELECT TABLE_NAME AS tbl,COLUMN_NAME AS col,COLUMN_TYPE AS kind,COLUMN_KEY AS keycol,EXTRA AS extra,ORDINAL_POSITION AS position FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=?').all(config.database);
  assert(!columns.some(c => c.col === 'doc' || c.kind === 'json'));
  const serials = columns.filter(c => c.col === 'serial_no');
  assert.equal(serials.length, 0, 'Display row numbers must not be stored in the database');
  const keys = columns.filter(c => c.keycol === 'PRI');
  assert.equal(keys.length, 308);
  const ids = new Set();
  let businessRecords = 0;
  for (const key of keys) {
    assert.equal(key.kind, 'bigint unsigned', key.tbl);
    const rows = db.prepare(`SELECT ${quote(key.col)} AS id FROM ${quote(key.tbl)}`).all();
    if (schema.roots.some(r => r.table === key.tbl)) businessRecords += rows.length;
    for (const row of rows) {
      assert(isSnowflake(row.id), key.tbl);
      assert(!ids.has(row.id), 'Duplicate global primary key'); ids.add(row.id);
    }
  }
  const refs = db.prepare('SELECT TABLE_NAME AS tbl,CONSTRAINT_NAME AS name,COLUMN_NAME AS col,REFERENCED_TABLE_NAME AS parent,REFERENCED_COLUMN_NAME AS parentCol FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION').all(config.database);
  const groups = new Map();
  for (const ref of refs) {
    const name = ref.tbl + '.' + ref.name;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(ref);
  }
  assert.equal(groups.size, 397);
  for (const group of groups.values()) {
    const ref = group[0];
    const join = group.map(r => `a.${quote(r.col)}=b.${quote(r.parentCol)}`).join(' AND ');
    const nonNull = group.map(r => `a.${quote(r.col)} IS NOT NULL`).join(' AND ');
    const { n } = db.prepare(`SELECT COUNT(*) AS n FROM ${quote(ref.tbl)} a LEFT JOIN ${quote(ref.parent)} b ON ${join} WHERE ${nonNull} AND b.${quote(ref.parentCol)} IS NULL`).get();
    assert.equal(n, 0, ref.tbl + '.' + ref.name);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=?').get(config.database).n, 6);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? AND CONSTRAINT_TYPE='CHECK' AND CONSTRAINT_NAME LIKE 'sf\\_%'").get(config.database).n, 308);
  assert.deepEqual(db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get(), { version: schema.version, fingerprint: schema.fingerprint });
  console.log(JSON.stringify({ database: config.database, tables: keys.length, serialNumberColumns: serials.length, uniqueSnowflakeKeys: ids.size, businessRecords, foreignKeys: groups.size, orphanForeignKeys: 0, primaryKeyChecks: 308, historicalGuards: 6 }));
} finally { db.close(); }
