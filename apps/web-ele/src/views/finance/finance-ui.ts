import type { FinanceField } from '#/api/finance';

export const createLabels: Record<string, string> = {
  partners: '新增往来单位',
  accounts: '新增资金账户',
  subjects: '新增会计科目',
  periods: '新增会计期间',
  expenses: '新增报销',
  loans: '新增借款',
  receivables: '新增应收',
  payables: '新增应付',
  payments: '登记收付款',
  invoices: '登记发票',
  budgets: '新增预算',
  journals: '新增凭证',
  statements: '登记流水',
};
export function statusKeys(section: string) {
  if (['partners', 'accounts', 'subjects'].includes(section))
    return ['active', 'inactive'];
  if (section === 'periods') return ['open', 'closed'];
  if (section === 'statements') return ['draft', 'matched'];
  const keys = [
    'draft',
    'pending',
    'review',
    'approved',
    'posted',
    'cancelled',
  ];
  if (section !== 'budgets') keys.push('reversed');
  if (['expenses', 'loans', 'receivables', 'payables'].includes(section))
    keys.push('partial', 'settled', 'overdue');
  return keys;
}
export function statusType(
  status: string,
  overdue = false,
): 'danger' | 'info' | 'primary' | 'success' | 'warning' {
  if (overdue || status === 'reversed') return 'danger';
  if (['pending', 'review', 'partial'].includes(status)) return 'warning';
  if (['approved', 'open'].includes(status)) return 'primary';
  if (['posted', 'settled', 'active', 'closed', 'matched'].includes(status))
    return 'success';
  return 'info';
}
const listFields: Record<string, string[]> = {
  expenses: ['date', 'partnerId', 'amount', 'deptId', 'category', 'dueDate'],
  loans: ['date', 'partnerId', 'amount', 'deptId', 'dueDate'],
  receivables: ['date', 'partnerId', 'amount', 'dueDate', 'deptId'],
  payables: ['date', 'partnerId', 'amount', 'dueDate', 'deptId'],
  payments: [
    'date',
    'direction',
    'partnerId',
    'amount',
    'accountId',
    'reference',
  ],
  invoices: [
    'date',
    'direction',
    'partnerId',
    'amount',
    'reference',
    'taxRate',
  ],
  budgets: ['deptId', 'category', 'amount', 'startDate', 'endDate'],
  journals: ['date', 'opening'],
  statements: ['date', 'direction', 'amount', 'accountId', 'reference'],
  accounts: ['bankName', 'bankNumber', 'subject'],
  subjects: ['code', 'category', 'direction'],
  partners: ['category', 'contact', 'taxId', 'bankName'],
  periods: [],
};
export function mainColumns(section: string, fields: FinanceField[]) {
  return (listFields[section] || []).flatMap((key) =>
    fields.filter((f) => f.key === key),
  );
}
export function fieldGroups(fields: FinanceField[]) {
  const groups = [
    {
      title: '基本信息',
      keys: [
        'name',
        'code',
        'month',
        'date',
        'opening',
        'deptId',
        'partnerId',
        'category',
        'direction',
        'taxId',
        'contact',
      ],
    },
    {
      title: '金额与结算',
      keys: [
        'amount',
        'taxAmount',
        'taxRate',
        'dueDate',
        'accountId',
        'subject',
        'cashflow',
        'reference',
        'startDate',
        'endDate',
        'bankName',
        'bankNumber',
      ],
    },
    {
      title: '关联与控制',
      keys: ['project', 'budgetId', 'advanceId', 'billId'],
    },
    { title: '明细与附件', keys: ['notes', 'receiptNumber', 'items', 'files'] },
  ];
  return groups
    .map((g) => ({
      title: g.title,
      fields: fields.filter((f) => g.keys.includes(f.key)),
    }))
    .filter((g) => g.fields.length);
}
export function dependentClears(changed: string, value: Record<string, any>) {
  const patch: Record<string, any> = {};
  if (['deptId', 'category'].includes(changed) && value.budgetId)
    patch.budgetId = '';
  if (['partnerId', 'direction'].includes(changed)) {
    if (value.advanceId) patch.advanceId = '';
    if (value.billId) patch.billId = '';
    if (value.allocations?.length) patch.allocations = [];
  }
  return patch;
}
export function optionLabel(kind: string, row: Record<string, any>) {
  if (kind === 'account')
    return [
      row.name,
      row.bankName,
      row.bankNumber ? `尾号 ${String(row.bankNumber).slice(-4)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  if (kind === 'partner')
    return [row.name, row.category].filter(Boolean).join(' · ');
  if (kind === 'subject') return `${row.code} ${row.name}`;
  return row.name;
}
