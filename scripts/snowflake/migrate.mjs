import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { schema, quote } from '../../apps/rbac-server/relational/store.mjs';
import { nextId, isSnowflake } from '../../apps/rbac-server/snowflake.mjs';

const database = process.argv[2];
assert(database === 'vben_admin' || /^vben_admin_relational_stage\d+$/.test(database));
assert.equal(schema.version, 2);
const db = new MysqlDatabase({ ...databaseConfig().mysql, database, idStrategy: 'legacy' });
const output = '.rbac-runtime/snowflake/' + database;
mkdirSync(output, { recursive: true });
const rootNames = new Set(schema.roots.map(r => r.table));
const keyOf = row => JSON.stringify(row);
const hash = rows => createHash('sha256').update(rows.map(r => JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a], [b]) => a.localeCompare(b))))).sort().join('\n')).digest('hex');
try {
  assert.equal(db.prepare('SELECT version FROM relational_schema WHERE id=1').get()?.version, 1, 'Only version 1 may be migrated');
  const names = db.prepare('SHOW TABLES').all().map(r => Object.values(r)[0]);
  assert.equal(names.length, 307);
  const columns = db.prepare('SELECT TABLE_NAME AS tbl,COLUMN_NAME AS col,COLUMN_TYPE AS type,COLUMN_KEY AS keycol FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? ORDER BY ORDINAL_POSITION').all(database);
  const refs = db.prepare('SELECT TABLE_NAME AS tbl,CONSTRAINT_NAME AS name,COLUMN_NAME AS col,REFERENCED_TABLE_NAME AS parent,REFERENCED_COLUMN_NAME AS parentCol FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION').all(database);
  const triggers = db.prepare('SELECT TRIGGER_NAME AS name,EVENT_OBJECT_TABLE AS tbl,ACTION_TIMING AS timing,EVENT_MANIPULATION AS event,ACTION_STATEMENT AS statement FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=?').all(database);
  const ddl = names.map(name => ({ name, sql: db.prepare(`SHOW CREATE TABLE ${quote(name)}`).get()['Create Table'] }));
  writeFileSync(output + '/original-schema.json', JSON.stringify({ ddl, triggers }, null, 2));
  db.exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
  const original = new Map(names.map(name => [name, db.prepare(`SELECT * FROM ${quote(name)}`).all()]));
  db.exec('COMMIT');
  const primary = new Map(names.map(name => [name, columns.filter(c => c.tbl === name && c.keycol === 'PRI').map(c => c.col)]));
  const maps = new Map(), rootIds = new Map(), aliases = new Map();
  for (const name of names) {
    const map = new Map(); maps.set(name, map);
    for (const row of original.get(name)) {
      const id = nextId(); map.set(keyOf(primary.get(name).map(c => row[c])), id);
      if (rootNames.has(name)) {
        assert(!rootIds.has(row.id), 'Ambiguous original business ID');
        rootIds.set(row.id, id);
      }
    }
  }
  const virtual = new Map();
  function resolve(target, old) {
    if (old === null || old === '') return null;
    const mapped = maps.get(target)?.get(keyOf([old]));
    if (mapped) return mapped;
    const key = target + ':' + old;
    if (!virtual.has(key)) virtual.set(key, nextId());
    return virtual.get(key);
  }
  const ordered = [...rootIds].sort(([a], [b]) => b.length - a.length);
  function embedded(text) {
    let value = text;
    for (const [old, id] of ordered) {
      if (old === text) continue;
      const escaped = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      value = value.replace(new RegExp('(^|[:/#?=&])' + escaped + '(?=$|[:/#?=&])', 'g'), (_, prefix) => prefix + id);
    }
    return value;
  }
  for (const name of rootNames) for (const row of original.get(name)) {
    const id = rootIds.get(row.id);
    for (const key of new Set([row.id, embedded(row.id)])) {
      assert(!aliases.has(key) || aliases.get(key) === id, 'Conflicting idempotency key'); aliases.set(key, id);
    }
  }
  const relation = new Map(refs.filter(r => r.parentCol !== 'tenant_id').map(r => [r.tbl + '.' + r.col, r.parent]));
  relation.set('attendance.owner_id', 'users'); relation.set('leave_requests.owner_id', 'users'); relation.set('oa_recruitment.dept_id', 'departments'); relation.set('sessions.userId', 'users');
  const transformed = new Map();
  const bigColumns = new Map(names.map(name => [name, new Set()]));
  for (const [name, records] of original) {
    const next = records.map(old => {
      const row = { ...old };
      for (const [column, value] of Object.entries(old)) {
        if (primary.get(name).includes(column) || column === 'tenant_id' || column === 'tenantId' || column === 'file_id' || column === 'request_id') continue;
        const target = relation.get(name + '.' + column);
        if (target) { row[column] = resolve(target, value); bigColumns.get(name).add(column); continue; }
        const key = column.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
        if (typeof value === 'string' && (key === 'id' || key.endsWith('_id') || ['department', 'target', 'subject', 'source_key'].includes(key)))
          row[column] = rootIds.get(value) || embedded(value);
      }
      const id = maps.get(name).get(keyOf(primary.get(name).map(c => old[c])));
      const descriptor = schema.tables.find(t => t.name === name);
      if (descriptor) {
        const column = descriptor.parent ? 'row_key' : 'id'; row[column] = id; bigColumns.get(name).add(column);
        if (name === 'roles') row.code = old.id;
      } else if (name === 'module_migrations') { delete row.id; row.migration_key = old.id; row.id = id; }
      else if (['sessions', 'login_attempts', 'migration_reference_issues'].includes(name)) row.id = id;
      else { row.id = id; if (['relational_schema', 'storage_revision'].includes(name)) row.singleton_key = 1; }
      if (name === 'migration_reference_issues') {
        row.record_id = maps.get(old.table_name).get(keyOf([old.record_id]));
        row.missing_id = resolve(old.target_table, old.missing_id);
        row.missing_legacy_key = old.missing_id;
        bigColumns.get(name).add('record_id'); bigColumns.get(name).add('missing_id');
      }
      if (name === 'relational_schema') { row.version = 2; row.fingerprint = schema.fingerprint; }
      bigColumns.get(name).add(descriptor?.parent ? 'row_key' : 'id');
      return row;
    });
    transformed.set(name, next);
  }
  // Empty tables still need their primary/foreign column types migrated.
  for (const table of schema.tables) {
    bigColumns.get(table.name).add(table.parent ? 'row_key' : 'id');
    if (table.parent) bigColumns.get(table.name).add('parent_key');
    for (const field of table.fields) if (field.sql === 'BIGINT UNSIGNED') bigColumns.get(table.name).add(field.column);
  }
  for (const name of ['sessions', 'login_attempts', 'module_migrations', 'audit', 'data_dictionary_items', 'relational_schema', 'storage_revision', 'migration_reference_issues']) bigColumns.get(name).add('id');
  bigColumns.get('sessions').add('userId');
  for (const [name, records] of transformed) for (const row of records)
    for (const col of bigColumns.get(name)) assert(row[col] === null || isSnowflake(row[col]), `Non-Snowflake value in ${name}.${col}`);
  const registry = [...aliases].map(([business_key, record_id]) => ({ id: nextId(), business_key, record_id }));
  writeFileSync(output + '/id-mapping.json', JSON.stringify({ tables: Object.fromEntries([...maps].map(([name, map]) => [name, Object.fromEntries(map)])), virtual: Object.fromEntries(virtual), aliases: Object.fromEntries(aliases) }));
  console.log('Mapping preflight passed for', names.length, 'tables');

  for (const t of triggers) db.exec(`DROP TRIGGER ${quote(t.name)}`);
  const constraints = ddl.flatMap(table => table.sql.split('\n').filter(line => /CONSTRAINT .* FOREIGN KEY/.test(line)).map(line => ({ table: table.name, sql: line.trim().replace(/,$/, ''), name: /CONSTRAINT `([^`]+)`/.exec(line)[1] })));
  for (const constraint of constraints) db.exec(`ALTER TABLE ${quote(constraint.table)} DROP FOREIGN KEY ${quote(constraint.name)}`);
  console.log('Foreign keys suspended for the offline migration');
  db.exec('ALTER TABLE roles ADD COLUMN code VARCHAR(191) NULL, ADD UNIQUE KEY (tenant_id,code)');
  for (const name of ['relational_schema', 'storage_revision']) db.exec(`ALTER TABLE ${quote(name)} MODIFY id BIGINT UNSIGNED NOT NULL, ADD COLUMN singleton_key TINYINT NOT NULL DEFAULT 1, ADD UNIQUE KEY (singleton_key)`);
  db.exec('ALTER TABLE audit MODIFY id BIGINT UNSIGNED NOT NULL');
  db.exec('ALTER TABLE module_migrations CHANGE id migration_key VARCHAR(255) NOT NULL, ADD COLUMN id BIGINT UNSIGNED NULL');
  for (const name of ['sessions', 'login_attempts', 'migration_reference_issues']) db.exec(`ALTER TABLE ${quote(name)} ADD COLUMN id BIGINT UNSIGNED NULL`);
  db.exec('ALTER TABLE migration_reference_issues ADD COLUMN missing_legacy_key VARCHAR(191) NULL');
  db.exec('CREATE TABLE record_keys (id BIGINT UNSIGNED NOT NULL PRIMARY KEY,business_key VARCHAR(512) NOT NULL UNIQUE,record_id BIGINT UNSIGNED NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin');
  db.exec('START TRANSACTION');
  try {
    for (const name of names) {
      const originals = original.get(name), rows = transformed.get(name);
      for (let index = 0; index < rows.length; index++) {
        const row = rows[index], old = originals[index];
        const changed = Object.keys(row).filter(k => row[k] !== old[k]);
        if (!changed.length) continue;
        const keys = primary.get(name).map(k => name === 'module_migrations' && k === 'id' ? 'migration_key' : k);
        db.prepare(`UPDATE ${quote(name)} SET ${changed.map(c => quote(c) + '=?').join(',')} WHERE ${keys.map(c => quote(c) + '=?').join(' AND ')}`).run(...changed.map(c => row[c]), ...primary.get(name).map(c => old[c]));
      }
    }
    for (const row of registry) db.prepare('INSERT INTO record_keys(id,business_key,record_id) VALUES (?,?,?)').run(row.id, row.business_key, row.record_id);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  console.log('All identifiers and references updated atomically');
  const replacementKeys = { sessions: ['token'], login_attempts: ['key'], module_migrations: ['migration_key'], migration_reference_issues: ['table_name', 'record_id', 'column_name'] };
  for (const [name, keys] of Object.entries(replacementKeys)) db.exec(`ALTER TABLE ${quote(name)} DROP PRIMARY KEY, MODIFY id BIGINT UNSIGNED NOT NULL, ADD PRIMARY KEY (id), ADD UNIQUE KEY (${keys.map(quote).join(',')})`);
  for (const [name, cols] of bigColumns) {
    const parts = [...cols].map(col => {
      const isPrimary = col === 'id' && !schema.tables.find(t => t.name === name)?.parent || col === 'row_key';
      return `MODIFY ${quote(col)} BIGINT UNSIGNED ${isPrimary || col === 'parent_key' ? 'NOT NULL' : 'NULL'}`;
    });
    const pk = schema.tables.find(t => t.name === name)?.parent ? 'row_key' : 'id';
    parts.push(`ADD CONSTRAINT sf_${createHash('sha256').update(name).digest('hex').slice(0, 24)} CHECK (${quote(pk)} >= 10000000000000000 AND ${quote(pk)} <= 9223372036854775807)`);
    if (parts.length) db.exec(`ALTER TABLE ${quote(name)} ${parts.join(',')}`);
  }
  db.exec('ALTER TABLE record_keys ADD CONSTRAINT sf_record_keys CHECK (id >= 10000000000000000 AND id <= 9223372036854775807)');
  for (const constraint of constraints) db.exec(`ALTER TABLE ${quote(constraint.table)} ADD ${constraint.sql}`);
  for (const trigger of triggers) db.exec(`CREATE TRIGGER ${quote(trigger.name)} ${trigger.timing} ${trigger.event} ON ${quote(trigger.tbl)} FOR EACH ROW ${trigger.statement}`);
  console.log('BIGINT columns, foreign keys and historical reference guards restored');
  const verified = [];
  for (const name of [...names, 'record_keys']) {
    const expected = name === 'record_keys' ? registry : transformed.get(name);
    const actual = db.prepare(`SELECT * FROM ${quote(name)}`).all();
    assert.equal(actual.length, expected.length, name + ' count');
    assert.equal(hash(actual), hash(expected), name + ' field content');
    const pk = schema.tables.find(t => t.name === name)?.parent ? 'row_key' : 'id';
    assert(actual.every(row => isSnowflake(row[pk])), name + ' primary key format');
    verified.push({ name, rows: actual.length, checksum: hash(actual) });
  }
  if (database === 'vben_admin') {
    const directory = 'apps/rbac-server/data/material-files';
    for (const file of readdirSync(directory).filter(f => f.endsWith('.json'))) {
      const path = directory + '/' + file;
      const meta = JSON.parse(readFileSync(path, 'utf8'));
      if (rootIds.has(meta.uploaderId)) { meta.uploaderId = rootIds.get(meta.uploaderId); writeFileSync(path + '.tmp', JSON.stringify(meta)); renameSync(path + '.tmp', path); }
    }
  }
  writeFileSync(output + '/verification.json', JSON.stringify({ database, tables: verified.length, rows: verified.reduce((n, t) => n + t.rows, 0), foreignKeys: constraints.length, triggers: triggers.length, verified }, null, 2));
  console.log(JSON.stringify({ database, tables: verified.length, primaryKeys: 'all Snowflake BIGINT', foreignKeys: constraints.length, triggers: triggers.length }));
} finally { db.close(); }
