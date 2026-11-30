import {isDeepStrictEqual} from 'node:util';
import {projectResource, rulesFor, writableFields} from './engine.mjs';

const step=(key,label,from,to,permission='update')=>({key,label,from,to,permission});
const approval=[step('submit','提交审批','draft','pending'),step('approve','批准','pending','completed','approve'),step('reject','退回补充','pending','draft','approve'),step('withdraw','撤回','pending','draft')];
const resolve=[step('start','开始处理','draft','active'),step('submit','提交关闭','active','review'),step('approve','确认关闭','review','completed','approve'),step('reject','继续处理','review','active','approve')];
export const DELIVERY_FLOWS={
 projectinitiation:[...approval.map(s=>s.key==='approve'?{...s,label:'批准立项',to:'active'}:s),step('pause','暂停项目','active','paused','approve'),step('resume','恢复项目','paused','active','approve'),step('terminate','终止项目','active','terminated','approve'),step('terminatePaused','终止项目','paused','terminated','approve'),step('archive','归档项目','completed','archived','approve'),step('archiveTerminated','归档终止项目','terminated','archived','approve')],
 operationhandover:[step('submit','提交运维交接','draft','pending'),step('withdraw','撤回交接','pending','draft'),step('accept','确认运维接收','pending','completed'),step('return','退回补充','pending','draft')],
 projectcloseout:approval.map(s=>s.key==='approve'?{...s,label:'批准结项'}:s),
 deliveryissue:resolve,
 deliveryrisk:[...resolve,step('occur','登记风险已发生','active','occurred'),step('submitOccurred','提交风险关闭','occurred','review')],
};
export const DELIVERY_KEYS=['projectinitiations','operationhandovers','projectcloseouts','deliveryissues'];
export function deliveryStatusLabel(type,status){
 const labels={biz_projectinitiations:{draft:'待立项',pending:'待立项审批',active:'执行中',paused:'已暂停',completed:'已结项',terminated:'已终止',archived:'已归档'},biz_operationhandovers:{draft:'待提交',pending:'待接收',completed:'已接收'},biz_projectcloseouts:{draft:'结项准备',pending:'待结项审批',completed:'已结项'},biz_risks:{review:'待关闭复核',completed:'已关闭'},biz_deliveryissues:{review:'待关闭复核',completed:'已关闭'}};
 return labels[type]?.[status];
}
const fail=(message,status=409)=>{throw Object.assign(new Error(message),{status});};
const labels={objectives:'项目目标',criteria:'验收标准',stakeholders:'团队职责',resources:'资源安排',outcome:'交付结果',variance:'偏差说明',lessons:'经验总结',receivablePlan:'未收款安排',collectionOwnerId:'收款责任人',dueDate:'跟进日期',probability:'发生概率',impact:'影响评估',trigger:'触发条件',closureEvidence:'关闭依据',resolution:'处置结果',planAdjustment:'关联计划调整方案',executionEvidence:'计划同步核查记录'};
const text=(r,keys)=>{for(const k of keys)if(typeof r[k]!=='string'||!r[k].trim())fail('请补全'+(labels[k]||'办理资料'));};
const rows=(s,r,key)=>s.hr_records.filter(x=>x.tenantId===r.tenantId&&(!key||x.type==='biz_'+key));
const related=(s,r,key)=>rows(s,r,key).filter(x=>x.projectId===r.projectId&&x.status!=='cancelled');
const get=(s,r,key,id)=>rows(s,r,key).find(x=>x.id===id);
const initiation=(s,r)=>related(s,r,'projectinitiations')[0];
const plan=p=>Object.fromEntries(['customerId','contractId','projectManagerId','scope','startDate','endDate','budget'].map(k=>[k,p[k]??(k==='budget'?0:'')]));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore'}).format(new Date());
const finished=r=>['completed','cancelled','published','archived'].includes(r.status);

