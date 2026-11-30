import resourceFields from '../web-ele/src/api/resource-fields.json' with { type: 'json' };
import { projectResource } from './engine.mjs';
import { financeAllowed } from './finance-model.mjs';
import { BUSINESS_MODULES, projectBusiness, businessRules, writable } from './business-model.mjs';

const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
export function validateResourceBusiness(state, actor, row, input) {
  const extra = Object.keys({ ...resourceFields.customer, ...resourceFields.project });
  for (const key of Object.keys(input)) {
    if (extra.includes(key) && !Object.hasOwn(resourceFields[row.type] || {}, key)) fail('该资源类型不支持此业务字段');
    if (extra.includes(key) && key !== 'contacts' && (typeof input[key] !== 'string' || input[key].length > (key === 'scope' ? 10000 : 200))) fail('业务字段格式无效');
  }
  if ('contacts' in input) {
    if (!Array.isArray(input.contacts) || input.contacts.length > 100) fail('联系人最多 100 位');
    for (const contact of input.contacts) {
      if (!contact || typeof contact !== 'object' || Array.isArray(contact) || typeof contact.name !== 'string' || !contact.name.trim()) fail('联系人姓名不能为空');
      for (const [key, value] of Object.entries(contact)) {
        if (!['name', 'position', 'phone', 'email', 'role'].includes(key) || typeof value !== 'string' || value.length > 200) fail('联系人字段无效');
      }
    }
  }
  if (row.customerCode && state.resources.some(r => r.tenantId === actor.tenantId && r.type === 'customer' && r.id !== row.id && r.customerCode === row.customerCode)) fail('客户编号已存在');
  if(row.type==='customer') {
    const previous=state.resources.find(r=>r.id===row.id&&r.tenantId===actor.tenantId);
    if(previous && (previous.ownerId!==row.ownerId||previous.deptId!==row.deptId)) fail('请通过客户归属的分配 / 转交操作变更负责人或部门');
    if(row.customerPhase&&!['潜在客户','合作客户','休眠客户','流失客户'].includes(row.customerPhase)) fail('客户阶段无效');
    if(row.nextReviewDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(row.nextReviewDate)||!Number.isFinite(Date.parse(row.nextReviewDate))||new Date(row.nextReviewDate).toISOString().slice(0,10)!==row.nextReviewDate)) fail('下次维护日期无效');
    if(row.taxNo&&!/^[A-Z0-9]{18}$/.test(row.taxNo)) fail('统一社会信用代码应为 18 位大写字母或数字');
    if(row.taxNo&&state.resources.some(r=>r.tenantId===row.tenantId&&r.type==='customer'&&r.id!==row.id&&r.taxNo===row.taxNo)) fail('该统一社会信用代码已建立客户档案，请核查现有客户');
  }
  if (row.type === 'customer' && Object.hasOwn(input, 'financePartnerId')) {
    const previous = state.resources.find(r => r.id === row.id && r.tenantId === actor.tenantId);
    if (row.financePartnerId !== previous?.financePartnerId) {
      const partner = state.hr_records.find(r => r.id === row.financePartnerId && r.type === 'fin_partner' && r.tenantId === actor.tenantId);
      if (row.financePartnerId && (!partner || partner.status !== 'active' || partner.category !== '客户' || !financeAllowed(state, actor, partner, 'read'))) fail('请选择可访问的客户类财务往来单位');
      const contracts = new Set(state.hr_records.filter(r => r.tenantId === actor.tenantId && r.type === 'biz_contracts' && r.customerId === row.id).map(r => r.id));
      const plans = new Set(state.hr_records.filter(r => r.tenantId === actor.tenantId && r.type === 'biz_collections' && contracts.has(r.contractId)).map(r => r.id));
      if (state.hr_records.some(r => r.tenantId === actor.tenantId && r.type === 'fin_bill' && plans.has(r.sourceId) && !['cancelled', 'reversed'].includes(r.status) && r.partnerId !== row.financePartnerId)) fail('客户已有应收记录，不能改为其他财务往来单位');
    }
  }
  if (row.type !== 'project') return;
  const previous = state.resources.find(r => r.id === row.id && r.tenantId === actor.tenantId && r.type === 'project');
  const initiation=state.hr_records.find(r=>r.tenantId===row.tenantId&&r.projectId===row.id&&r.type==='biz_projectinitiations'&&r.status!=='cancelled');
  if(initiation&&['pending','active','paused','completed','terminated','archived'].includes(initiation.status)&&['customerId','contractId','projectManagerId','scope','startDate','endDate','budget'].some(k=>Object.hasOwn(input,k)&&row[k]!==previous?.[k]))fail('立项审批后项目基线受控；请撤回立项或通过项目变更单调整计划');
  if((row.deliveryManaged||initiation)&&Object.hasOwn(input,'status')&&row.status==='archived'&&previous?.status!=='archived')fail('请先完成结项或终止，再从立项单办理归档');
  if(initiation&&['completed','terminated','archived'].includes(initiation.status)&&Object.keys(input).some(k=>row[k]!==previous?.[k]))fail('项目已结项、终止或归档，资料不可直接修改');
  const executing = previous && (previous.planHistory?.length || state.hr_records.some(r => r.tenantId === actor.tenantId && r.projectId === row.id && ['biz_tasks','biz_deliverytasks','biz_milestones','biz_acceptances'].includes(r.type) && !['draft','cancelled'].includes(r.status)));
  if (executing && ['scope','startDate','endDate','budget'].some(key => Object.hasOwn(input,key) && previous[key] !== undefined && previous[key] !== '' && row[key] !== previous[key])) fail('项目已进入执行，请保留原开始日期，并通过项目变更单调整范围、预算或完成日期');
  for (const key of ['startDate', 'endDate']) {
    const date = row[key];
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) fail('项目计划日期无效');
  }
  if (row.startDate && row.endDate && row.startDate > row.endDate) fail('项目结束日期不能早于开始日期');
  if (row.projectManagerId && !state.users.some(u => u.id === row.projectManagerId && u.tenantId === actor.tenantId && u.enabled)) fail('项目经理无效');
  if (row.customerId && !state.resources.some(r => r.id === row.customerId && r.type === 'customer' && projectResource(state, actor, r))) fail('客户不存在或不可访问');
  if (row.contractId) {
    const module = BUSINESS_MODULES.find(m => m.key === 'contracts');
    const contract = state.hr_records.find(r => r.id === row.contractId && r.type === module.type && r.tenantId === actor.tenantId);
    const visible = contract && projectBusiness(state, actor, contract, module);
    if (!visible || !visible.customerId || visible.customerId === '***') fail('合同不存在或客户关联不可访问');
    if (row.customerId !== contract.customerId) fail('项目客户必须与合同客户一致');
  }
}

