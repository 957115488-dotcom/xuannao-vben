import { nextId } from './snowflake.mjs';
import { isAdmin } from './engine.mjs';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const fields = ['name', 'lastDate', 'reason', 'handoverTo', 'clearance', 'status'];

// The employee identifier is an input selector; the existing owner FK anchors the record.
export function saveOffboarding({ state, actor, store, body, id, project, writable }) {
  if (Object.keys(body).some(k => ![...fields, 'employeeId', 'expectedStatus'].includes(k))) fail(400, '包含不支持的离职字段');
  const previous = id && state.hr_records.find(r => r.id === id && r.type === 'oa_offboarding' && r.tenantId === actor.tenantId);
  if (id && (!previous || !project(previous))) fail(404, '离职记录不存在');
  if (previous && ['completed', 'cancelled'].includes(previous.status)) fail(409, '已完成或已撤销的离职记录不能修改');
  if (previous && body.expectedStatus !== previous.status) fail(409, '离职状态已更新，请刷新后重试');
  const employee = state.employees.find(e => e.tenantId === actor.tenantId && (previous ? e.ownerId === previous.ownerId : e.id === body.employeeId));
  if (!employee || employee.status === 'left' || project(employee)?._access.fields.name !== 'full') fail(400, '请选择有权查看的在职员工');
  if (previous && body.employeeId && body.employeeId !== employee.id) fail(400, '不能更换离职员工');
  const user = state.users.find(u => u.tenantId === actor.tenantId && u.id === employee.ownerId);
  if (!user) fail(400, '员工未关联有效账号');
  const row = { ...(previous || { id: nextId(), type: 'oa_offboarding', tenantId: actor.tenantId, status: 'pending', handoverTo: '', clearance: '' }),
    ...Object.fromEntries(Object.entries(body).filter(([k]) => fields.includes(k))), name: user.realName || employee.name, ownerId: user.id, deptId: user.deptId || employee.deptId };
  const allowed = writable(previous || row, id ? 'update' : 'create');
  const changed = Object.keys(body).filter(k => fields.includes(k));
  if (!allowed.length || changed.some(k => !allowed.includes(k)) || (!id && ['name','lastDate','reason'].some(k => !allowed.includes(k)))) fail(403, '没有该员工的离职办理权限');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.lastDate || '') || !Number.isFinite(Date.parse(row.lastDate)) || new Date(row.lastDate).toISOString().slice(0,10) !== row.lastDate) fail(400, '最后工作日无效');
  for (const k of ['reason','handoverTo','clearance']) if (typeof row[k] !== 'string' || row[k].length > (k === 'reason' ? 2000 : 200)) fail(400, '离职信息格式无效');
  if (!row.reason.trim()) fail(400, '请填写离职原因');
  if (!id && row.status !== 'pending') fail(409, '新离职申请必须从待办理开始');
  if (previous && !({pending:['pending','processing','cancelled'],processing:['processing','completed','cancelled']}[previous.status] || []).includes(row.status)) fail(409, '离职状态流转无效');
  if (!id && state.hr_records.some(r => r.type === row.type && r.tenantId === actor.tenantId && r.ownerId === user.id && ['pending','processing'].includes(r.status))) fail(409, '该员工已有未完成的离职申请');
  const handovers = state.hr_records.filter(r => r.tenantId === actor.tenantId && r.type === 'biz_handovers' && r.sourceKey === `leave:${row.id}`);
  if (row.status === 'cancelled' && handovers.some(h => !['draft','cancelled'].includes(h.status))) fail(409, '请先取消行政交接单，再撤销离职申请');
  if (row.status === 'completed') {
    if (!handovers.some(h => h.status === 'completed') || handovers.some(h => !['completed','cancelled'].includes(h.status))) fail(409, '请先完成行政离职交接');
    if (!writable(employee, 'update').includes('status')) fail(403, '没有更新员工在职状态的权限');
    if (user.id === actor.id || isAdmin(state, user)) fail(409, '不能在离职办理中停用当前账号或系统管理员，请先调整账号权限');
    const today = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
    if (row.lastDate > today) fail(409, '最后工作日尚未到达，不能提前完成离职');
  }
  store.transaction(() => {
    store.put('hr_records', row);
    if (row.status === 'cancelled') for (const h of handovers.filter(h => h.status === 'draft')) store.put('hr_records', { ...h, status: 'cancelled', version: (h.version || 0)+1 });
    if (row.status === 'completed') {
      store.put('employees', { ...employee, status: 'left' });
      store.put('users', { ...user, enabled: false });
      store.db.prepare('DELETE FROM sessions WHERE userId=?').run(user.id);
    }
    store.audit(actor, id ? '更新离职办理' : '创建离职申请', row.id, `${row.name}；${row.status}`);
  });
  return { id: row.id };
}
