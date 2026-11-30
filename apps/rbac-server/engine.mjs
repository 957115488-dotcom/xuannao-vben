export const TYPES = ['project', 'customer', 'document'];
import { relatedRecord, publishedRecord, assignedReviewer, financeSource } from './collaboration-scope.mjs';
export const ACTIONS = ['read', 'create', 'update', 'delete', 'export'];
import resourceFields from '../web-ele/src/api/resource-fields.json' with { type: 'json' };
export const FIELDS = ['name', 'status', 'deptId', 'ownerId', 'phone', 'email', 'budget', 'cost', 'notes', ...Object.keys(resourceFields.customer), ...Object.keys(resourceFields.project)];
export const SCOPES = ['none', 'self', 'dept', 'dept_tree', 'custom', 'all', 'collaboration', 'published', 'assigned_review', 'finance_source'];
export const LABELS = { name: '名称', status: '状态', deptId: '所属部门', ownerId: '负责人', phone: '联系电话', email: '邮箱', budget: '预算 / 金额', cost: '内部成本', notes: '备注' };
Object.assign(LABELS, resourceFields.customer, resourceFields.project);
export const fieldsForResource = (type) => FIELDS.filter(f => !Object.hasOwn({ ...resourceFields.customer, ...resourceFields.project }, f) || Object.hasOwn(resourceFields[type] || {}, f));
export const fullFields = () => Object.fromEntries(FIELDS.map(f => [f, { read: 'full', write: true }]));
export function userRoles(state, user) {
  return state.roles.filter(r => r.tenantId === user.tenantId && r.enabled && user.roleIds.includes(r.id));
}
export function isAdmin(state, user) { return userRoles(state, user).some(r => r.system === true); }
export const policyAllowsAction = (p, action) => !!p && p.scope !== 'none' && p.actions?.includes(action) && (!['published','finance_source'].includes(p.scope) || ['read','export'].includes(action));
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
    case 'collaboration': return relatedRecord(state,user,resource);
    case 'published': return publishedRecord(resource);
    case 'assigned_review': return assignedReviewer(user,resource);
    case 'finance_source': return financeSource(state,user,resource);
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
    if (['published','finance_source'].includes(p?.scope) && !['read','export'].includes(action)) return [];
    const projectParticipant = resource.type === 'project' && action === 'read' && (resource.projectManagerId === user.id || state.hr_records?.some(r => r.tenantId === user.tenantId && r.projectId === resource.id && (r.assigneeId === user.id || r.memberIds?.includes(user.id))));
    return policyAllowsAction(p,action) && (matchesScope(state, user, p, resource) || projectParticipant && p.scope !== 'none')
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
  if(resource.type==='project'&&modes.status==='full'){
    const init=state.hr_records?.find(r=>r.tenantId===resource.tenantId&&r.projectId===resource.id&&r.type==='biz_projectinitiations'&&r.status!=='cancelled');
    const closing=state.hr_records?.some(r=>r.tenantId===resource.tenantId&&r.projectId===resource.id&&r.type==='biz_projectcloseouts'&&r.status==='pending');
    result._deliveryStage=resource.status==='archived'?'已归档':closing?'待结项审批':init?({draft:'待立项',pending:'待立项审批',active:'执行中',paused:'已暂停',completed:'已结项',terminated:'已终止',archived:'已归档'}[init.status]||'待立项'):resource.deliveryManaged?'待立项':'历史项目（待补立项）';
  }
  for (const field of fieldsForResource(resource.type)) {
    if (modes[field] === 'full') result[field] = resource[field];
    if (modes[field] === 'mask') result[field] = mask(resource[field], field);
  }
  if (action === 'read') result._access = {
    fields: modes,
    writable: writableFields(rulesFor(state, user, resource, 'update')).filter(f => fieldsForResource(resource.type).includes(f)),
    actions: ACTIONS.filter(a => a !== 'create' && rulesFor(state, user, resource, a).length),
    sources: [...new Set(rules.map(r => r.source))],
  };
  if(action==='read'&&resource.type==='project'){
    const init=state.hr_records?.find(r=>r.tenantId===resource.tenantId&&r.projectId===resource.id&&r.type==='biz_projectinitiations'&&r.status!=='cancelled');
    if(init&&['completed','terminated','archived'].includes(init.status))result._access.writable=[];
    else if(init&&init.status!=='draft')result._access.writable=result._access.writable.filter(k=>!['customerId','contractId','projectManagerId','scope','startDate','endDate','budget'].includes(k));
    if(resource.deliveryManaged||init)result._access.writable=result._access.writable.filter(k=>k!=='status');
  }
  return result;
}
