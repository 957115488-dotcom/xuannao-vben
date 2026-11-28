import modules from '../web-ele/src/views/business/modules.json' with { type: 'json' };
import { isAdmin, rulesFor } from './engine.mjs';

export const BUSINESS_MODULES = modules;
export const BUSINESS_TYPES = modules.map((module) => module.type);
export const BUSINESS_ACTIONS = [
  'read',
  'create',
  'update',
  'approve',
  'settle',
  'export',
];
export const BUSINESS_FIELDS = Object.fromEntries(
  modules.map((module) => [
    module.type,
    Object.fromEntries([
      ...module.fields.map((field) => [field.key, field.label]),
      ['ownerId', '负责人'],
      ['status', '状态'],
      ['amount', '金额'],
      ['createdAt', '创建时间'],
      ['updatedAt', '更新时间'],
    ]),
  ]),
);
export const STATUS_LABELS = {
  draft: '草稿',
  active: '进行中',
  pending: '待审批',
  approved: '已批准',
  review: '待验收',
  completed: '已完成',
  cancelled: '已取消',
  in_use: '领用中',
};
const transition = (key, label, from, to, permission = 'update') => ({
  key,
  label,
  from,
  to,
  permission,
});
const approval = [
  transition('submit', '提交审批', 'draft', 'pending'),
  transition('approve', '批准', 'pending', 'approved', 'approve'),
  transition('reject', '退回修改', 'pending', 'draft', 'approve'),
  transition('withdraw', '撤回', 'pending', 'draft'),
];
const completion = transition('complete', '确认完成', 'approved', 'completed');
export const FLOWS = {
  approval: [...approval, completion],
  payment: [
    ...approval,
    transition('settle', '登记结算', 'approved', 'completed', 'settle'),
  ],
  invoice: [
    ...approval,
    transition('issue', '登记开票', 'approved', 'completed', 'settle'),
  ],
  purchase: [
    ...approval,
    transition('receive', '确认到货验收', 'approved', 'completed'),
  ],
  seal: [...approval, transition('stamp', '登记用印', 'approved', 'completed')],
  quote: [
    ...approval,
    transition('accept', '登记客户接受', 'approved', 'completed'),
  ],
  task: [
    transition('start', '开始执行', 'draft', 'active'),
    transition('submit', '提交验收', 'active', 'review'),
    transition('approve', '验收通过', 'review', 'completed', 'approve'),
    transition('reject', '退回处理', 'review', 'active', 'approve'),
  ],
  defect: [
    transition('start', '开始修复', 'draft', 'active'),
    transition('submit', '提交回归', 'active', 'review'),
    transition('approve', '回归通过', 'review', 'completed', 'approve'),
    transition('reject', '重新打开', 'review', 'active', 'approve'),
  ],
  opportunity: [
    transition('start', '开始跟进', 'draft', 'active'),
    transition('win', '登记赢单', 'active', 'completed'),
  ],
  asset: [
    ...approval,
    transition('checkout', '确认领用', 'approved', 'in_use'),
    transition('return', '确认归还', 'in_use', 'approved'),
    transition('retire', '报废', 'approved', 'completed', 'approve'),
  ],
  meeting: [transition('reserve', '确认预约', 'draft', 'approved'), completion],
};
export function businessRules(state, actor, row, action) {
  if (row.tenantId !== actor.tenantId || !actor.enabled) return [];
  if (isAdmin(state, actor))
    return [
      {
        fields: Object.fromEntries(
          Object.keys(BUSINESS_FIELDS[row.type]).map((key) => [
            key,
            { read: 'full', write: true },
          ]),
        ),
      },
    ];
  return rulesFor(state, actor, row, action);
}
export function fieldModes(rules, type) {
  return Object.fromEntries(
    Object.keys(BUSINESS_FIELDS[type]).map((key) => {
      const modes = rules.map((rule) => rule.fields?.[key]?.read);
      return [
        key,
        modes.includes('full')
          ? 'full'
          : modes.includes('mask')
            ? 'mask'
            : 'hidden',
      ];
    }),
  );
}
export function writable(rules, module) {
  return module.fields
    .filter((field) =>
      rules.some(
        (rule) =>
          rule.fields?.[field.key]?.read === 'full' &&
          rule.fields[field.key].write,
      ),
    )
    .map((field) => field.key);
}
export function transitions(state, actor, row, module) {
  const steps = [...FLOWS[module.flow]];
  if (['draft', 'active', 'approved'].includes(row.status))
    steps.push(transition('cancel', '取消单据', row.status, 'cancelled'));
  return steps.filter(
    (step) =>
      step.from === row.status &&
      businessRules(state, actor, row, step.permission).length &&
      (step.permission !== 'approve' || row.ownerId !== actor.id) &&
      (step.key !== 'withdraw' || row.ownerId === actor.id),
  );
}
export function projectBusiness(state, actor, row, module, action = 'read') {
  const rules = businessRules(state, actor, row, action);
  if (!rules.length) return null;
  const modes = fieldModes(rules, row.type);
  const result = { id: row.id, type: row.type, version: row.version };
  for (const [key, mode] of Object.entries(modes)) {
    if (mode === 'full')
      result[key] =
        key === 'files'
          ? (row.files || []).map(({ data, ...file }) => file)
          : row[key];
    if (mode === 'mask') result[key] = '***';
  }
  if (action === 'read') {
    result.history = (row.history || []).map(({ note, ...entry }) => ({
      ...entry,
      ...(modes.notes === 'full' ? { note } : {}),
    }));
    result._access = {
      writable: ['draft', 'active'].includes(row.status)
        ? writable(businessRules(state, actor, row, 'update'), module)
        : [],
      transitions: transitions(state, actor, row, module),
      export: !!businessRules(state, actor, row, 'export').length,
    };
  }
  return result;
}

