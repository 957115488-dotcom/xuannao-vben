// Creates a separate database. Never deletes, truncates or updates the source.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { relationalStore, quote } from '../../apps/rbac-server/relational/store.mjs';

const mode = process.argv[2], targetName = process.argv[3];
if (!['clone', 'clean'].includes(mode) || !/^vben_admin_relational_[a-z0-9_]+$/.test(targetName || ''))
  throw new Error('Usage: node scripts/maintenance/prepare-site.mjs clone|clean vben_admin_relational_NAME');
const config = databaseConfig().mysql;
if (targetName === config.database) throw new Error('Target must be a new database');
const source = new MysqlDatabase(config);
let target;
try {
  const directory = resolve('.rbac-runtime/site-backups', targetName);
  mkdirSync(directory, { recursive: true });
  const physical = {};
  source.exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
  try {
    for (const row of source.prepare('SHOW TABLES').all()) {
      const name = Object.values(row)[0];
      physical[name] = source.prepare(`SELECT * FROM ${quote(name)}`).all();
    }
    source.exec('COMMIT');
  } catch (error) { source.exec('ROLLBACK'); throw error; }
  writeFileSync(resolve(directory, 'source-snapshot.json'), JSON.stringify({ database: config.database, capturedAt: new Date().toISOString(), tables: physical }));
  writeFileSync(resolve(directory, 'previous.env.local'), readFileSync('apps/rbac-server/.env.local'));
  source.exec(`CREATE DATABASE ${quote(targetName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin`);
  target = new MysqlDatabase({ ...config, database: targetName });
  for (const sql of readFileSync('apps/rbac-server/relational/schema.sql', 'utf8').replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) target.exec(sql);
  // Copy physical tables into a disposable clone before selecting a clean baseline.
  // The source snapshot remains untouched and contains the complete original site.
  target.exec('SET FOREIGN_KEY_CHECKS=0');
  try {
    target.exec('START TRANSACTION');
    for (const [table, rows] of Object.entries(physical)) {
      if (['sessions', 'login_attempts'].includes(table)) continue;
      if (!rows.length) continue;
      const columns = target.prepare('SHOW COLUMNS FROM ' + quote(table)).all().map(c => c.Field);
      const unsupported = Object.keys(rows[0]).filter(k => !columns.includes(k));
      if (unsupported.some(k => table !== 'biz_releases' || k !== 'defect_ids')) throw new Error('Unexpected schema difference: ' + table + '/' + unsupported.join(','));
      const keys = Object.keys(rows[0]).filter(k => columns.includes(k));
      for (let i = 0; i < rows.length; i += 100) {
        const batch = rows.slice(i, i + 100);
        target.prepare(`INSERT INTO ${quote(table)} (${keys.map(quote).join(',')}) VALUES ${batch.map(() => '(' + keys.map(() => '?').join(',') + ')').join(',')} ON DUPLICATE KEY UPDATE ${keys.map(k => `${quote(k)}=VALUES(${quote(k)})`).join(',')}`).run(...batch.flatMap(row => keys.map(k => row[k])));
      }
    }
    target.exec('COMMIT');
    if (mode === 'clean') {
      const store = relationalStore(target);
      const state = store.load();
      const admin = state.users.find(u => u.username === 'vben' && u.enabled && u.roleIds.some(id => state.roles.some(r => r.id === id && r.system && r.enabled)));
      if (!admin) throw new Error('Existing enabled administrator required');
      // Retain organizational and authorization configuration. Operational records,
      // generated staff, grants and audit entries remain exclusively in the archive.
      const { schema } = await import('../../apps/rbac-server/relational/store.mjs');
      const retained = new Set(['roles', 'depts']);
      store.transaction(() => {
        for (const root of schema.roots.filter(r => !retained.has(r.source))) target.exec(`DELETE FROM ${quote(root.table)}`);
        // With FK checks disabled MySQL does not cascade deletes; clear owned rows too.
        const retainedRoots = new Set(schema.roots.filter(r => retained.has(r.source)).map(r => r.table));
        const keep = new Set(retainedRoots);
        let changed = true;
        while (changed) { changed = false; for (const t of schema.tables) if (t.parent && keep.has(t.parent) && !keep.has(t.name)) { keep.add(t.name); changed = true; } }
        for (const table of schema.tables) if (!keep.has(table.name)) target.exec(`DELETE FROM ${quote(table.name)}`);
        target.exec('DELETE FROM audit');
        store.put('users', { ...admin, roleIds: admin.roleIds.filter(id => state.roles.some(r => r.id === id && r.system)), realName: '系统管理员', seedSource: undefined });
      });
    }
  } catch (error) { try { target.exec('ROLLBACK'); } catch {} throw error; }
  finally { target.exec('SET FOREIGN_KEY_CHECKS=1'); }
  const store = relationalStore(target), state = store.load();
  const report = { sourceDatabase: config.database, targetDatabase: targetName, mode, counts: Object.fromEntries(Object.entries(state).map(([k,v]) => [k,v.length])), sourcePreserved: true };
  writeFileSync(resolve(directory, 'verification.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally { target?.close(); source.close(); }
