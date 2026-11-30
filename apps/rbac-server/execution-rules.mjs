const fail = (message) => { throw Object.assign(new Error(message), { status: 409 }); };
export const EXECUTION_TYPES = new Set(['biz_requirements', 'biz_tasks', 'biz_deliverytasks', 'biz_milestones', 'biz_risks', 'biz_changes', 'biz_acceptances', 'biz_defects', 'biz_releases']);
EXECUTION_TYPES.add('biz_testcases'); EXECUTION_TYPES.add('biz_testruns');
for(const key of ['projectinitiations','operationhandovers','projectcloseouts','deliveryissues'])EXECUTION_TYPES.add('biz_'+key);
export const TERMINAL_STATUSES = ['completed', 'published', 'cancelled', 'lost', 'terminated', 'archived', 'inactive', 'converted'];

export function executionParticipant(state, actor, row, action) {
  if (!['read', 'update'].includes(action) || row.tenantId !== actor.tenantId) return false;
  if (row.assigneeId === actor.id) return true;
  if(row.type==='biz_operationhandovers'&&row.receiverId===actor.id)return true;
  if (action === 'read' && row.memberIds?.includes(actor.id)) return true;
  if (!EXECUTION_TYPES.has(row.type)) return false;
  const project = state.resources.find(p => p.id === row.projectId && p.type === 'project' && p.tenantId === actor.tenantId);
  if (project?.projectManagerId === actor.id) return true;
  if (action === 'read') {
    const relation = { biz_requirements: 'requirementId', biz_releases: 'releaseId', biz_milestones: 'milestoneId', biz_testcases:'testcaseId' }[row.type];
    return relation && state.hr_records.some(task => ['biz_tasks','biz_deliverytasks','biz_testcases','biz_testruns'].includes(task.type) && task.tenantId === actor.tenantId && task[relation] === row.id && (task.assigneeId === actor.id || task.memberIds?.includes(actor.id)));
  }
  return false;
}

export function validateExecution(state, row) {
  const find = (id, type) => state.hr_records.find(r => r.id === id && r.type === type && r.tenantId === row.tenantId);
  if (row.startDate && row.dueDate && row.startDate > row.dueDate) fail('计划开始日期不能晚于完成日期');
  if (row.type === 'biz_requirements') {
    if (row.requirementType === '客户项目需求' && !row.projectId) fail('客户项目需求必须关联项目');
    if (row.requirementType === '通用产品需求' && row.projectId) fail('通用产品需求不能绑定客户项目，请调整需求类型');
    if (state.hr_records.some(r => r.tenantId === row.tenantId && r.type === 'biz_tasks' && r.requirementId === row.id && row.projectId && r.projectId !== row.projectId)) fail('已关联研发任务，不能改变项目归属');
  }
  if (['biz_tasks', 'biz_deliverytasks'].includes(row.type)) {
    const requirement = row.requirementId && find(row.requirementId, 'biz_requirements');
    if (requirement?.projectId && requirement.projectId !== row.projectId) fail('研发任务必须与需求属于同一项目');
    const milestone = row.milestoneId && find(row.milestoneId, 'biz_milestones');
    if (milestone && milestone.projectId !== row.projectId) fail('任务与里程碑必须属于同一项目');
    const previous = find(row.id, row.type);
    if (milestone && (!previous || previous.milestoneId !== row.milestoneId) && ['completed','cancelled'].includes(milestone.status)) fail('不能向已完成或取消的里程碑添加任务');
    const release = row.releaseId && find(row.releaseId, 'biz_releases');
    if (release?.projectId && release.projectId !== row.projectId) fail('目标版本与任务必须属于同一项目');
  }
  for (const [type, key] of [['biz_milestones', 'milestoneId'], ['biz_releases', 'releaseId']]) {
    if (row.type === type && state.hr_records.some(r => r.tenantId === row.tenantId && ['biz_tasks', 'biz_deliverytasks'].includes(r.type) && r[key] === row.id && (r.projectId || '') !== (row.projectId || ''))) fail('已关联任务，不能改变项目归属');
  }
}

export function checkExecutionTransition(state, row, step) {
  if (!['biz_tasks','biz_deliverytasks','biz_milestones'].includes(row.type)) return;
  if (['start','submit'].includes(step.key) && !row.assigneeId) fail('请先指派业务负责人');
  if (row.type === 'biz_tasks' && ['start','submit','approve'].includes(step.key) && !row.releaseId) fail('研发任务开始执行前必须关联目标版本');
  if (['submit','approve'].includes(step.key) && row.blockedReason?.trim()) fail('请先解决并清除阻塞原因，再提交或确认完成');
  if (row.type === 'biz_milestones' && ['submit','approve'].includes(step.key)) {
    const unfinished = state.hr_records.some(r => r.tenantId === row.tenantId && ['biz_tasks','biz_deliverytasks'].includes(r.type) && r.milestoneId === row.id && !['completed','cancelled'].includes(r.status));
    if (unfinished) fail('里程碑下仍有未完成任务');
  }
}
