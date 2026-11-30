// One-time correction of the database name. The user requested replacing the
// old vben_admin tables without backing them up. The current relational source
// remains intact until the target has been fully verified and activated.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { quote } from '../../apps/rbac-server/relational/store.mjs';

const config = databaseConfig().mysql;
assert.equal(config.database, 'vben_admin_relational_v1');
assert.equal(config.layout, 'relational');
const source = new MysqlDatabase(config);
const target = new MysqlDatabase({ ...config, database: 'vben_admin' });
function digest(rows) {
  const lines = rows.map(row => JSON.stringify(Object.fromEntries(Object.keys(row).sort().map(key => [key, row[key]])))).sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}
try {
  assert(target.prepare('SHOW COLUMNS FROM users').all().some(c => c.Field === 'doc'), 'Target is not the expected legacy database; stop without replacing anything');
  const names = source.prepare('SHOW TABLES').all().map(r => Object.values(r)[0]);
  assert.equal(names.length, 307);
  const legacyNames = target.prepare('SHOW TABLES').all().map(r => Object.values(r)[0]);
  assert.equal(legacyNames.length, 15);
  const triggers = source.prepare('SELECT TRIGGER_NAME AS name,EVENT_OBJECT_TABLE AS tbl,ACTION_TIMING AS timing,EVENT_MANIPULATION AS event,ACTION_STATEMENT AS statement FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=?').all(config.database);
  const definitions = new Map(names.map(name => [name, source.prepare(`SHOW CREATE TABLE ${quote(name)}`).get()['Create Table']]));
  source.exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
  const rows = new Map(names.map(name => [name, source.prepare(`SELECT * FROM ${quote(name)}`).all()]));
  source.exec('COMMIT');
  console.log(`Captured current relational data in memory: ${names.length} tables. Replacing legacy tables without a backup as requested.`);

  target.exec('SET FOREIGN_KEY_CHECKS=0');
  target.exec(`DROP TABLE ${legacyNames.map(quote).join(',')}`);
  for (const name of names) target.exec(definitions.get(name).replaceAll(quote(config.database) + '.', quote('vben_admin') + '.'));
  target.exec('START TRANSACTION');
  try {
    for (const name of names) {
      const records = rows.get(name);
      if (!records.length) continue;
      const columns = Object.keys(records[0]);
      for (let start = 0; start < records.length; start += 100) {
        const batch = records.slice(start, start + 100);
        target.prepare(`INSERT INTO ${quote(name)} (${columns.map(quote).join(',')}) VALUES ${batch.map(() => '(' + columns.map(() => '?').join(',') + ')').join(',')}`).run(...batch.flatMap(row => columns.map(col => row[col])));
      }
    }
    target.exec('COMMIT');
  } catch (error) { target.exec('ROLLBACK'); throw error; }
  target.exec('SET FOREIGN_KEY_CHECKS=1');
  for (const trigger of triggers) target.exec(`CREATE TRIGGER ${quote(trigger.name)} ${trigger.timing} ${trigger.event} ON ${quote(trigger.tbl)} FOR EACH ROW ${trigger.statement.replaceAll(quote(config.database) + '.', quote('vben_admin') + '.')}`);

  const verified = [];
  for (const name of names) {
    const copied = target.prepare(`SELECT * FROM ${quote(name)}`).all();
    const checksum = digest(rows.get(name));
    assert.equal(copied.length, rows.get(name).length, name + ': count mismatch');
    assert.equal(digest(copied), checksum, name + ': content mismatch');
    verified.push({ table: name, rows: copied.length, checksum });
  }
  // Explicitly check every FK because enabling FOREIGN_KEY_CHECKS alone does
  // not retroactively validate rows loaded while checks were disabled.
  const references = target.prepare('SELECT TABLE_NAME AS tbl,CONSTRAINT_NAME AS name,COLUMN_NAME AS col,REFERENCED_TABLE_SCHEMA AS db,REFERENCED_TABLE_NAME AS parent,REFERENCED_COLUMN_NAME AS parentCol FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION').all('vben_admin');
  const groups = new Map();
  for (const ref of references) { assert.equal(ref.db, 'vben_admin'); const key = ref.tbl + '/' + ref.name; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(ref); }
  for (const group of groups.values()) {
    const ref = group[0];
    const join = group.map(r => `a.${quote(r.col)}=b.${quote(r.parentCol)}`).join(' AND ');
    const present = group.map(r => `a.${quote(r.col)} IS NOT NULL`).join(' AND ');
    const missing = target.prepare(`SELECT COUNT(*) AS count FROM ${quote(ref.tbl)} a LEFT JOIN ${quote(ref.parent)} b ON ${join} WHERE ${present} AND b.${quote(ref.parentCol)} IS NULL`).get().count;
    assert.equal(missing, 0, ref.tbl + '/' + ref.name + ': broken FK');
  }
  const report = { database: 'vben_admin', tables: verified.length, rows: verified.reduce((sum, t) => sum + t.rows, 0), foreignKeys: groups.size, triggers: triggers.length, verified };
  mkdirSync('.rbac-runtime/relational-cutover', { recursive: true });
  writeFileSync('.rbac-runtime/relational-cutover/vben-admin-verification.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, verified: undefined }));
} finally { source.close(); target.close(); }
