const fail = (message) => { throw Object.assign(new Error(message), { status: 409 }); };

// These checks run against the fresh transaction snapshot, in addition to access checks.
export function validateCommercialRelations(state, row) {
  const find = (id, type) => state.hr_records.find(r => r.id === id && r.type === type && r.tenantId === row.tenantId);
  const opportunity = row.opportunityId && find(row.opportunityId, 'biz_opportunities');
  const quote = row.quoteId && find(row.quoteId, 'biz_quotes');
  if (['biz_quotes', 'biz_contracts'].includes(row.type)) {
    if (opportunity && opportunity.customerId !== row.customerId) fail('客户必须与关联商机一致');
    if (quote && quote.customerId !== row.customerId) fail('客户必须与关联报价一致');
    if (quote?.opportunityId && row.opportunityId && quote.opportunityId !== row.opportunityId) fail('合同商机必须与最终报价一致');
  }
  if (row.type === 'biz_opportunities') {
    if (state.hr_records.some(r => r.tenantId === row.tenantId && ['biz_quotes', 'biz_contracts'].includes(r.type) && r.opportunityId === row.id && r.customerId !== row.customerId)) fail('商机已被引用，不能改为不一致的客户');
  }
  if (row.type === 'biz_quotes') {
    if (state.hr_records.some(r => r.tenantId === row.tenantId && r.type === 'biz_contracts' && r.quoteId === row.id && (r.customerId !== row.customerId || (r.opportunityId && row.opportunityId && r.opportunityId !== row.opportunityId)))) fail('报价已被合同引用，客户和商机必须保持一致');
  }
  if (row.type === 'biz_contracts') {
    if (state.resources.some(r => r.tenantId === row.tenantId && r.type === 'project' && r.contractId === row.id && r.customerId !== row.customerId)) fail('合同已关联项目，不能改为不一致的客户');
  }
}
