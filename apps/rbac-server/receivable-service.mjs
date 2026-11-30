import { BUSINESS_MODULES, businessRules, fieldModes, projectBusiness, writable } from './business-model.mjs';
import { financeAll, financeAllowed } from './finance-model.mjs';
import { collectionLedger, collectionCondition } from './receivable-rules.mjs';
import { projectResource } from './engine.mjs';

const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const cents=n=>Math.round((n || 0)*100);
const moduleFor=key=>BUSINESS_MODULES.find(m=>m.key===key);
const text=(value,label)=>{if(typeof value!=='string'||!value.trim()||value.length>2000)fail(400,`${label}不能为空且不能超过2000字`);return value.trim();};
export function paymentContractForProject(state,actor,resource) {
  if(resource.type!=='project')return undefined;
  const visible=projectResource(state,actor,resource);
  if(!visible?.contractId || visible.contractId==='***')return undefined;
  const contract=state.hr_records.find(r=>r.id===visible.contractId && r.type==='biz_contracts' && r.tenantId===actor.tenantId);
  return contract && projectBusiness(state,actor,contract,moduleFor('contracts'))?.paymentSummary?.available ? contract.id : undefined;
}

export function contractPaymentsView(state,actor,contract) {
  const visible=projectBusiness(state,actor,contract,moduleFor('contracts'));
  const modes=fieldModes(businessRules(state,actor,contract,'read'),contract.type);
  if(!visible || modes.paymentSummary!=='full' || modes.amount!=='full')fail(403,'无权查看合同付款计划和金额');
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
  const plans=state.hr_records.filter(r=>r.tenantId===actor.tenantId && r.type==='biz_collections' && r.contractId===contract.id).flatMap(row=>{
    const projected=projectBusiness(state,actor,row,moduleFor('collections'));
    if(!projected || projected.contractId!==contract.id)return [];
    const ledger=collectionLedger(state,row);
    return [{...projected,
      financeLinks:ledger.bills.filter(b=>financeAllowed(state,actor,b,'read')).map(b=>({id:b.id,name:b.name,status:b.status,path:`/business/finance/receivables?id=${encodeURIComponent(b.id)}`})),
      receipts:projected.settlementSummary && projected.settlementSummary!=='***' ? ledger.payments.filter(p=>financeAllowed(state,actor,state.hr_records.find(r=>r.id===p.id),'read')).map(p=>({...p,path:`/business/finance/payments?id=${encodeURIComponent(p.id)}`})):[],
      canGenerate:projected.settlementSummary?.ready && !ledger.bills.length && financeAll(state,actor,'fin_bill','create'),
    }];
  });
  const included=plans.filter(p=>typeof p.status==='string' && !['cancelled','***'].includes(p.status) && typeof p.amount==='number');
  const summary={planned:0,receivable:0,paid:0,unpaid:0,overdue:0};
  for(const row of included) {
    summary.planned+=cents(row.amount);
    const s=row.settlementSummary;
    if(s && typeof s==='object') {
      summary.receivable+=cents(s.receivable);summary.paid+=cents(s.paid);summary.unpaid+=cents(s.remaining);
      if(row.dueDate<today)summary.overdue+=cents(s.remaining);
    }
  }
  for(const key of Object.keys(summary))summary[key]/=100;
  const candidate={type:'biz_collections',tenantId:actor.tenantId,ownerId:actor.id,deptId:actor.deptId};
  const createRules=businessRules(state,actor,candidate,'create');
  const changeCandidate={...candidate,type:'biz_contractamendments'};
  return {contract:{id:contract.id,name:visible.name,amount:visible.amount,status:visible.status},plans,summary,
    scope:'汇总当前账号可见的付款计划和财务结果；未生成或未记账的计划不计入应收。',
    canCreate:contract.status!=='terminated' && createRules.length>0 && writable(createRules,moduleFor('collections')).includes('contractId'),
    canAmend:['effective','completed'].includes(contract.status) && businessRules(state,actor,changeCandidate,'create').length>0};
}

