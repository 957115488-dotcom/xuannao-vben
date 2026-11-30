import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { quote } from '../../apps/rbac-server/relational/store.mjs';
const database = process.argv[2];
assert.match(database, /^vben_admin_relational_stage\d+$/);
const config = { ...databaseConfig().mysql, idStrategy: 'legacy' };
assert.notEqual(config.database, database);
const admin = new MysqlDatabase(config);
let db;
try {
  admin.exec(`CREATE DATABASE ${quote(database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin`);
  db = new MysqlDatabase({ ...config, database });
  const sql = readFileSync('apps/rbac-server/mysql/schema.sql', 'utf8').replace(/^--.*$/gm, '');
  for (const statement of sql.split(';').map(s => s.trim()).filter(Boolean)) db.exec(statement);
  const keys = db.prepare("SELECT COLUMN_TYPE AS kind FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND COLUMN_KEY='PRI'").all(database);
  assert.equal(keys.length, 308);
  assert(keys.every(k => k.kind === 'bigint unsigned'));
  assert.equal(db.prepare('SELECT version FROM relational_schema WHERE singleton_key=1').get().version, 2);
  console.log({ database, tables: keys.length, schema: 'fresh installation passed' });
} finally { db?.close(); admin.close(); }
