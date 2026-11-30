const fail = message => {throw Object.assign(new Error(message),{status:409});};
export function validateCrm(state, row) {
  const find=(id,type)=>state.hr_records.find(r=>r.id===id && r.type===type && r.tenantId===row.tenantId);
  const previous=find(row.id,row.type);
  if(row.customerId && ['biz_opportunities','biz_quotes','biz_contracts','biz_salesactivities','biz_customercare'].includes(row.type) && (!previous || previous.customerId!==row.customerId)) {
    const customer=state.resources.find(r=>r.id===row.customerId&&r.type==='customer'&&r.tenantId===row.tenantId);
    if(customer && (customer.status!=='active'||customer.customerPool==='公海'))fail('请先激活或领取客户，再办理新的业务');
  }
  if(row.type==='biz_salesactivities') {
    if(!row.customerId && !row.leadId) fail('跟进活动必须关联客户或销售线索');
    const opportunity=find(row.opportunityId,'biz_opportunities');
    if(opportunity && opportunity.customerId!==row.customerId) fail('活动客户必须与商机客户一致');
    const lead=find(row.leadId,'biz_leads');
    if(lead?.convertedCustomerId && row.customerId && row.customerId!==lead.convertedCustomerId) fail('活动客户与线索转化客户不一致');
  }
  if(row.type==='biz_customercare' && row.contractId && find(row.contractId,'biz_contracts')?.customerId!==row.customerId) fail('服务记录客户与合同不一致');
  if(row.type==='biz_customercare' && row.category==='续约维护' && (!previous || previous.category!==row.category) && !row.contractId) fail('续约维护请选择待续约合同');
  if(row.type==='biz_salestargets') {
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.period || '')) fail('目标月份格式应为 YYYY-MM');
    if(!(row.targetAmount>0)) fail('签约金额目标必须大于零');
    if(state.hr_records.some(r=>r.type===row.type && r.tenantId===row.tenantId && r.id!==row.id && r.assigneeId===row.assigneeId && r.period===row.period && r.status!=='cancelled')) fail('该业务员本月已有销售目标，请修改原目标');
  }
}
export function checkCrmTransition(row,step) {
  if(row.type==='biz_leads' && step.key==='disqualify' && !row.invalidReason?.trim()) fail('请先填写线索无效原因');
  if(row.type==='biz_salesactivities' && step.key==='complete') {
    if(!row.outcome?.trim() || !row.nextAction?.trim()) fail('完成跟进前请记录沟通结果和下一步行动');
    if(!row.nextFollowUpDate) fail('请安排下次跟进日期');
    row.completedAt=new Date().toISOString();
  }
  if(row.type==='biz_customercare' && ['submit','approve'].includes(step.key) && !row.resolution?.trim()) fail('请先记录处理结果，再提交或确认服务完成');
  if(row.type==='biz_customercare' && ['submit','approve'].includes(step.key)) {
    if(row.category==='满意度回访' && !['满意','一般','不满意'].includes(row.satisfaction)) fail('请记录客户满意度后再提交回访结果');
    if(row.category==='续约维护' && !row.contractId) fail('续约维护请选择待续约合同');
  }
}
