import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { SCOPES } from '../../apps/rbac-server/engine.mjs';

// Constraint-only migration: the relational column layout/fingerprint is unchanged.
// One atomic ALTER replaces the old check; no permission rows are rewritten.
const config = databaseConfig();
if (config.storage === 'mysql' && config.mysql.layout === 'relational') {
  const db = new MysqlDatabase(config.mysql);
  const lock = 'permission-scopes:' + config.mysql.database;
  try {
    if (Number(db.prepare('SELECT GET_LOCK(?,10) AS acquired').get(lock).acquired) !== 1) throw Error('Permission migration is busy');
    const checks = db.prepare(`SELECT tc.CONSTRAINT_NAME AS name, cc.CHECK_CLAUSE AS clause
      FROM information_schema.TABLE_CONSTRAINTS tc
      JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME
      WHERE tc.TABLE_SCHEMA=? AND tc.TABLE_NAME='role_permissions' AND tc.CONSTRAINT_TYPE='CHECK'`).all(config.mysql.database);
    const scopeChecks = checks.filter(c => /\bscope\b/i.test(c.clause));
    if (scopeChecks.length !== 1) throw Error('Expected exactly one permission scope check');
    const clause = scopeChecks[0].clause.replaceAll("\\'", "'");
    const installed = [...clause.matchAll(/'([^']+)'/g)].map(m => m[1]);
    if (installed.some(s => !SCOPES.includes(s))) throw Error('Unknown installed scope; review migration first');
    if (SCOPES.some(s => !installed.includes(s))) {
      const quote = name => '`' + name.replaceAll('`', '``') + '`';
      db.exec(`ALTER TABLE role_permissions DROP CHECK ${quote(scopeChecks[0].name)}, ADD CONSTRAINT role_permissions_scope_check CHECK (scope IN (${SCOPES.map(s => "'" + s + "'").join(',')}))`);
    }
    console.log('Permission scope constraint is current');
  } finally {
    try { db.prepare('SELECT RELEASE_LOCK(?)').get(lock); } finally { db.close(); }
  }
}
