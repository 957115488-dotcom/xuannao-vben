import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
const schema = JSON.parse(readFileSync('.rbac-runtime/snowflake/schema-v1.json'));
assert.equal(schema.version, 1);
const db = new MysqlDatabase({ ...databaseConfig().mysql, idStrategy: 'legacy' });
try {
  const references = db.prepare('SELECT TABLE_NAME AS tbl,COLUMN_NAME AS col FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND REFERENCED_TABLE_NAME IS NOT NULL').all(databaseConfig().mysql.database);
  for (const ref of [...references, { tbl: 'attendance', col: 'owner_id' }, { tbl: 'leave_requests', col: 'owner_id' }, { tbl: 'oa_recruitment', col: 'dept_id' }]) {
    if (ref.col === 'tenant_id') continue;
    const field = schema.tables.find(t => t.name === ref.tbl)?.fields.find(f => f.column === ref.col);
    if (field) field.sql = 'BIGINT UNSIGNED';
  }
  schema.tables.find(t => t.name === 'roles').fields.push({ name: 'code', column: 'code', kind: 'string', sql: 'VARCHAR(191)' });
  schema.version = 2; schema.idStrategy = 'snowflake'; delete schema.fingerprint;
  schema.fingerprint = createHash('sha256').update(JSON.stringify(schema)).digest('hex');
  writeFileSync('apps/rbac-server/relational/schema.json', JSON.stringify(schema, null, 2) + '\n');
  console.log({ version: schema.version, idStrategy: schema.idStrategy });
} finally { db.close(); }
