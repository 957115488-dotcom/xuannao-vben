const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
export function noticeTargets(row) {
  let ids;
  try { ids = JSON.parse(row.audienceIds || '[]'); } catch { fail('接收对象格式无效'); }
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !id.trim())) fail('接收对象格式无效');
  return [...new Set(ids)];
}
function available(row, state) {
  return state.employees.filter(e => e.tenantId === row.tenantId && e.status !== 'left' && state.users.some(u => u.id === e.ownerId && u.tenantId === row.tenantId && u.enabled));
}
export function validateNotice(row, state) {
  if (!['all', 'departments', 'employees'].includes(row.audienceType)) fail('请选择接收群体');
  const ids = noticeTargets(row);
  if (row.audienceType === 'all') { if (ids.length) fail('全体员工无需指定接收对象'); return; }
  if (!ids.length) fail('请选择接收对象');
  const people = available(row, state);
  const valid = new Set(people.map(e => row.audienceType === 'employees' ? e.id : e.deptId));
  if (ids.some(id => !valid.has(id))) fail('接收对象已失效或不属于当前企业，请重新选择');
}
export function noticeRecipients(row, state) {
  const ids = new Set(noticeTargets(row));
  return [...new Set(available(row, state).filter(e => row.audienceType === 'all' || ids.has(row.audienceType === 'employees' ? e.id : e.deptId)).map(e => e.ownerId))];
}
