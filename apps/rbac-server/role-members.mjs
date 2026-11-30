import { isAdmin } from './engine.mjs';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
export function assignRoleMembers(store, actor, roleId, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !['userIds', 'expectedUserIds'].includes(k))) fail(400, '成员配置格式无效');
  return store.transaction(() => {
    const state = store.load();
    const currentActor = state.users.find(u => u.id === actor.id && u.tenantId === actor.tenantId);
    if (!currentActor?.enabled || !isAdmin(state, currentActor)) fail(403, '需要权限管理员角色');
    const role = state.roles.find(r => r.id === roleId && r.tenantId === actor.tenantId);
    if (!role) fail(404, '角色不存在');
    if (role.system) fail(400, '内置管理员角色受保护');
    const users = state.users.filter(u => u.tenantId === actor.tenantId);
    const valid = new Set(users.map(u => u.id));
    for (const key of ['userIds', 'expectedUserIds']) {
      const values = body[key];
      if (!Array.isArray(values) || values.length > users.length || values.some(id => typeof id !== 'string' || !valid.has(id)) || new Set(values).size !== values.length) fail(400, '成员必须是当前企业内的有效账号，且不能重复');
    }
    const actual = users.filter(u => u.roleIds.includes(role.id)).map(u => u.id).sort();
    if (JSON.stringify(actual) !== JSON.stringify([...body.expectedUserIds].sort())) fail(409, '角色成员已被其他操作修改，请重新加载后再保存');
    const selected = new Set(body.userIds);
    const changed = users.filter(u => u.roleIds.includes(role.id) !== selected.has(u.id));
    if (changed.some(u => u.username === 'vben')) fail(400, '内置管理员账号受保护');
    for (const user of changed) store.put('users', { ...user, roleIds: selected.has(user.id) ? [...user.roleIds, role.id] : user.roleIds.filter(id => id !== role.id) });
    const added = changed.filter(u => selected.has(u.id)).length;
    const removed = changed.length - added;
    if (changed.length) store.audit(actor, '配置角色成员', role.id, `${role.name}：新增 ${added} 人，移除 ${removed} 人`);
    return { added, removed, total: selected.size };
  });
}