export function validateDelivery(state,row,previous) {
 if(!row.projectId)return;
 const project=state.resources.find(p=>p.id===row.projectId&&p.tenantId===row.tenantId&&p.type==='project');
 if(!project)return;
 const init=initiation(state,row);
 if(previous&&previous.projectId!==row.projectId&&['biz_projectinitiations','biz_operationhandovers','biz_projectcloseouts','biz_deliveryissues'].includes(row.type))fail('已创建单据不能变更项目归属');
 if(row.type==='biz_projectinitiations'&&row.status!=='cancelled'&&related(state,row,'projectinitiations').some(r=>r.id!==row.id))fail('项目已有立项单，请在原单据继续办理');
 if(row.type==='biz_projectcloseouts'&&row.status!=='cancelled'&&related(state,row,'projectcloseouts').some(r=>r.id!==row.id))fail('项目已有结项单');
 const operational=['biz_milestones','biz_deliverytasks','biz_tasks','biz_risks','biz_changes','biz_acceptances','biz_deliveryissues','biz_operationhandovers','biz_projectcloseouts'];
 if(operational.includes(row.type)&&init&&['completed','archived','terminated'].includes(init.status))fail('项目已经结项、终止或归档，不能继续修改交付业务');
 if(operational.includes(row.type)&&project.status==='archived')fail('归档项目不能继续办理交付业务');
 if(['biz_milestones','biz_deliverytasks'].includes(row.type)){
  const key=row.type.slice(4),seen=new Set([row.id]);let id=row.dependsOnId;
  while(id){if(seen.has(id))fail('前置依赖不能形成循环');seen.add(id);const dep=get(state,row,key,id);if(!dep||dep.projectId!==row.projectId)fail('前置事项必须属于同一项目');id=dep.dependsOnId;}
  if(row.actualStart&&row.actualEnd&&row.actualStart>row.actualEnd)fail('实际完成日期不能早于实际开始日期');
  if(previous?.status==='draft'&&row.status==='active')row.actualStart ||= today();
 }
 if(row.type==='biz_operationhandovers'){
  const acceptance=get(state,row,'acceptances',row.acceptanceId);
  if(acceptance&&acceptance.projectId!==row.projectId)fail('运维交接与验收单必须属于同一项目');
  if(row.serviceStart>row.serviceEnd)fail('服务结束日期不能早于开始日期');
 }
 if(row.type==='biz_deliveryissues'&&row.riskId&&get(state,row,'risks',row.riskId)?.projectId!==row.projectId)fail('来源风险必须属于同一项目');
 if(row.type==='biz_changes'){
  for(const [field,key]of [['milestoneIds','milestones'],['taskIds','deliverytasks'],['researchTaskIds','tasks']])for(const id of row[field]||[])if(get(state,row,key,id)?.projectId!==row.projectId)fail('变更影响事项必须属于同一项目');
  if(row.contractAmendmentId&&get(state,row,'contractamendments',row.contractAmendmentId)?.contractId!==project.contractId)fail('合同调整单与项目合同不一致');
 }
}

function closureGate(state,row) {
 const all=related(state,row);
 const types=['biz_milestones','biz_deliverytasks','biz_tasks','biz_risks','biz_deliveryissues','biz_changes'];
 if(all.some(r=>types.includes(r.type)&&!finished(r)))fail('仍有未完成的任务、里程碑、风险、问题或变更');
 const milestones=all.filter(r=>r.type==='biz_milestones'&&r.status==='completed');
 const acceptances=all.filter(r=>r.type==='biz_acceptances');
 if(!milestones.length||!acceptances.length||acceptances.some(r=>r.status!=='completed')||milestones.some(m=>!acceptances.some(a=>a.milestoneId===m.id&&a.status==='completed')))fail('请完成全部交付里程碑的客户验收');
 const handovers=all.filter(r=>r.type==='biz_operationhandovers');
 if(!handovers.length||handovers.some(r=>r.status!=='completed')||acceptances.some(a=>!handovers.some(h=>h.acceptanceId===a.id&&h.status==='completed')))fail('请完成每份客户验收对应的运维交接');
 text(row,['outcome','variance','lessons','receivablePlan','collectionOwnerId','dueDate']);
}

