// Pure row relationships. No permission-engine imports: membership must never
// be inferred from broad read access or from an unrelated record in the tenant.
const cache = new WeakMap();
const direct = (row, actor) => ['ownerId','assigneeId','receiverId','reviewerId','projectManagerId','supportId'].some(k => row[k] === actor.id) || row.memberIds?.includes(actor.id);
const refs = ['productId','projectId','contractId','customerId','requirementId','prdId','prototypeId','taskId','testcaseId','releaseId','iterationId','designId','reviewId','buildId','environmentId','milestoneId','purchaseId','sourceId','billId','opportunityId','quoteId'];
function context(state, actor) {
  let users = cache.get(state); if (!users) cache.set(state, users = new Map());
  if (users.has(actor.id)) return users.get(actor.id);
  const rows = [...state.resources, ...state.hr_records].filter(r => r.tenantId === actor.tenantId);
  const byId = new Map(rows.map(r => [r.id,r]));
  const roots = rows.filter(r => (['project','customer'].includes(r.type) || r.type.startsWith('biz_')) && direct(r,actor));
  const projects = new Set(rows.filter(r => r.type === 'project' && (direct(r,actor) || direct(byId.get(r.contractId) || {},actor) || direct(byId.get(r.customerId) || {},actor))).map(r=>r.id));
  for (const r of roots) if(r.projectId) projects.add(r.projectId);
  const parents = new Set();
  function ascend(row, seen = new Set()) {
    if (!row || seen.has(row.id)) return; seen.add(row.id);
    for (const k of refs) { const p=byId.get(row[k]); if(p){parents.add(p.id);ascend(p,seen);} }
  }
  for (const r of roots) ascend(r);
  for (const id of projects) ascend(byId.get(id));
  const result={rows,byId,projects,parents}; users.set(actor.id,result);return result;
}
export function relatedRecord(state, actor, row, seen = new Set()) {
  if(row.tenantId !== actor.tenantId || seen.has(row.id))return false;
  if(direct(row,actor))return true;
  const ctx=context(state,actor);
  if(row.type==='project')return ctx.projects.has(row.id);
  if(row.type==='customer')return ctx.parents.has(row.id);
  if(row.type==='biz_contracts')return ctx.parents.has(row.id) || ['signed','effective','completed'].includes(row.status) && direct(ctx.byId.get(row.customerId)||{},actor);
  if(row.type==='biz_productportfolio')return false;
  // A shared product must not reveal a different customer's project records.
  if(row.projectId)return ctx.projects.has(row.projectId);
  if(ctx.parents.has(row.id))return true;
  seen=new Set(seen).add(row.id);
  // Product membership is a root; referencing a public product does not make a
  // feedback submitter a product team member.
  if(row.productId && direct(ctx.byId.get(row.productId)||{},actor))return true;
  // A review's requirement reference must not disclose sibling document drafts.
  if(['biz_productdocs','biz_productprototypes'].includes(row.type))return direct(ctx.byId.get(row.requirementId)||{},actor);
  for(const k of ['requirementId','taskId','testcaseId','releaseId','iterationId','designId','reviewId','buildId','contractId']){
    const p=ctx.byId.get(row[k]);if(p && relatedRecord(state,actor,p,seen))return true;
  }
  return false;
}
export function publishedRecord(row, now = Date.now()) {
  const today=new Date(now+8*3600000).toISOString().slice(0,10);
  if(row.type==='biz_officedocuments')return row.status==='published' && !!row.startDate && row.startDate<=today && (!row.endDate||row.endDate>=today);
  if(row.type==='biz_productportfolio')return ['active','review'].includes(row.status);
  if(row.type==='biz_environments')return row.status==='active' && ['开发','测试','预发布'].includes(row.category);
  return false;
}
export function assignedReviewer(actor,row) {
  if([row.ownerId,row.assigneeId].includes(actor.id))return false;
  return row.type==='biz_productreviews' ? row.reviewerId===actor.id : ['biz_techdesigns','biz_codereviews'].includes(row.type) && row.memberIds?.includes(actor.id);
}
export function financeSource(state,actor,row) {
  const ctx=context(state,actor);
  if(['biz_contracts','biz_contractamendments','biz_purchases','biz_officecontracts','biz_acceptances'].includes(row.type) && ['approved','signed','effective','partial','completed'].includes(row.status))return true;
  const sourceIds=new Set();
  function collect(r,seen=new Set()) {if(!r||seen.has(r.id))return;seen.add(r.id);for(const k of refs){const p=ctx.byId.get(r[k]);if(p){sourceIds.add(p.id);collect(p,seen);}}}
  for(const r of ctx.rows.filter(r=>r.type.startsWith('fin_') || ['biz_invoices','biz_collections'].includes(r.type) || ['biz_contracts','biz_purchases','biz_officecontracts'].includes(r.type)&&['approved','signed','effective','partial','completed'].includes(r.status)))collect(r);
  return sourceIds.has(row.id);
}
