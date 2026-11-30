import {releaseProductIds} from './iteration-products.mjs';
const step=(key,label,from,to,permission='update')=>({key,label,from,to,permission});
const review=[step('submit','提交评审','draft','pending'),step('approve','评审通过','pending','approved','approve'),step('reject','退回修改','pending','draft','approve'),step('withdraw','撤回评审','pending','draft'),step('revise','修订并重新评审','approved','draft')];
export const RESEARCH_FLOWS={
 engineeringreview:review,
 iteration:[step('start','启动迭代','draft','active'),step('submit','提交迭代复盘','active','review'),step('approve','确认迭代完成','review','completed','approve'),step('reject','继续处理','review','active','approve')],
 buildrecord:[step('record','确认构建与检查记录','draft','completed')],
 engineeringregistry:[step('enable','启用环境','draft','active'),step('disable','停用环境','active','inactive'),step('revise','重新配置','inactive','draft')],
 deploymentrecord:[...review.filter(s=>s.key!=='revise'),step('deploy','登记部署完成','approved','deployed'),step('verify','确认部署验证','deployed','completed','approve'),step('rollback','登记回滚','deployed','draft'),step('rollbackCompleted','已验证部署回滚','completed','draft','approve')],
 incident:[step('start','开始处置','draft','active'),step('submit','恢复并提交复盘','active','review'),step('approve','确认故障关闭','review','completed','approve'),step('reject','继续处置','review','active','approve'),step('reopen','重新打开','completed','active')],
};
const fail=m=>{throw Object.assign(new Error(m),{status:409});};
const text=(row,keys)=>{for(const k of keys)if(typeof row[k]!=='string'||!row[k].trim())fail('请补全处理结果、证据或复盘内容');};
const related=(state,row,type)=>state.hr_records.filter(r=>r.tenantId===row.tenantId&&r.type==='biz_'+type);
const get=(state,row,type,id)=>related(state,row,type).find(r=>r.id===id);
const live=r=>!['cancelled'].includes(r.status);
export function validateResearch(state,row,previous) {
 if(row.type==='biz_incidents'&&row.occurredAt)row.occurredAt=new Date(row.occurredAt).toISOString();
 for(const field of ['repositoryUrl','reviewUrl','monitoringUrl'])if(row[field]){let url;try{url=new URL(row[field]);}catch{fail('仓库、合并请求和监控地址须为完整 HTTP(S) 地址');}if(!['https:','http:'].includes(url.protocol))fail('链接只支持 HTTP(S)');}
 if(row.type==='biz_iterations'){
  if(!releaseProductIds(state,get(state,row,'releases',row.releaseId)).includes(row.productId))fail('目标版本必须关联当前产品的需求');
  if(row.startDate>row.dueDate)fail('迭代结束日期不能早于开始日期');
  if(!(row.capacityHours>0))fail('团队可用工时必须大于零');
  const tasks=related(state,row,'tasks').filter(t=>t.iterationId===row.id&&live(t));
  if(tasks.some(t=>t.releaseId!==row.releaseId||t.startDate<row.startDate||t.dueDate>row.dueDate))fail('已有任务与新的版本或迭代日期不匹配');
  if(tasks.reduce((n,t)=>n+(t.estimatedHours||0),0)>row.capacityHours)fail('迭代容量小于已排期工作量');
 }
 if(row.type==='biz_releases'){
  const products=releaseProductIds(state,row);
  if(related(state,row,'iterations').some(iteration=>iteration.releaseId===row.id&&live(iteration)&&!products.includes(iteration.productId)))fail('版本需求不能移除已有迭代所属的产品');
 }
 if(row.type==='biz_tasks'){
  if(row.designId&&get(state,row,'techdesigns',row.designId)?.requirementId!==row.requirementId)fail('技术设计必须属于当前任务需求');
  if(row.iterationId){const i=get(state,row,'iterations',row.iterationId);if(!i||!['draft','active'].includes(i.status)){if(!previous||previous.iterationId!==row.iterationId||['iterationId','estimatedHours','releaseId','startDate','dueDate'].some(k=>row[k]!==previous[k]))fail('只能安排到规划中或进行中的迭代');}
   if(i){if(row.releaseId!==i.releaseId)fail('任务与迭代必须属于同一版本');if(!row.startDate||row.startDate<i.startDate||row.dueDate>i.dueDate)fail('任务日期必须在迭代周期内');const hours=related(state,row,'tasks').filter(t=>t.id!==row.id&&t.iterationId===i.id&&live(t)).reduce((n,t)=>n+(t.estimatedHours||0),0);if(live(row)&&hours+(row.estimatedHours||0)>i.capacityHours)fail('排期超过迭代可用工时');}}
  const seen=new Set([row.id]);let id=row.dependsOnId;while(id){if(seen.has(id))fail('任务依赖不能形成循环');seen.add(id);id=get(state,row,'tasks',id)?.dependsOnId;}
 }
 if(row.type==='biz_deployments'){const b=get(state,row,'buildruns',row.buildId);if(b&&b.releaseId!==row.releaseId)fail('部署构建必须属于当前版本');}
 if(row.type==='biz_codereviews'&&row.designId){const task=get(state,row,'tasks',row.taskId),design=get(state,row,'techdesigns',row.designId);if(task?.requirementId!==design?.requirementId)fail('代码评审与技术设计需求不一致');}
 if(row.type==='biz_buildruns'){const review=get(state,row,'codereviews',row.reviewId),task=get(state,row,'tasks',review?.taskId);if(task&&task.releaseId!==row.releaseId)fail('构建评审必须属于当前版本任务');if(review&&review.commit!==row.commit)fail('构建提交标识与代码评审不一致');}
}
export function checkResearchTransition(state,row,step) {
 if(row.type==='biz_tasks'&&['start','submit','approve'].includes(step.key)){
  if(row.dependsOnId&&get(state,row,'tasks',row.dependsOnId)?.status!=='completed')fail('前置任务尚未完成');
  if(row.designId&&get(state,row,'techdesigns',row.designId)?.status!=='approved')fail('技术设计尚未评审通过');
  if(row.iterationId&&get(state,row,'iterations',row.iterationId)?.status!=='active')fail('所属迭代尚未启动或已经关闭');
 }
 if(row.type==='biz_iterations'){
  const tasks=related(state,row,'tasks').filter(t=>t.iterationId===row.id&&live(t));
  if(step.key==='start')for(const task of tasks){const req=get(state,row,'requirements',task.requirementId);if(!req||!['approved','completed'].includes(req.status))fail('迭代任务需求尚未批准');const handoffs=related(state,row,'producthandoffs').filter(h=>h.requirementId===task.requirementId&&live(h));if(handoffs.length&&!handoffs.some(h=>h.status==='completed'))fail('迭代任务需求尚未完成研发接收');}
  if(step.key==='start'&&(!tasks.length||tasks.some(t=>!t.assigneeId||!(t.estimatedHours>0))))fail('启动前请安排任务、负责人及预计工时');
  if(['submit','approve'].includes(step.key)){if(tasks.some(t=>t.status!=='completed'))fail('迭代仍有未完成任务');text(row,['retrospective']);}
 }
 if(['biz_techdesigns','biz_codereviews'].includes(row.type)&&['submit','approve'].includes(step.key))text(row,['decision']);
 if(row.type==='biz_codereviews'&&['submit','approve'].includes(step.key)&&row.designId&&get(state,row,'techdesigns',row.designId)?.status!=='approved')fail('关联技术设计尚未通过评审');
 if(row.type==='biz_buildruns'&&step.key==='record'&&get(state,row,'codereviews',row.reviewId)?.status!=='approved')fail('构建须关联已通过的代码评审');
 if(row.type==='biz_deployments'){
  if(['submit','approve','deploy','verify'].includes(step.key)){
   const build=get(state,row,'buildruns',row.buildId),env=get(state,row,'environments',row.environmentId);
   if(build?.status!=='completed'||build.result!=='成功'||build.securityResult!=='通过')fail('仅可部署已确认且构建、安全检查通过的制品');
   const review=get(state,row,'codereviews',build.reviewId);if(review?.status!=='approved'||review.commit!==build.commit)fail('代码评审已变更，请重新核验构建');
   if(env?.status!=='active')fail('目标环境尚未启用');
  }
  if(step.key==='deploy')text(row,['execution']);
  if(step.key==='verify')text(row,['verification']);
  if(step.key.startsWith('rollback')){text(row,['rollbackResult']);row.execution='';row.verification='';}
 }
 if(row.type==='biz_incidents'&&['submit','approve'].includes(step.key)){
  text(row,['recovery','rootCause','resolution']);if(['P0','P1'].includes(row.severity)&&!row.improvementId)fail('重大故障须关联后续改进事项');
 }
 if(['biz_techdebts','biz_improvements'].includes(row.type)&&['submit','approve'].includes(step.key)){text(row,['result']);if(row.taskId&&get(state,row,'tasks',row.taskId)?.status!=='completed')fail('关联实施任务尚未完成');}
 if(row.type==='biz_releases'&&['deploy','verify'].includes(step.key)&&row.deploymentId){const d=get(state,row,'deployments',row.deploymentId);if(d?.releaseId!==row.id||d.status!=='completed')fail('关联部署尚未完成验证或不属于本版本');}
}
export function researchSupplement(row){
 if(row.status==='pending'&&['biz_techdesigns','biz_codereviews'].includes(row.type))return ['decision','findings'];
 if(row.type==='biz_deployments'){
  if(row.status==='approved')return ['execution','files'];
  if(row.status==='deployed')return ['verification','rollbackResult','files'];
  if(row.status==='completed')return ['rollbackResult','files'];
 }
 return [];
}