export function checkDeliveryTransition(state,actor,row,step,original) {
 if(!row.projectId)return;
 const project=state.resources.find(p=>p.id===row.projectId&&p.type==='project'&&p.tenantId===row.tenantId);
 if(!project)return;
 const init=initiation(state,row);
 if(['biz_tasks','biz_deliverytasks','biz_milestones','biz_acceptances','biz_changes','biz_operationhandovers'].includes(row.type)&&!['cancel','withdraw','reject','return','reassess','legacy'].includes(step.key)){
  if((project.deliveryManaged||init)&&init?.status!=='active')fail('请先批准立项；暂停、结项或终止的项目不能执行');
 }
 if(row.type==='biz_projectinitiations'){
  if(['submit','approve'].includes(step.key)){
   text(row,['objectives','criteria','stakeholders','resources']);
   if(!project.projectManagerId||!project.scope||!project.startDate||!project.endDate)fail('请先补全项目经理、范围和计划日期');
   const visible=projectResource(state,actor,project);
   if(!visible||Object.keys(plan(project)).some(k=>!Object.hasOwn(visible,k)||visible[k]==='***'))fail('无权读取完整立项基线',403);
   if(row.projectKind==='客户交付'){
    const contract=get(state,row,'contracts',project.contractId);
    if(!project.customerId||!contract||!['effective','completed'].includes(contract.status))fail('客户交付项目须关联已生效合同和客户');
    if(!related(state,row,'saleshandoffs').some(h=>h.contractId===project.contractId&&h.status==='completed'))fail('请先由项目接收人确认销售交接');
   }
   if(step.key==='submit')row.baseline=plan(project);
   if(step.key==='approve'&&!isDeepStrictEqual(row.baseline,plan(project)))fail('项目基线已改变，请退回重新立项');
  }
  if(['terminate','terminatePaused'].includes(step.key)&&related(state,row).some(r=>['biz_tasks','biz_deliverytasks','biz_milestones','biz_changes','biz_risks','biz_deliveryissues','biz_acceptances','biz_operationhandovers','biz_projectcloseouts'].includes(r.type)&&!finished(r)))fail('终止前请处理或取消全部未完成交付事项，并在办理说明记录客户及尾款安排');
  if(step.key==='cancel'&&!['draft'].includes(original.status))fail('执行中的项目请使用暂停或终止流程');
 }
 if(['biz_deliverytasks','biz_milestones'].includes(row.type)){
  if(['start','submit','approve'].includes(step.key)&&row.dependsOnId&&get(state,row,row.type.slice(4),row.dependsOnId)?.status!=='completed')fail('前置事项尚未完成');
  if(step.key==='start')row.actualStart ||= today();
  if(['submit','approve'].includes(step.key)){
   row.actualEnd ||= today();
   if(row.actualEnd>row.dueDate&&!row.delayReason?.trim())fail('已超过计划完成日期，请填写延期原因');
  }
 }
 if(row.type==='biz_risks'){
  if(['start','submit','submitOccurred','approve'].includes(step.key)&&project.deliveryManaged)text(row,['probability','impact','trigger']);
  if(step.key==='occur'&&!related(state,row,'deliveryissues').some(i=>i.riskId===row.id))fail('请先在风险详情创建关联交付问题');
  if(['submit','submitOccurred','approve'].includes(step.key)){
   text(row,['closureEvidence']);
   if(related(state,row,'deliveryissues').some(i=>i.riskId===row.id&&!finished(i)))fail('关联交付问题尚未关闭');
  }
 }
 if(row.type==='biz_deliveryissues'&&['submit','approve'].includes(step.key))text(row,['resolution','closureEvidence']);
 if(row.type==='biz_operationhandovers'&&['submit','accept'].includes(step.key)){
  if([row.ownerId,row.assigneeId].includes(row.receiverId))fail('运维交接人与接收人不能相同');
  if([row.receiverId,row.supportId].some(id=>!state.users.some(u=>u.id===id&&u.tenantId===row.tenantId&&u.enabled)))fail('运维接收人或支持负责人已停用，请退回补充');
  if(get(state,row,'acceptances',row.acceptanceId)?.status!=='completed')fail('请先完成客户验收');
  if(!row.files?.length)fail('请上传交付文档、培训或运维交接材料');
 }
 if(row.type==='biz_projectcloseouts'&&['submit','approve'].includes(step.key)){
  if(!state.users.some(u=>u.id===row.collectionOwnerId&&u.tenantId===row.tenantId&&u.enabled))fail('请指定有效的后续收款责任人');
  if(init?.status!=='active')fail('仅执行中的已立项项目可以结项');
  closureGate(state,row);
  if(step.key==='approve'&&!writableFields(rulesFor(state,actor,project,'update')).includes('cost'))fail('结项审批人需要项目内部成本的更新权限',403);
 }
 if(row.type==='biz_changes'&&['submit','apply'].includes(step.key)){
  const affected=[...(row.milestoneIds||[]),...(row.taskIds||[]),...(row.researchTaskIds||[])];
  if(affected.length)text(row,['planAdjustment']);
  if(row.contractImpact==='涉及'){
   const amendment=get(state,row,'contractamendments',row.contractAmendmentId);
   if(!amendment)fail('请关联同一合同的调整单');
   if(step.key==='apply'&&amendment.status!=='completed')fail('请先执行关联合同调整');
  }
  if(step.key==='apply'&&affected.length){
   text(row,['executionEvidence']);
   const items=rows(state,row).filter(r=>affected.includes(r.id));
   if(items.some(r=>r.dueDate>row.dueDate))fail('受影响事项的完成日期超过变更后项目日期，请先同步计划');
  }
  if(step.key==='apply'&&related(state,row).some(r=>['biz_milestones','biz_deliverytasks','biz_tasks'].includes(r.type)&&!finished(r)&&r.dueDate>row.dueDate))fail('仍有未完成事项超出新的项目结束日期，请纳入影响清单并同步计划');
 }
}

export function applyDeliveryTransition(state,actor,row,step,store) {
 if(!['biz_projectinitiations','biz_projectcloseouts'].includes(row.type))return;
 const p=state.resources.find(p=>p.id===row.projectId&&p.tenantId===row.tenantId);
 if(row.type==='biz_projectcloseouts'&&step.key==='approve'){
  const init=initiation(state,row);
  store.put('hr_records',{...init,status:'completed',version:init.version+1,updatedAt:new Date().toISOString(),history:[...(init.history||[]),{at:new Date().toISOString(),actor:actor.realName,action:'结项审批通过',note:row.name}]});
  store.put('resources',{...p,cost:row.actualCost});
 }
 if(row.type==='biz_projectinitiations'&&['archive','archiveTerminated'].includes(step.key)){
  if(!writableFields(rulesFor(state,actor,p,'update')).includes('status'))fail('无权归档项目',403);
  store.put('resources',{...p,status:'archived'});
 }
}

export function deliverySupplement(row){
 if(row.type==='biz_risks'&&row.status==='occurred')return ['mitigation','escalation','closureEvidence','notes','files'];
 if(row.type==='biz_changes'&&row.status==='approved')return ['executionEvidence','files'];
 return [];
}