export function migrateBusiness(store) {
  if (
    store.db
      .prepare('SELECT id FROM module_migrations WHERE id=?')
      .get('business-v1')
  )
    return;
  store.transaction(() => {
    const state = store.load();
    for (const role of state.roles) {
      if (!['staff', 'manager'].includes(role.id)) continue;
      const policies = { ...role.policies };
      for (const module of modules) {
        if (policies[module.type]) continue;
        policies[module.type] = {
          scope: role.id === 'manager' ? 'dept_tree' : 'self',
          deptIds: [],
          actions: [
            'read',
            'create',
            'update',
            'export',
            ...(role.id === 'manager' ? ['approve'] : []),
          ],
          fields: Object.fromEntries(
            Object.keys(BUSINESS_FIELDS[module.type]).map((key) => [
              key,
              {
                read: 'full',
                write: module.fields.some((field) => field.key === key),
              },
            ]),
          ),
        };
      }
      store.put('roles', { ...role, policies });
    }
    for (const tenantId of new Set(state.users.map((user) => user.tenantId))) {
      const id = `business-finance-${tenantId}`;
      if (state.roles.some((role) => role.id === id)) continue;
      store.put('roles', {
        id,
        tenantId,
        name: '业务财务结算',
        enabled: true,
        description:
          '查看财务单据并登记结算、开票；需管理员分配，不自动授予用户。',
        policies: Object.fromEntries(
          modules
            .filter(
              (module) =>
                module.area === 'finance' || module.key === 'collections',
            )
            .map((module) => [
              module.type,
              {
                scope: 'all',
                deptIds: [],
                actions: ['read', 'settle', 'export'],
                fields: Object.fromEntries(
                  Object.keys(BUSINESS_FIELDS[module.type]).map((key) => [
                    key,
                    { read: 'full', write: false },
                  ]),
                ),
              },
            ]),
        ),
      });
    }
    store.db
      .prepare('INSERT INTO module_migrations(id) VALUES (?)')
      .run('business-v1');
  });
}