export function assertResourceNotReferenced(state, row) {
  if ([...state.resources, ...state.hr_records].some(r => r.tenantId === row.tenantId && r.id !== row.id && (r.customerId === row.id || r.projectId === row.id))) {
    throw Object.assign(new Error('该记录已被业务引用，请归档而非删除'), { status: 409 });
  }
}

export function resourceBusinessLinks(state, actor, row) {
  const visibleParent = projectResource(state, actor, row);
  // Only expose links when the current actor can read both ends and the relation field.
  const links = [];
  for (const record of state.hr_records) {
    const module = BUSINESS_MODULES.find(m => m.type === record.type);
    if (!module) continue;
    const relation = row.type === 'customer' ? 'customerId' : 'projectId';
    if (record[relation] !== row.id) continue;
    const visible = projectBusiness(state, actor, record, module);
    if (visible?.[relation] !== row.id) continue;
    links.push({ id: record.id, name: visible.name || '授权记录', label: module.title, path: `/business/${module.area}/${module.key}?recordId=${encodeURIComponent(record.id)}` });
  }
  for (const record of state.resources) {
    if (row.type !== 'customer' || record.type !== 'project' || record.customerId !== row.id) continue;
    const visible = projectResource(state, actor, record);
    if (visible?.customerId === row.id) links.push({ id: record.id, name: visible.name || '授权项目', label: '项目', path: `/business/delivery/projects?recordId=${encodeURIComponent(record.id)}` });
  }
  if (row.type === 'project') {
    const customer = state.resources.find(r => r.id === visibleParent.customerId && r.type === 'customer');
    const visible = customer && projectResource(state, actor, customer);
    if (visible) links.push({ id: customer.id, name: visible.name || '授权客户', label: '客户', path: `/business/customer/customers?recordId=${encodeURIComponent(customer.id)}` });
    const module = BUSINESS_MODULES.find(m => m.key === 'contracts');
    const contract = state.hr_records.find(r => r.id === visibleParent.contractId && r.type === module.type);
    const view = contract && projectBusiness(state, actor, contract, module);
    if (view) links.push({ id: contract.id, name: view.name || '授权合同', label: '合同', path: `/business/sales/contracts?recordId=${encodeURIComponent(contract.id)}` });
  }
  return links;
}

