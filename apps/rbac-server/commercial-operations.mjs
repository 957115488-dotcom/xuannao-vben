import { nextId } from './snowflake.mjs';
import { projectResource, rulesFor, writableFields } from './engine.mjs';
import { BUSINESS_MODULES, businessRules, projectBusiness, writable } from './business-model.mjs';
import { validateResourceBusiness } from './resource-business.mjs';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const text = (value, label, max = 2000) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail(400, `${label}不能为空且不能超过 ${max} 字符`);
  return value.trim();
};
export function handleCommercialOperations({ path, method, body, actor, store, send }) {
  const legal = /^\/api\/business\/(contracts|contractamendments)\/([^/]+)\/legal-review$/.exec(path);
  if(legal){
    if(method!=='POST')fail(405,'不支持的操作');
    let result;
    store.transaction(()=>{
      if(store.storage==='mysql'){
        const lockId=store.load().users.filter(u=>u.tenantId===actor.tenantId).map(u=>u.id).sort()[0];
        store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(lockId);
      }
      const state=store.load();
      const module=BUSINESS_MODULES.find(m=>m.key===legal[1]);
      const row=state.hr_records.find(r=>r.id===decodeURIComponent(legal[2])&&r.type===module.type&&r.tenantId===actor.tenantId);
      if(!row||!businessRules(state,actor,row,'read').length)fail(404,'业务记录不存在');
      if(!businessRules(state,actor,row,'review').length||row.ownerId===actor.id)fail(403,'没有该单据的法务审查权限或不能审查本人单据');
      if(body.version!==row.version)fail(409,'记录已更新，请刷新后重试');
      if(!['draft','pending'].includes(row.status))fail(409,'仅草稿或待审批单据可以办理法务审查');
      if(Object.keys(body).some(k=>!['version','decision','note'].includes(k))||!['pass','return'].includes(body.decision))fail(400,'审查结果无效');
      const note=text(body.note,'审查意见',4000),at=new Date().toISOString();
      const action=body.decision==='pass'?'法务审查通过':'法务退回修改';
      const next={...row,status:body.decision==='return'?'draft':row.status,version:row.version+1,updatedAt:at,history:[...(row.history||[]),{at,actor:actor.realName,action,note}]};
      store.put('hr_records',next);store.audit(actor,action,row.id,note);
      result=projectBusiness(state,actor,next,module);
    });
    send(result);return true;
  }
  const match = /^\/api\/business\/(contracts|opportunities)\/([^/]+)\/(project|followups)$/.exec(path);
  if (!match) return false;
  if (method !== 'POST') fail(405, '不支持的操作');
  const [, key, encodedId, operation] = match;
  const id = decodeURIComponent(encodedId);
  if ((key === 'contracts') !== (operation === 'project')) fail(404, '业务操作不存在');
  let result;
  store.transaction(() => {
    if (store.storage === 'mysql') {
      const lockId = store.load().users.filter(u => u.tenantId === actor.tenantId).map(u => u.id).sort()[0];
      store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(lockId);
    }
    const state = store.load();
    const module = BUSINESS_MODULES.find(m => m.key === key);
    const row = state.hr_records.find(r => r.id === id && r.type === module.type && r.tenantId === actor.tenantId);
    const visible = row && projectBusiness(state, actor, row, module);
    if (!visible) fail(404, '业务记录不存在');
    if (!Number.isInteger(body.version) || body.version !== row.version) fail(409, '记录已更新，请刷新后重试');
    if (operation === 'project') {
      if (Object.keys(body).some(k => !['version', 'name', 'projectManagerId'].includes(k))) fail(400, '项目参数无效');
      if (row.status !== 'effective') fail(409, '只有生效合同可以创建项目');
      for (const field of ['customerId', 'deptId', 'scope', 'startDate', 'endDate']) if (!visible[field] || visible[field] === '***') fail(403, '合同关联或交付资料不可见或未补全');
      const existing = state.resources.find(r => r.tenantId === actor.tenantId && r.type === 'project' && r.originContractId === id);
      if (existing) {
        result = projectResource(state, actor, existing);
        if (!result) fail(403, '该合同已创建项目，请联系项目负责人');
        return;
      }
      const project = {
          id: nextId(), type: 'project', tenantId: actor.tenantId, deliveryManaged:true,
        name: text(body.name, '项目名称', 100), status: 'active',
        ownerId: actor.id, deptId: row.deptId, projectManagerId: body.projectManagerId || actor.id,
        customerId: row.customerId, contractId: row.id, scope: row.scope,
        startDate: row.startDate, endDate: row.endDate,
        originContractId: row.id, createdBy: actor.id, createdAt: new Date().toISOString(),
      };
      const rules = rulesFor(state, actor, project, 'create');
      const fields = ['name', 'customerId', 'contractId', 'scope', 'startDate', 'endDate', 'projectManagerId'];
      if (!rules.length || fields.some(f => !writableFields(rules).includes(f))) fail(403, '无权创建包含这些关联资料的项目');
      validateResourceBusiness(state, actor, project, Object.fromEntries(fields.map(f => [f, project[f]])));
      store.put('resources', project);
      store.audit(actor, '从生效合同创建项目', project.id, row.id);
      result = projectResource(state, actor, project);
    } else {
      if (Object.keys(body).some(k => !['version', 'contact', 'content', 'nextFollowUpDate'].includes(k))) fail(400, '跟进参数无效');
      if (!['draft', 'active'].includes(row.status)) fail(409, '商机已结束，不能新增跟进');
      const customer = state.resources.find(item => item.id === row.customerId && item.tenantId === actor.tenantId && item.type === 'customer');
      if (!customer || customer.customerPool === '公海') fail(409, '客户已回到公海，请先捞取再跟进');
      if (!writableFields(rulesFor(state, actor, customer, 'update')).includes('name')) fail(403, '客户已转交，当前无权登记客户跟进');
      const rules = businessRules(state, actor, row, 'update');
      if (!rules.length || !writable(rules, module).includes('notes') || !rules.some(r => r.fields?.followups?.read === 'full')) fail(403, '无权登记跟进');
      const date = text(body.nextFollowUpDate, '下次跟进日期', 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) fail(400, '下次跟进日期无效');
      if (!writable(rules, module).includes('nextFollowUpDate')) fail(403, '无权安排下次跟进');
      const at = new Date().toISOString();
      const entry = { id: nextId(), at, actor: actor.realName, contact: text(body.contact, '沟通对象', 200), content: text(body.content, '沟通结果'), nextFollowUpDate: date };
      const updated = { ...row, nextFollowUpDate: date, followups: [...(row.followups || []), entry], version: row.version + 1, updatedAt: at, history: [...(row.history || []), { at, actor: actor.realName, action: '登记跟进' }] };
      store.put('hr_records', updated);
      store.audit(actor, '登记商机跟进', row.id);
      result = projectBusiness(state, actor, updated, module);
    }
  });
  send(result);
  return true;
}
