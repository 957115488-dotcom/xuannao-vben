const fail = message => { throw Object.assign(new Error(message),{status:409}); };
const cents = n => Math.round((n || 0)*100);
const active = r => !['cancelled','reversed'].includes(r.status);
const rows = (s,r,type) => s.hr_records.filter(x=>x.tenantId===r.tenantId && (!type || x.type===type));
export function collectionLedger(state,source) {
  const bills=rows(state,source,'fin_bill').filter(b=>b.sourceId===source.id && active(b));
  const payments=rows(state,source,'fin_payment').filter(p=>p.status==='posted');
  const paidFor=id=>payments.reduce((n,p)=>n+(p.refundOf?-1:1)*(p.allocations || []).filter(x=>x.billId===id).reduce((sum,x)=>sum+cents(x.amount),0),0);
  const paid=source.status==='completed' && source.settlementMode!=='finance' ? cents(source.amount) : bills.reduce((n,b)=>n+paidFor(b.id),0);
  const receivable=bills.filter(b=>b.status==='posted').reduce((n,b)=>n+cents(b.amount),0);
  return { bills, paid:paid/100, receivable:receivable/100, remaining:Math.max(0,receivable-paid)/100,
    payments:payments.flatMap(p=>(p.allocations || []).filter(x=>bills.some(b=>b.id===x.billId)).map(x=>({id:p.id,billId:x.billId,date:p.date,reference:p.reference,amount:(p.refundOf?-1:1)*x.amount,refund:!!p.refundOf}))) };
}
export function collectionCondition(state,row) {
  const contract=rows(state,row,'biz_contracts').find(c=>c.id===row.contractId);
  const bills=collectionLedger(state,row).bills;
  if (!contract || !['effective','completed'].includes(contract.status) && !(contract.status==='terminated' && bills.length)) return {ready:false,reason:'合同尚未生效或已终止'};
  if (row.status!=='approved') return {ready:false,reason:'付款计划尚未批准'};
  const type=row.conditionType || '合同生效';
  const find=(id,t)=>rows(state,row,t).find(r=>r.id===id);
  let ready=type==='合同生效';
  if(type==='里程碑完成')ready=find(row.milestoneId,'biz_milestones')?.status==='completed';
  if(type==='客户验收通过')ready=find(row.acceptanceId,'biz_acceptances')?.status==='completed';
  if(type==='约定日期')ready=!!row.conditionDate && row.conditionDate<=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
  if(type==='其他约定')ready=!!row.conditionConfirmation?.at;
  return {ready,reason:ready?'付款条件已满足':`等待${type}`};
}
export function validateCollectionPlan(state,row) {
  if(row.type!=='biz_collections' || row.status==='cancelled')return;
  const contract=rows(state,row,'biz_contracts').find(c=>c.id===row.contractId);
  if(!contract)fail('销售合同不存在');
  const previous=rows(state,row,'biz_collections').find(r=>r.id===row.id);
  if(contract.status==='terminated' && (!previous || previous.amount!==row.amount || previous.contractId!==row.contractId))fail('已终止合同不能新增或改变付款计划');
  const sum=rows(state,row,'biz_collections').filter(r=>r.contractId===row.contractId && r.id!==row.id && r.status!=='cancelled').reduce((n,r)=>n+cents(r.amount),0);
  if(cents(row.amount)<=0 || sum+cents(row.amount)>cents(contract.amount))fail('付款计划合计不能超过合同金额');
  if(row.projectId && !state.resources.some(p=>p.type==='project' && p.id===row.projectId && p.tenantId===row.tenantId && p.contractId===row.contractId))fail('付款计划的项目必须关联同一合同');
  for(const [key,type] of [['milestoneId','biz_milestones'],['acceptanceId','biz_acceptances']])if(row[key]) {
    const target=rows(state,row,type).find(r=>r.id===row[key]);
    if(!target || !row.projectId || target.projectId!==row.projectId)fail('付款节点、验收与项目归属不一致');
  }
  if(row.acceptanceId && row.milestoneId && rows(state,row,'biz_acceptances').find(r=>r.id===row.acceptanceId)?.milestoneId!==row.milestoneId)fail('付款计划的验收与里程碑不一致');
  if(row.conditionType==='里程碑完成' && !row.milestoneId)fail('请关联付款里程碑');
  if(row.conditionType==='客户验收通过' && !row.acceptanceId)fail('请关联客户验收单');
  if(row.conditionType==='约定日期' && !row.conditionDate)fail('请填写条件满足日期');
  if(row.conditionType==='其他约定' && !row.conditionText?.trim())fail('请填写其他约定条件');
}
export function validateCollectionBill(state,bill) {
  if(bill.type!=='fin_bill' || !bill.sourceId || !active(bill))return;
  const source=rows(state,bill,'biz_collections').find(r=>r.id===bill.sourceId);
  if(!source)return;
  const condition=collectionCondition(state,source);
  if(!condition.ready)fail(condition.reason);
  const contract=rows(state,source,'biz_contracts').find(r=>r.id===source.contractId);
  const customer=state.resources.find(r=>r.type==='customer' && r.tenantId===source.tenantId && r.id===contract?.customerId);
  if(!customer?.financePartnerId)fail('请先在合同客户档案中关联财务往来单位');
  if(bill.partnerId!==customer.financePartnerId)fail('应收往来单位必须与合同客户一致');
  if(bill.kind!=='receivable' || cents(bill.amount)!==cents(source.amount))fail('应收金额或类型与付款计划不一致');
  if(bill.dueDate!==source.dueDate)fail('应收到期日必须与合同付款计划一致');
  if(collectionLedger(state,source).bills.some(b=>b.id!==bill.id))fail('该付款节点已生成应收，不能重复生成');
}
