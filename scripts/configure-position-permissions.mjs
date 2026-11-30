import { mkdirSync, writeFileSync } from 'node:fs';
import { databaseConfig } from '../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../apps/rbac-server/mysql/database.mjs';
import { relationalStore } from '../apps/rbac-server/relational/store.mjs';
import { nextId } from '../apps/rbac-server/snowflake.mjs';
import { buildPositionPermissions } from '../apps/rbac-server/position-permissions.mjs';
import { authorizedMenus } from '../apps/rbac-server/menus.mjs';

const apply = process.argv.includes('--apply');
const db = new MysqlDatabase(databaseConfig().mysql);
const store = relationalStore(db, { materializeFiles: false });
const directory = new URL('../.rbac-runtime/', import.meta.url);
mkdirSync(directory, { recursive: true });
try {
  const execute = () => {
    const state = store.load();
    const actor = state.users.find(u => u.username === 'vben' && u.enabled);
    if (!actor) throw new Error('Administrator not found');
    const plan = buildPositionPermissions(state, actor.tenantId, nextId);
    const after = { ...state, roles: [...state.roles.filter(r => !plan.roles.some(p => p.id === r.id)), ...plan.roles], users: state.users.map(u => ({ ...u, roleIds: plan.assignments.find(a => a.id === u.id)?.roleIds || u.roleIds })) };
    const flatten = routes => routes.flatMap(r => [r, ...flatten(r.children || [])]);
    const report = { applied: apply, configuredAt: new Date().toISOString(), enabledAccounts: state.users.filter(u => u.enabled).length, configuredEmployees: plan.assignments.length, roleCount: after.roles.length, roles: plan.roles.map(r => ({ id:r.id, code:r.code, name:r.name, description:r.description, members:plan.assignments.filter(a => a.roleIds.includes(r.id)).map(a => a.username), policies:r.policies })), assignments: plan.assignments.map(a => ({ ...a, menuPages:flatten(authorizedMenus(after, after.users.find(u => u.id === a.id))).filter(r => r.component).map(r => r.path) })) };
    for (const a of report.assignments) {
      if (a.codes.length < 2 || !a.menuPages.includes('/workbench')) throw new Error(`Incomplete assignment: ${a.username}`);
      if (a.menuPages.some(p => p.startsWith('/rbac/') && p !== '/rbac/resources')) throw new Error(`Unexpected administrator menu: ${a.username}`);
    }
    if (apply) {
      // Back up only permission state, never password hashes or account secrets.
      const stamp = new Date().toISOString().replaceAll(':','-');
      writeFileSync(new URL(`permissions-before-${stamp}.json`, directory), JSON.stringify({ roles:state.roles, users:state.users.map(({ id, username, roleIds, enabled }) => ({ id, username, roleIds, enabled })) }, null, 2));
      for (const r of plan.roles) store.put('roles', r);
      for (const a of plan.assignments) store.put('users', { ...state.users.find(u => u.id === a.id), roleIds:a.roleIds });
      store.audit(actor, '配置岗位权限', actor.tenantId, `按岗位配置 ${plan.assignments.length} 名员工；保留系统管理员及停用账号；岗位角色 ${plan.roles.length} 个。`);
    }
    writeFileSync(new URL(apply ? 'position-permissions-applied.json' : 'position-permissions-preview.json', directory), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ applied:apply, enabledAccounts:report.enabledAccounts, configuredEmployees:report.configuredEmployees, roleCount:report.roleCount, roles:report.roles.map(({name,members})=>({name,members:members.length})), menuPageRange:[Math.min(...report.assignments.map(a=>a.menuPages.length)), Math.max(...report.assignments.map(a=>a.menuPages.length))] }, null, 2));
  };
  if (apply) store.transaction(execute); else execute();
} finally { db.close(); }