export function handleReceivableOperations({path,method,body,state,actor,store,send}) {
  const view=/^\/api\/business\/contracts\/([^/]+)\/payments$/.exec(path);
  if(view && method==='GET') {
    const contract=state.hr_records.find(r=>r.id===decodeURIComponent(view[1]) && r.tenantId===actor.tenantId && r.type==='biz_contracts');
    if(!contract)fail(404,'合同不存在');send(contractPaymentsView(state,actor,contract));return true;
  }
  const match=/^\/api\/business\/collections\/([^/]+)\/(confirm-condition|reminders)$/.exec(path);
  if(!match)return false;
  if(method!=='POST')fail(405,'不支持的操作');
  let result;
  store.transaction(()=>{
    if(store.storage==='mysql')store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(state.users.filter(u=>u.tenantId===actor.tenantId).map(u=>u.id).sort()[0]);
    const current=store.load(),module=moduleFor('collections');
    const row=current.hr_records.find(r=>r.id===decodeURIComponent(match[1]) && r.type===module.type && r.tenantId===actor.tenantId);
    if(!row || !projectBusiness(current,actor,row,module))fail(404,'付款计划不存在');
    if(!Number.isInteger(body.version)||body.version!==row.version)fail(409,'计划已更新，请刷新');
    if(Object.keys(body).some(k=>!['version','note','contact'].includes(k)))fail(400,'办理参数无效');
    const note=text(body.note,'办理依据'),at=new Date().toISOString();
    let updated={...row,version:row.version+1,updatedAt:at};
    let action;
    if(match[2]==='confirm-condition') {
      if(row.conditionType!=='其他约定'||row.status!=='approved')fail(409,'仅能确认已批准计划的其他约定条件');
      if(row.ownerId===actor.id || row.assigneeId===actor.id || !businessRules(current,actor,row,'approve').length)fail(403,'需由具有审批权限的其他人员确认');
      if(!row.files?.length)fail(409,'请先上传付款条件满足的证明材料');
      updated.conditionConfirmation={at,actor:actor.realName,note};action='确认付款条件';
    } else {
      const rules=businessRules(current,actor,row,'update');
      if(!writable(rules,module).includes('notes') || fieldModes(businessRules(current,actor,row,'read'),row.type).reminderHistory!=='full')fail(403,'无权登记催收');
      if(row.status==='cancelled')fail(409,'已取消计划不能催收');
      updated.reminderHistory=[...(row.reminderHistory || []),{at,actor:actor.realName,contact:text(body.contact,'沟通对象'),note}];action='登记催收';
    }
    updated.history=[...(row.history || []),{at,actor:actor.realName,action}];
    store.put('hr_records',updated);store.audit(actor,action,row.id);
    result=projectBusiness(current,actor,updated,module);
  });send(result);return true;
}

export function applyReceivableTransition(state,actor,original,row,step,store) {
  if(row.type==='biz_collections' && step.key==='revise')delete row.conditionConfirmation;
  if(row.type!=='biz_contractamendments')return;
  const contract=state.hr_records.find(r=>r.id===row.contractId && r.type==='biz_contracts' && r.tenantId===actor.tenantId);
  if(!contract || !['effective','completed'].includes(contract.status))fail(409,'仅能调整已生效或已履约的合同');
  const visible=projectBusiness(state,actor,contract,moduleFor('contracts'));
  if(!visible || typeof visible.amount!=='number')fail(403,'无权读取原合同金额');
  if(step.key==='submit') {
    if(!row.files?.length)fail(409,'合同调整必须提供客户确认材料');
    row.baseline={amount:contract.amount,version:contract.version,status:contract.status};
  }
  if(step.key!=='apply')return;
  if(row.baseline?.version!==contract.version || row.baseline.amount!==contract.amount)fail(409,'原合同已变化，请退回重新评估');
  if(!writable(businessRules(state,actor,contract,'update'),moduleFor('contracts')).includes('amount'))fail(403,'无权调整合同金额');
  const plans=state.hr_records.filter(r=>r.type==='biz_collections' && r.tenantId===actor.tenantId && r.contractId===contract.id && r.status!=='cancelled');
  const terminating=row.changeType==='合同终止';
  const retained=plans.filter(r=>!terminating || collectionLedger(state,r).bills.length || r.status==='completed');
  const committed=retained.reduce((n,r)=>n+cents(r.amount),0);
  if(committed>cents(row.amount) || terminating && committed!==cents(row.amount))fail(409,terminating?'终止结算金额必须等于保留的已生成应收和历史已收计划；请先在财务处理调整、退款或冲销':'调整后金额不能低于有效付款计划合计，请先调整未开应收的计划或处理财务单据');
  const at=new Date().toISOString();
  if(terminating)for(const plan of plans.filter(r=>!retained.includes(r)))store.put('hr_records',{...plan,status:'cancelled',version:plan.version+1,updatedAt:at,history:[...(plan.history || []),{at,actor:actor.realName,action:'合同终止取消未生成应收的计划'}]});
  const updated={...contract,amount:row.amount,status:terminating?'terminated':contract.status,version:contract.version+1,updatedAt:at,history:[...(contract.history || []),{at,actor:actor.realName,action:terminating?'执行合同终止':'执行合同金额调整',note:`调整单：${row.name}`}],amendmentHistory:[...(contract.amendmentHistory || []),{id:row.id,at,before:contract.amount,after:row.amount,type:row.changeType}]};
  store.put('hr_records',updated);store.audit(actor,'执行合同调整',contract.id,row.id);
}