export function resourceBusinessOptions(state, actor) {
  const customers = state.resources.filter(r => r.type === 'customer').map(r => projectResource(state, actor, r)).filter(r => r && r.name && r.name !== '***').map(r => ({ id: r.id, name: r.name }));
  const module = BUSINESS_MODULES.find(m => m.key === 'contracts');
  const contracts = state.hr_records.filter(r => r.type === module.type).map(r => projectBusiness(state, actor, r, module)).filter(r => r && r.name && r.name !== '***' && customers.some(c => c.id === r.customerId)).map(r => ({ id: r.id, name: r.name, customerId: r.customerId }));
  const partners = state.hr_records.filter(r => r.tenantId === actor.tenantId && r.type === 'fin_partner' && r.status === 'active' && r.category === '客户' && financeAllowed(state, actor, r, 'read')).map(r => ({ id: r.id, name: r.name }));
  return { customers, contracts, partners };
}

export function projectExecution(state, actor, project) {
  if (project.type !== 'project') return undefined;
  const modules = BUSINESS_MODULES.filter(m => ['milestones','tasks','deliverytasks'].includes(m.key));
  const items = state.hr_records.filter(row => row.tenantId === actor.tenantId && row.projectId === project.id).flatMap(row => {
    const module = modules.find(m => m.type === row.type);
    if (!module) return [];
    const visible = projectBusiness(state, actor, row, module);
    if (!visible || visible.projectId !== project.id) return [];
    const entry = { id: row.id, kind: module.key, label: module.title, path: `/business/${module.area}/${module.key}?recordId=${encodeURIComponent(row.id)}` };
    for (const key of ['name','status','milestoneId','assigneeId','startDate','dueDate','progress','estimatedHours','actualHours','blockedReason','dependsOnId','actualStart','actualEnd','delayReason']) if (Object.hasOwn(visible, key)) entry[key] = visible[key];
    if (visible.assigneeId && visible.assigneeId !== '***') entry.assigneeName = state.users.find(u => u.id === visible.assigneeId && u.tenantId === actor.tenantId)?.realName || '已停用人员';
    if (Array.isArray(visible.memberIds)) entry.collaborators = visible.memberIds.map(id => state.users.find(u => u.id === id && u.tenantId === actor.tenantId)?.realName || '已停用人员');
    return [entry];
  });
  for (const milestone of items.filter(r => r.kind === 'milestones')) {
    const tasks = items.filter(r => r.kind !== 'milestones' && r.milestoneId === milestone.id && r.status && !['cancelled','***'].includes(r.status));
    const progress = tasks.map(r => r.status === 'completed' ? 100 : r.progress).filter(n => typeof n === 'number');
    milestone.taskSummary = { total: tasks.length, completed: tasks.filter(r => r.status === 'completed').length,
      ...(progress.length ? { progress: Math.round(progress.reduce((sum,n) => sum+n,0) / progress.length) } : {}) };
  }
  const createLinks = modules.filter(m => m.key !== 'tasks').flatMap(module => {
    const candidate = { type: module.type, tenantId: actor.tenantId, ownerId: actor.id, deptId: actor.deptId };
    const rules = businessRules(state, actor, candidate, 'create');
    return rules.length && writable(rules, module).includes('projectId') ? [{ label: `新增${module.title}`, path: `/business/${module.area}/${module.key}?create=1&projectId=${encodeURIComponent(project.id)}` }] : [];
  });
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore'}).format(new Date());
  for(const item of items){
    const dep=items.find(r=>r.id===item.dependsOnId);
    if(dep)item.dependency={name:dep.name||'授权事项',path:dep.path};
    if(item.dueDate&&item.dueDate!=='***'&&item.status&&item.status!=='***')item.overdue=item.dueDate<today&&!['completed','cancelled'].includes(item.status);
  }
  const load=Object.values(items.filter(r=>r.kind!=='milestones'&&r.assigneeId&&r.assigneeId!=='***'&&['draft','active','review'].includes(r.status)).reduce((out,r)=>{
    const entry=out[r.assigneeId]||={id:r.assigneeId,name:r.assigneeName||'授权人员',tasks:0,estimatedHours:0,actualHours:0};entry.tasks++;
    if(typeof r.estimatedHours==='number')entry.estimatedHours+=r.estimatedHours;if(typeof r.actualHours==='number')entry.actualHours+=r.actualHours;return out;
  },{}));
  return { items, createLinks, load, overdue:items.filter(r=>r.overdue).length, blocked:items.filter(r=>r.blockedReason&&r.blockedReason!=='***').length, completed: items.filter(r => r.status === 'completed').length, total: items.length };
}
