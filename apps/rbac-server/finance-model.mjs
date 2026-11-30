import { stableId } from './snowflake.mjs';
import { isAdmin, rulesFor } from './engine.mjs';

const f = (key, label, kind = 'text', required = true, options) => ({
  key,
  label,
  kind,
  required,
  ...(options ? { options } : {}),
});
const date = f('date', '业务日期', 'date');
const dept = f('deptId', '所属部门', 'department');
const note = f('notes', '摘要 / 说明', 'textarea');
export const FINANCE_DEFINITIONS = {
  partners: {
    title: '往来单位',
    type: 'fin_partner',
    master: true,
    fields: [
      f('name', '名称'),
      f('category', '类别', 'select', true, ['客户', '供应商', '员工', '其他']),
      f('taxId', '税号', 'text', false),
      f('bankName', '开户行', 'text', false),
      f('bankNumber', '收付款账号', 'text', false),
      f('contact', '联系人', 'text', false),
    ],
  },
  accounts: {
    title: '资金账户',
    type: 'fin_account',
    master: true,
    fields: [
      f('name', '账户名称'),
      f('bankName', '开户行'),
      f('bankNumber', '账号'),
      f('subject', '会计科目', 'subject'),
      f('notes', '说明', 'textarea', false),
    ],
  },
  subjects: {
    title: '会计科目',
    type: 'fin_subject',
    master: true,
    fields: [
      f('code', '科目编码'),
      f('name', '科目名称'),
      f('category', '报表分类', 'select', true, [
        '资产',
        '负债',
        '权益',
        '收入',
        '成本',
        '费用',
      ]),
      f('direction', '余额方向', 'select', true, ['借', '贷']),
    ],
  },
  receivables: { title: '应收管理', type: 'fin_bill', kind: 'receivable' },
  payables: { title: '应付管理', type: 'fin_bill', kind: 'payable' },
  expenses: { title: '费用报销', type: 'fin_bill', kind: 'expense' },
  loans: { title: '借款与备用金', type: 'fin_bill', kind: 'loan' },
  payments: {
    title: '收付款与核销',
    type: 'fin_payment',
    fields: [
      f('name', '收付款摘要'),
      date,
      f('direction', '收支方向', 'select', true, ['收款', '付款']),
      f('partnerId', '往来单位 / 员工', 'partner'),
      f('accountId', '资金账户', 'account'),
      f('amount', '本次实际金额', 'money'),
      f('reference', '银行流水 / 结算凭证号'),
      f('cashflow', '现金流分类', 'select', true, ['经营', '投资', '筹资']),
      note,
    ],
  },
  invoices: {
    title: '进销项发票',
    type: 'fin_invoice',
    fields: [
      f('name', '发票摘要'),
      date,
      f('direction', '进销项', 'select', true, ['销项', '进项']),
      f('partnerId', '购销方', 'partner'),
      f('reference', '发票号码'),
      f('billId', '关联应收 / 应付 / 报销', 'bill'),
      f('amount', '价税合计', 'money'),
      f('taxRate', '税率（%）', 'rate'),
      note,
    ],
  },
  budgets: {
    title: '预算控制',
    type: 'fin_budget',
    fields: [
      f('name', '预算名称'),
      dept,
      f('category', '费用类别', 'select', true, [
        '差旅',
        '交通',
        '办公',
        '招待',
        '采购',
        '薪资',
        '其他',
      ]),
      f('startDate', '开始日期', 'date'),
      f('endDate', '结束日期', 'date'),
      f('amount', '预算金额', 'money'),
      note,
    ],
  },
  journals: {
    title: '会计凭证',
    type: 'fin_journal',
    fields: [
      f('name', '凭证摘要'),
      date,
      f('opening', '凭证类型', 'select', true, ['普通', '期初']),
      note,
    ],
  },
  statements: {
    title: '银行对账',
    type: 'fin_statement',
    fields: [
      f('name', '流水摘要'),
      date,
      f('accountId', '资金账户', 'account'),
      f('direction', '收支方向', 'select', true, ['收款', '付款']),
      f('amount', '发生额', 'money'),
      f('reference', '银行流水号'),
    ],
  },
  periods: {
    title: '会计期间',
    type: 'fin_period',
    fields: [f('month', '会计月份', 'month')],
  },
};
const billFields = [
  f('name', '单据摘要'),
  date,
  dept,
  f('partnerId', '往来单位 / 员工', 'partner'),
  f('amount', '含税金额', 'money'),
  f('dueDate', '到期日', 'date'),
  f('category', '费用类别', 'select', true, [
    '差旅',
    '交通',
    '办公',
    '招待',
    '采购',
    '薪资',
    '其他',
  ]),
  f('subject', '业务科目', 'subject'),
  f('taxAmount', '税额', 'money', false),
  f('project', '项目 / 成本中心', 'text', false),
  f('budgetId', '关联预算', 'budget', false),
  f('advanceId', '冲抵借款', 'bill', false),
  note,
];
for (const def of Object.values(FINANCE_DEFINITIONS))
  if (def.type === 'fin_bill') def.fields = billFields;
