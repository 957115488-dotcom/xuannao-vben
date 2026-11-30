import { isAdmin, rulesFor } from './engine.mjs';
const TYPE = 'oa_payroll';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const salaryFields = [
  'name',
  'deptId',
  'ownerId',
  'period',
  'baseSalary',
  'allowance',
  'performanceBase',
  'bonus',
  'deduction',
  'socialInsurance',
  'housingFund',
  'tax',
  'netPay',
  'status',
];
export const salaryInputs = [
  'baseSalary',
  'allowance',
  'performanceBase',
  'socialInsurance',
  'housingFund',
  'tax',
];
export const cents = (v, signed = false) => {
  if (
    !['number', 'string'].includes(typeof v) ||
    !new RegExp(`^${signed ? '-?' : ''}\\d{1,9}(\\.\\d{1,2})?$`).test(String(v))
  )
    fail(400, '金额必须是最多两位小数的有效数字');
  return Math.round(Number(v) * 100);
};
export function payrollPermission(state, actor, row, action) {
  if (!actor?.enabled || row.tenantId !== actor.tenantId) return false;
  if (isAdmin(state, actor)) return true;
  const policies = rulesFor(state, actor, { ...row, type: TYPE }, action);
  const requiredWrites = ['create', 'update'].includes(action)
    ? [...salaryInputs, 'bonus', 'deduction', 'netPay', 'status']
    : ['status', 'netPay'];
  return (
    salaryFields.every((f) => policies.some((p) => p.fields?.[f]?.read === 'full')) &&
    (action === 'read' ||
      action === 'export' ||
      requiredWrites.every((f) => policies.some((p) => p.fields?.[f]?.write)))
  );
}
