import { FINANCE_FIELDS } from './finance-model.mjs';

// Financial documents are authorized as complete accounting units. Reject
// partial policies at configuration time instead of silently hiding every row.
export function completeFinanceRead(type, policy) {
  return !FINANCE_FIELDS[type] || Object.keys(FINANCE_FIELDS[type]).every(key => policy?.fields?.[key]?.read === 'full');
}
export function assertFinancePolicy(type, policy) {
  if (policy.scope !== 'none' && policy.actions?.includes('read') && !completeFinanceRead(type, policy))
    throw Object.assign(new Error('财务单据按完整单据授权，开启查看时所有字段需完全可见；请在字段权限中设置完整查看，或关闭该财务权限'), { status: 400 });
}
