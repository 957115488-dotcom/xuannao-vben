export const TYPES = ['project', 'customer', 'document'];
export const ACTIONS = ['read', 'create', 'update', 'delete', 'export'];
export const FIELDS = ['name', 'status', 'deptId', 'ownerId', 'phone', 'email', 'budget', 'cost', 'notes'];
export const SCOPES = ['none', 'self', 'dept', 'dept_tree', 'custom', 'all'];
export const LABELS = { name: '名称', status: '状态', deptId: '所属部门', ownerId: '负责人', phone: '联系电话', email: '邮箱', budget: '预算 / 金额', cost: '内部成本', notes: '备注' };
export const fullFields = () => Object.fromEntries(FIELDS.map(f => [f, { read: 'full', write: true }]));
export function userRoles(state, user) {
  return state.roles.filter(r => r.tenantId === user.tenantId && r.enabled && user.roleIds.includes(r.id));
}
export function isAdmin(state, user) { return userRoles(state, user).some(r => r.system === true); }
function departmentContains(state, parent, child) {
  const visited = new Set();
  while (child && !visited.has(child)) {
    if (child === parent) return true;
    visited.add(child);
    child = state.depts.find(d => d.id === child)?.parentId;
  }
  return false;
}
export function matchesScope(state, user, policy, resource) {
  switch (policy.scope) {
    case 'all': return true;
    case 'self': return resource.ownerId === user.id;
    case 'dept': return resource.deptId === user.deptId;
    case 'dept_tree': return departmentContains(state, user.deptId, resource.deptId);
    case 'custom': return (policy.deptIds || []).includes(resource.deptId);
    default: return false;
  }
}
// A field grant is taken only from policies authorizing this action on this row.
// Never combine one role's broad row scope with another role's sensitive fields.
export function rulesFor(state, user, resource, action) {
  if (resource.tenantId !== user.tenantId || !user.enabled) return [];
  if (isAdmin(state, user)) return [{ fields: fullFields(), source: '系统管理员' }];
  const roles = userRoles(state, user);
  const rules = roles.flatMap(role => {
    const p = role.policies?.[resource.type];
    return p?.actions.includes(action) && matchesScope(state, user, p, resource)
      ? [{ ...p, source: role.name }] : [];
  });
  // Instance grants are additive. They cannot grant creation of a new instance.
  if (action !== 'create') {
    for (const grant of state.grants) {
      if (grant.tenantId !== user.tenantId || grant.resourceId !== resource.id || !grant.enabled) continue;
      if (grant.expiresAt && Date.parse(grant.expiresAt) <= Date.now()) continue;
      const subject = grant.subjectType === 'user' ? grant.subjectId === user.id : roles.some(r => r.id === grant.subjectId);
      if (subject && grant.actions.includes(action)) rules.push({ ...grant, source: '指定资源授权' });
    }
  }
  return rules;
}
export function readableFields(rules) {
  return Object.fromEntries(FIELDS.map(field => {
    const values = rules.map(r => r.fields?.[field]?.read);
    return [field, values.includes('full') ? 'full' : values.includes('mask') ? 'mask' : 'hidden'];
  }));
}
export function writableFields(rules) {
  return FIELDS.filter(field => rules.some(r => r.fields?.[field]?.write && r.fields[field].read === 'full'));
}
function mask(value, field) {
  if (value === null || value === undefined || value === '') return value;
  const text = String(value);
  if (field === 'phone' && text.length >= 7) return `${text.slice(0, 3)}****${text.slice(-4)}`;
  if (field === 'email' && text.includes('@')) return `${text[0]}***@${text.split('@')[1]}`;
  return '***';
}
export function projectResource(state, user, resource, action = 'read') {
  const rules = rulesFor(state, user, resource, action);
  if (!rules.length) return null;
  const modes = readableFields(rules);
  const result = { id: resource.id, type: resource.type };
  for (const field of FIELDS) {
    if (modes[field] === 'full') result[field] = resource[field];
    if (modes[field] === 'mask') result[field] = mask(resource[field], field);
  }
  if (action === 'read') result._access = {
    fields: modes,
    writable: writableFields(rulesFor(state, user, resource, 'update')),
    actions: ACTIONS.filter(a => a !== 'create' && rulesFor(state, user, resource, a).length),
    sources: [...new Set(rules.map(r => r.source))],
  };
  return result;
}
