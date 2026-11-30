import assert from 'node:assert/strict';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { quote } from '../../apps/rbac-server/relational/store.mjs';
const config = { ...databaseConfig().mysql, idStrategy: 'legacy' };
const name = process.argv[2];
assert.match(name, /^vben_admin_relational_stage\d+$/);
assert.notEqual(name, config.database);
const source = new MysqlDatabase(config);
let target;
try {
  const names = source.prepare('SHOW TABLES').all().map(row => Object.values(row)[0]);
  const ddl = names.map(table => source.prepare(`SHOW CREATE TABLE ${quote(table)}`).get()['Create Table']);
  const triggers = source.prepare('SELECT TRIGGER_NAME AS name,EVENT_OBJECT_TABLE AS tbl,ACTION_TIMING AS timing,EVENT_MANIPULATION AS event,ACTION_STATEMENT AS statement FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=?').all(config.database);
  source.exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
  const rows = names.map(table => source.prepare(`SELECT * FROM ${quote(table)}`).all());
  source.exec('COMMIT');
  source.exec(`CREATE DATABASE ${quote(name)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin`);
  target = new MysqlDatabase({ ...config, database: name });
  target.exec('SET FOREIGN_KEY_CHECKS=0');
  for (const statement of ddl) target.exec(statement);
  target.exec('START TRANSACTION');
  rows.forEach((records, index) => {
    if (!records.length) return;
    const keys = Object.keys(records[0]);
    for (let start = 0; start < records.length; start += 100) {
      const chunk = records.slice(start, start + 100);
      target.prepare(`INSERT INTO ${quote(names[index])} (${keys.map(quote).join(',')}) VALUES ${chunk.map(() => '(' + keys.map(() => '?').join(',') + ')').join(',')}`).run(...chunk.flatMap(row => keys.map(key => row[key])));
    }
  });
  target.exec('COMMIT'); target.exec('SET FOREIGN_KEY_CHECKS=1');
  for (const trigger of triggers) target.exec(`CREATE TRIGGER ${quote(trigger.name)} ${trigger.timing} ${trigger.event} ON ${quote(trigger.tbl)} FOR EACH ROW ${trigger.statement}`);
  console.log({ testDatabase: name, tables: names.length });
} finally { target?.close(); source.close(); }
