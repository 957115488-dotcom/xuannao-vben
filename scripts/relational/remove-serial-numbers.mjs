import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { quote } from '../../apps/rbac-server/relational/store.mjs';

const database = process.argv[2];
assert(database === 'vben_admin' || /^vben_admin_relational_stage\d+$/.test(database));
const db = new MysqlDatabase({ ...databaseConfig().mysql, database });
const digest = rows => createHash('sha256').update(rows.map(row => JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'serial_no').sort(([a], [b]) => a.localeCompare(b))))).sort().join('\n')).digest('hex');
try {
  db.exec('SET SESSION lock_wait_timeout=5');
  const columns = db.prepare("SELECT TABLE_NAME AS tbl,COLUMN_TYPE AS kind,COLUMN_COMMENT AS comment,EXTRA AS extra,COLUMN_KEY AS keycol FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND COLUMN_NAME='serial_no'").all(database);
  for (const c of columns) {
    assert.equal(c.kind, 'bigint unsigned'); assert.equal(c.comment, '序号（表内自增）');
    assert.equal(c.keycol, 'UNI'); assert(c.extra.includes('auto_increment'));
  }
  for (const c of columns) {
    const before = db.prepare(`SELECT * FROM ${quote(c.tbl)}`).all();
    db.exec(`ALTER TABLE ${quote(c.tbl)} DROP COLUMN serial_no`);
    const after = db.prepare(`SELECT * FROM ${quote(c.tbl)}`).all();
    assert.equal(after.length, before.length, c.tbl);
    assert.equal(digest(after), digest(before), c.tbl + ' business data');
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND COLUMN_NAME='serial_no'").get(database).n, 0);
  console.log(JSON.stringify({database, removed: columns.length, businessDataVerified: true}));
} finally { db.close(); }