FINANCE_DEFINITIONS.expenses.fields = [
  ...billFields,
  f('receiptNumber', '报销票据号码', 'text', false),
  f('items', '费用明细', 'items', false),
];
for (const def of Object.values(FINANCE_DEFINITIONS))
  if (
    ['fin_bill', 'fin_payment', 'fin_invoice', 'fin_journal'].includes(def.type)
  )
    def.fields = [...def.fields, f('files', '票据 / 凭证附件', 'files', false)];
export const FINANCE_TYPES = [
  ...new Set(Object.values(FINANCE_DEFINITIONS).map((d) => d.type)),
];
export const FINANCE_FIELDS = Object.fromEntries(
  FINANCE_TYPES.map((type) => [
    type,
    Object.fromEntries(
      [
        ...new Set(
          Object.values(FINANCE_DEFINITIONS)
            .filter((d) => d.type === type)
            .flatMap((d) => d.fields.map((f) => f.key))
            .concat(['status', 'ownerId', 'amount', 'date', 'notes', 'deptId']),
        ),
      ].map((k) => [
        k,
        Object.values(FINANCE_DEFINITIONS)
          .flatMap((d) => d.fields)
          .find((f) => f.key === k)?.label ||
          {
            status: '状态',
            ownerId: '制单人',
            amount: '金额',
            date: '业务日期',
            notes: '说明',
            deptId: '所属部门',
          }[k] ||
          k,
      ]),
    ),
  ]),
);
export const CHART = [
  ['1001', '库存现金', '资产', '借'],
  ['1002', '银行存款', '资产', '借'],
  ['1122', '应收账款', '资产', '借'],
  ['1123', '预付账款', '资产', '借'],
  ['1221', '其他应收款', '资产', '借'],
  ['1405', '库存商品', '资产', '借'],
  ['1601', '固定资产', '资产', '借'],
  ['1602', '累计折旧', '资产', '贷'],
  ['2202', '应付账款', '负债', '贷'],
  ['2203', '预收账款', '负债', '贷'],
  ['2211', '应付职工薪酬', '负债', '贷'],
  ['222101', '应交税费－进项税额', '负债', '借'],
  ['222102', '应交税费－销项税额', '负债', '贷'],
  ['222103', '应交税费－代扣个人所得税', '负债', '贷'],
  ['2241', '其他应付款', '负债', '贷'],
  ['4001', '实收资本', '权益', '贷'],
  ['4103', '本年利润', '权益', '贷'],
  ['4104', '利润分配', '权益', '贷'],
  ['6001', '主营业务收入', '收入', '贷'],
  ['6051', '其他业务收入', '收入', '贷'],
  ['6401', '主营业务成本', '成本', '借'],
  ['6601', '销售费用', '费用', '借'],
  ['6602', '管理费用', '费用', '借'],
  ['6603', '财务费用', '费用', '借'],
  ['6801', '所得税费用', '费用', '借'],
];
export const FINANCE_STATUS = {
  active: '启用',
  inactive: '停用',
  draft: '草稿',
  pending: '业务审核',
  review: '财务复核',
  approved: '待记账',
  posted: '已记账',
  partial: '部分结算',
  settled: '已结清',
  cancelled: '已作废',
  reversed: '已冲销',
  open: '未结账',
  closed: '已结账',
  matched: '已匹配',
};
export function financeAllowed(state, actor, row, action) {
  if (!actor.enabled || row.tenantId !== actor.tenantId) return false;
  if (isAdmin(state, actor)) return true;
  // Monetary actions require one complete policy; never combine partially visible fields.
  return rulesFor(state, actor, row, action).some(
    (r) =>
      !(
        r.scope === 'self' &&
        ['create', 'update'].includes(action) &&
        row.type === 'fin_bill' &&
        !['expense', 'loan'].includes(row.kind)
      ) &&
      !(
        r.scope === 'self' &&
        ['create', 'update'].includes(action) &&
        row.type === 'fin_bill' &&
        (row.deptId !== actor.deptId ||
          (row.partnerId &&
            !state.hr_records.some(
              (p) =>
                p.type === 'fin_partner' &&
                p.id === row.partnerId &&
                p.ownerId === actor.id &&
                p.tenantId === actor.tenantId,
            )))
      ) &&
      Object.keys(FINANCE_FIELDS[row.type] || {}).every(
        (k) => r.fields?.[k]?.read === 'full',
      ),
  );
}
export function financeAll(state, actor, type, action = 'read') {
  actor = state.users.find(
    (u) => u.id === actor.id && u.tenantId === actor.tenantId && u.enabled,
  );
  if (!actor) return false;
  if (isAdmin(state, actor)) return true;
  return state.roles.some(
    (r) =>
      r.tenantId === actor.tenantId &&
      r.enabled &&
      actor.roleIds.includes(r.id) &&
      r.policies?.[type]?.scope === 'all' &&
      r.policies[type].actions.includes(action) &&
      Object.keys(FINANCE_FIELDS[type] || {}).every(
        (k) => r.policies[type].fields?.[k]?.read === 'full',
      ),
  );
}
export function migrateFinance(store) {
  store.transaction(() => {
    const s = store.load();
    for (const role of s.roles.filter((r) =>
      ['staff', 'manager'].includes(r.id),
    )) {
      const policies = structuredClone(role.policies);
      const add = (type, scope, actions) => {
        if (!policies[type])
          policies[type] = {
            scope,
            actions,
            deptIds: [],
            fields: Object.fromEntries(
              Object.keys(FINANCE_FIELDS[type]).map((k) => [
                k,
                { read: 'full', write: actions.includes('update') },
              ]),
            ),
          };
        else if (
          policies[type].scope === scope &&
          Object.values(policies[type].fields || {}).every(
            (f) => f.read === 'full',
          )
        ) {
          for (const key of Object.keys(FINANCE_FIELDS[type]))
            policies[type].fields[key] ??= {
              read: 'full',
              write: policies[type].actions.includes('update'),
            };
        }
      };
      add('fin_bill', 'self', ['read', 'create', 'update', 'export']);
      add('fin_partner', 'self', ['read', 'create', 'update']);
      add('fin_subject', 'all', ['read']);
      add('fin_budget', 'dept', ['read']);
      if (JSON.stringify(policies) !== JSON.stringify(role.policies))
        store.put('roles', { ...role, policies });
    }
    for (const user of s.users.filter(
      (u) =>
        u.enabled && u.roleIds.some((id) => s.roles.some(role => role.id === id && ['staff', 'manager'].includes(role.code || role.id))),
    )) {
      const id = stableId(store, `finance:${user.tenantId}:employee:${user.id}`);
      if (!s.hr_records.some((r) => r.id === id))
        store.put('hr_records', {
          id,
          tenantId: user.tenantId,
          type: 'fin_partner',
          ownerId: user.id,
          deptId: user.deptId,
          name: user.realName,
          category: '员工',
          taxId: '',
          bankName: '',
          bankNumber: '',
          contact: '',
          status: 'active',
          version: 1,
        });
    }
    for (const tenantId of new Set(s.users.map((u) => u.tenantId))) {
      for (const [code, name, category, direction] of CHART) {
        const id = stableId(store, `finance:${tenantId}:subject:${code}`);
        if (!s.hr_records.some((r) => r.id === id))
          store.put('hr_records', {
            id,
            tenantId,
            type: 'fin_subject',
            code,
            name,
            category,
            direction,
            status: 'active',
            version: 1,
            ownerId: '',
            deptId: '',
          });
      }
      for (const [key, name, actions] of [
        ['clerk', '财务制单', ['read', 'create', 'update', 'export']],
        ['reviewer', '财务审核', ['read', 'approve', 'export']],
        [
          'cashier',
          '财务出纳',
          ['read', 'create', 'update', 'settle', 'export'],
        ],
        [
          'accountant',
          '财务会计',
          ['read', 'create', 'update', 'approve', 'settle', 'export'],
        ],
      ]) {
        const id = stableId(store, `finance-${key}-${tenantId}`);
        const existing = s.roles.find((r) => r.id === id);
        if (existing) {
          const policies = structuredClone(existing.policies);
          for (const [type, policy] of Object.entries(policies))
            if (FINANCE_FIELDS[type])
              for (const field of Object.keys(FINANCE_FIELDS[type]))
                if (!policy.fields[field])
                  policy.fields[field] = {
                    read: 'full',
                    write: policy.actions.includes('update'),
                  };
          if (JSON.stringify(policies) !== JSON.stringify(existing.policies))
            store.put('roles', { ...existing, policies });
          continue;
        }
        store.put('roles', {
          id,
          tenantId,
          name,
          enabled: true,
          description: '企业财务模块专用权限；制单人与审核人分离。',
          policies: Object.fromEntries(
            FINANCE_TYPES.map((type) => [
              type,
              {
                scope: 'all',
                deptIds: [],
                actions:
                  key === 'cashier' &&
                  !['fin_payment', 'fin_statement'].includes(type)
                    ? ['read']
                    : actions,
                fields: Object.fromEntries(
                  Object.keys(FINANCE_FIELDS[type]).map((k) => [
                    k,
                    { read: 'full', write: actions.includes('update') },
                  ]),
                ),
              },
            ]),
          ),
        });
      }
    }
  });
}
