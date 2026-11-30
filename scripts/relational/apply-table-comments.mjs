import assert from 'node:assert/strict';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { quote } from '../../apps/rbac-server/relational/store.mjs';
import comments from '../../apps/rbac-server/relational/table-comments.json' with { type: 'json' };

const config = databaseConfig().mysql;
assert.equal(config.database, 'vben_admin');
const db = new MysqlDatabase(config);
const read = () => db.prepare('SELECT TABLE_NAME AS name,TABLE_COMMENT AS comment FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE=\'BASE TABLE\'').all(config.database);
try {
  db.exec('SET SESSION lock_wait_timeout=5');
  const before = read();
  assert.deepEqual(before.map(t => t.name).sort(), Object.keys(comments).sort(), 'Table inventory changed');
  for (const table of before) {
    const comment = comments[table.name];
    assert(comment && comment.length <= 2048);
    if (table.comment !== comment) db.exec(`ALTER TABLE ${quote(table.name)} COMMENT='${comment.replaceAll('\\', '\\\\').replaceAll("'", "''")}'`);
  }
  const after = read();
  for (const table of after) assert.equal(table.comment, comments[table.name], table.name);
  console.log(JSON.stringify({ database: config.database, tables: after.length, verifiedComments: after.length, examples: after.filter(t => ['users', 'attachments', 'user_roles', 'fin_bill', 'payroll_batch_lines'].includes(t.name)) }));
} finally { db.close(); }
