import {RESEARCH_FLOWS,researchSupplement} from './research-rules.mjs';
import {DELIVERY_FLOWS,deliverySupplement} from './delivery-rules.mjs';
import { PRODUCT_FLOWS, productResumeAction } from './product-flows.mjs';
import { stableId } from './snowflake.mjs';
import {researchReferenceExists} from './research-products.mjs';
import modules from '../web-ele/src/views/business/modules.json' with { type: 'json' };
import { isAdmin, rulesFor, userRoles, projectResource, policyAllowsAction } from './engine.mjs';
import { OFFICE_KEYS } from './office-rules.mjs';
import { FINANCE_TYPES, FINANCE_FIELDS, financeAll } from './finance-model.mjs';
import { executionParticipant } from './execution-rules.mjs';
import { collectionLedger, collectionCondition } from './receivable-rules.mjs';

export const BUSINESS_MODULES = modules;
export const BUSINESS_TYPES = [...modules.map((module) => module.type), ...FINANCE_TYPES];
export const BUSINESS_ACTIONS = [
  'read',
  'create',
  'update',
  'delete',
  'approve',
  'settle',
  'export',
  'review',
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
Object.assign(BUSINESS_FIELDS, FINANCE_FIELDS);
export const STATUS_LABELS = {
  paused: '已暂停',
  occurred: '风险已发生',
  converted: '已转商机',
  draft: '草稿',
  active: '进行中',
  pending: '待审批',
  approved: '已批准',
  review: '待验收',
  completed: '已完成',
  cancelled: '已取消',
  in_use: '领用中',
  inactive: '已停用',
  partial: '部分到货',
  repairing: '维修中',
  published: '已发布',
  archived: '已归档',
  signed: '已签署',
  effective: '已生效',
  terminated: '已终止',
  lost: '已输单',
  deployed: '已部署待验证',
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
  ...DELIVERY_FLOWS,
  ...PRODUCT_FLOWS,
  ...RESEARCH_FLOWS,
  salescatalog: [transition('enable','启用','draft','active'),transition('disable','停用','active','inactive'),transition('revise','重新维护','inactive','draft')],
  saleshandoff: [transition('submit','提交交接','draft','pending'),transition('withdraw','撤回','pending','draft'),transition('accept','确认接收','pending','completed'),transition('return','退回补充','pending','draft')],
  lead: [transition('start','开始跟进','draft','active'),transition('disqualify','判为无效','active','inactive')],
  activity: [transition('start','开始执行','draft','active'),transition('complete','登记跟进完成','active','completed')],
  care: [transition('start','受理处理','draft','active'),transition('submit','提交处理结果','active','review'),transition('approve','确认服务完成','review','completed','approve'),transition('reject','退回继续处理','review','active','approve')],
  salestarget: [...approval,transition('revise','调整本月目标','approved','draft','approve')],
  contractamendment: [...approval, transition('apply','执行合同调整','approved','completed'), transition('reassess','退回重新评估','approved','draft','approve')],
  testcase: [...approval, transition('revise','修订用例','approved','draft')],
  testrun: [transition('record','确认执行结果','draft','completed')],
  release: [...approval, transition('deploy','登记部署','approved','deployed'), transition('verify','确认上线验证','deployed','published','approve'), transition('rollback','登记回滚','deployed','draft'), transition('rollbackPublished','已上线版本回滚','published','draft','approve'), transition('reassess','退回补全发布资料','approved','draft','approve'), transition('legacy','补全历史发布资料','completed','draft')],
  acceptance: [transition('submit','提交客户验收','draft','review'), transition('resubmit','提交复验','active','review'), transition('approve','确认客户验收通过','review','completed','approve'), transition('reject','退回整改','review','active','approve'), transition('legacy','补全历史验收资料','approved','active')],
  change: [...approval, transition('apply','执行项目变更','approved','completed'), transition('reassess','退回重新评估','approved','draft','approve')],
  contract: [
    ...approval,
    transition('sign', '确认客户签署', 'approved', 'signed'),
    transition('activate', '确认合同生效', 'signed', 'effective', 'approve'),
    transition('complete', '确认履约完成', 'effective', 'completed'),
    transition('terminate', '终止合同', 'effective', 'terminated', 'approve'),
  ],
  office: [],
  registry: [],
  approval: [...approval, completion],
  payment: [
    ...approval,
    transition('revise','调整付款计划','approved','draft'),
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
    transition('reopen', '关闭后重新打开', 'completed', 'active'),
  ],
  opportunity: [
    transition('start', '开始跟进', 'draft', 'active'),
    transition('win', '登记赢单', 'active', 'completed'),
    transition('lose', '登记输单', 'active', 'lost'),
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
  if(row.legacyResourceId && !isAdmin(state,actor)) {
    const officeRules=rulesFor(state,actor,row,action).filter(p=>['all','dept','dept_tree','custom'].includes(p.scope));
    if(officeRules.length)return officeRules;
    const old=state.resources.find(r=>r.id===row.legacyResourceId&&r.tenantId===actor.tenantId&&r.type==='document');
    if(!old)return [];
    return rulesFor(state,actor,old,action).map(p=>({...p,fields:Object.fromEntries(Object.keys(BUSINESS_FIELDS[row.type]).map(k=>[k,p.fields?.[['name','notes','deptId','ownerId','status'].includes(k)?k:'name']||{read:'hidden',write:false}]))}));
  }
  if(!isAdmin(state,actor) && (['biz_saleshandoffs','biz_producthandoffs'].includes(row.type)&&row.receiverId===actor.id&&['read','update'].includes(action)||row.type==='biz_productreviews'&&row.reviewerId===actor.id&&['read','approve'].includes(action)))return userRoles(state,actor).flatMap(role=>{const policy=role.policies?.[row.type];return policyAllowsAction(policy,action)?[policy]:[];});
  if(action==='read' && row.type==='biz_officecontracts' && row.paymentPlans?.some(p=>p.handlerId===actor.id&&p.status!=='cancelled'))return [{fields:Object.fromEntries(Object.keys(BUSINESS_FIELDS[row.type]).map(k=>[k,{read:'full',write:false}]))}];
  if (action === 'read' && (['biz_services', 'biz_handovers'].includes(row.type) && row.handlerId === actor.id || row.type==='biz_handovers' && row.tasks?.some(t=>t.handlerId===actor.id) || row.type==='biz_meetings' && ['approved','completed','cancelled'].includes(row.status) && row.memberIds?.includes(actor.id)))
    return [{ fields: Object.fromEntries(Object.keys(BUSINESS_FIELDS[row.type]).map(k => [k, { read: 'full', write: false }])) }];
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
  const rules = rulesFor(state, actor, row, action);
  return executionParticipant(state, actor, row, action)
    ? [...rules, ...userRoles(state, actor).flatMap(role => {
      const policy = role.policies?.[row.type];
      return policyAllowsAction(policy,action) ? [{ ...policy, source: `${role.name} · 明确指派` }] : [];
    })]
    : rules;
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
    .filter((field) => !field.readonly &&
      rules.some(
        (rule) =>
          rule.fields?.[field.key]?.read === 'full' &&
          rule.fields[field.key].write,
      ),
    )
    .map((field) => field.key);
}
export function contractSupplementFields(row) {
  if(row.type==='biz_productreviews'&&row.status==='pending')return ['conclusion','actionItems'];
  if(deliverySupplement(row).length)return deliverySupplement(row);
  if(researchSupplement(row).length)return researchSupplement(row);
  if (row.type === 'biz_acceptances' && row.status === 'review') return ['acceptanceItems','customerContact','confirmedDate','files','criteria','dueDate'];
  if (row.type === 'biz_releases') {
    if (row.status === 'approved') return ['deploymentRecord','files'];
    if (row.status === 'deployed') return ['verification','files'];
  }
  if (row.type === 'biz_defects' && row.status === 'review') return ['regressionResult','files'];
  return row.type === 'biz_contracts' && ['approved', 'signed'].includes(row.status)
    ? [...(row.status === 'approved' ? ['signedDate', 'files'] : []), ...(!row.scope ? ['scope'] : [])]
    : [];
}
export function transitions(state, actor, row, module) {
  if (OFFICE_KEYS.has(module.key)) return [];
  const steps = [...FLOWS[module.flow]];
  if (module.flow !== 'productcatalog' && (module.flow !== 'projectinitiation' || row.status === 'draft') && ['draft', 'active', 'approved'].includes(row.status))
    steps.push(transition('cancel', '取消单据', row.status, 'cancelled'));
  return steps.filter(
    (step) =>
      step.from === row.status &&
      !(module.flow==='productcatalog' && step.key.startsWith('resume_') && step.key!==productResumeAction(row)) &&
      !(['saleshandoffs','producthandoffs','operationhandovers'].includes(module.key) && ['accept','return'].includes(step.key) && row.receiverId!==actor.id) &&
      !(module.key==='productreviews' && ['approve','reject'].includes(step.key) && row.reviewerId!==actor.id) &&
      !(module.key === 'contracts' && step.key === 'terminate') &&
      !(module.key === 'collections' && row.settlementMode === 'finance' && step.key === 'settle') &&
      businessRules(state, actor, row, step.permission).length &&
      (step.permission !== 'approve' || (row.ownerId !== actor.id && row.assigneeId !== actor.id)) &&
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
          : ['followups','assignmentHistory'].includes(key) ? row[key] || [] : key === 'createdBy' ? row.createdBy || row.ownerId : row[key];
    if (mode === 'mask') result[key] = '***';
  }
  for (const key of ['baseline','appliedPlan']) if (result[key] && result[key] !== '***') {
    if (row.type === 'biz_contractamendments') {
      const contract=state.hr_records.find(r=>r.id===row.contractId && r.tenantId===actor.tenantId && r.type==='biz_contracts');
      const allowed=contract && fieldModes(businessRules(state,actor,contract,'read'),contract.type).amount==='full';
      if(!allowed)result[key]={};
      continue;
    }
    const project = state.resources.find(p => p.id === row.projectId && p.tenantId === actor.tenantId);
    const visible = project && projectResource(state,actor,project);
    result[key] = Object.fromEntries(Object.entries(result[key]).filter(([field]) => visible && Object.hasOwn(visible,field) && visible[field] !== '***'));
  }
  if(row.type==='biz_contracts' && modes.paymentSummary==='full' && modes.amount==='full')result.paymentSummary={available:true};
  if(row.type==='biz_collections' && modes.settlementSummary==='full' && modes.amount==='full' && modes.contractId==='full') {
    const ledger=collectionLedger(state,row),condition=collectionCondition(state,row);
    result.settlementSummary={...condition,receivable:ledger.receivable,paid:ledger.paid,remaining:ledger.remaining,generated:ledger.bills.length>0};
    if(action==='read')result.canGenerateReceivable=condition.ready && !ledger.bills.length && financeAll(state,actor,'fin_bill','create');
  }
  if(row.type==='biz_collections' && action==='read') {
    result.canRemind=row.status!=='cancelled' && modes.reminderHistory==='full' && writable(businessRules(state,actor,row,'update'),module).includes('notes');
    result.canConfirmCondition=modes.conditionType==='full' && row.conditionType==='其他约定' && row.status==='approved' && actor.id!==row.ownerId && actor.id!==row.assigneeId && businessRules(state,actor,row,'approve').length>0;
  }
  if (Array.isArray(result.acceptanceRounds)) result.acceptanceRounds = result.acceptanceRounds.map(round => ({
    at: round.at, actor: round.actor, result: round.result,
    ...(modes.acceptanceItems === 'full' ? {items:round.items} : {}),
    ...(modes.customerContact === 'full' ? {customerContact:round.customerContact} : {}),
    ...(modes.confirmedDate === 'full' ? {confirmedDate:round.confirmedDate} : {}),
    ...(modes.files === 'full' ? {files:(round.files || []).map(({id,name,size})=>({id,name,size}))} : {}),
  }));
  if (result.caseSnapshot && result.caseSnapshot !== '***') {
    const testcase = state.hr_records.find(r => r.id === row.testcaseId && r.tenantId === actor.tenantId && r.type === 'biz_testcases');
    const caseRules = testcase ? businessRules(state,actor,testcase,'read') : [];
    const caseModes = caseRules.length ? fieldModes(caseRules,'biz_testcases') : {};
    result.caseSnapshot = caseRules.length && modes.testcaseId === 'full' ? Object.fromEntries(Object.entries(result.caseSnapshot).filter(([key]) => ['id','version'].includes(key) || caseModes[key] === 'full')) : {};
  }
  if (row.type === 'biz_supplies' && modes.stock === 'full') result.stock = state.hr_records.filter(e => e.type === 'office_event' && e.tenantId === actor.tenantId && e.stockId === row.id).reduce((n,e)=>n+(e.delta||0),0);
  if (row.type === 'biz_officecontracts' && modes.daysRemaining === 'full') result.daysRemaining = Math.ceil((Date.parse(row.endDate+'T23:59:59+08:00')-Date.now())/86400000);
  if (['customer','sales','product','research','delivery'].includes(module.area)) {
    const ids = new Set(module.fields.filter(f => ['member','members'].includes(f.kind) && modes[f.key] === 'full').flatMap(f => Array.isArray(result[f.key]) ? result[f.key] : [result[f.key]]));
    result._memberNames = Object.fromEntries(state.users.filter(u => u.tenantId === actor.tenantId && ids.has(u.id)).map(u => [u.id,u.realName]));
  }
  if (action === 'read') {
    result.history = (row.history || []).map(({ note, ...entry }) => ({
      ...entry,
      ...(modes.notes === 'full' ? { note } : {}),
    }));
    result._access = {
      ...(module.area==='research' ? {
        deletable: row.status==='draft' && !!businessRules(state,actor,row,'delete').length && !researchReferenceExists(state,row),
        deleteReason: !businessRules(state,actor,row,'delete').length ? '' : row.status!=='draft' ? '仅未提交的草稿可以删除' : researchReferenceExists(state,row) ? '已有业务记录引用，不能删除' : '',
      } : {}),
      legalReview: ['contracts','contractamendments'].includes(module.key) && ['draft','pending'].includes(row.status) && row.ownerId!==actor.id && !!businessRules(state,actor,row,'review').length,
      writable: (['productportfolio','projectinitiations'].includes(module.key) ? row.status==='draft' : ['draft', 'active'].includes(row.status))
        ? writable(businessRules(state, actor, row, 'update'), module)
        : contractSupplementFields(row).length
          ? writable(businessRules(state, actor, row, 'update'), module).filter(key => contractSupplementFields(row).includes(key))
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
      if (!['staff', 'manager'].includes(role.code || role.id)) continue;
      const policies = { ...role.policies };
      for (const module of modules) {
        if (policies[module.type]) continue;
        policies[module.type] = {
          scope: (role.code || role.id) === 'manager' ? 'dept_tree' : 'self',
          deptIds: [],
          actions: [
            'read',
            'create',
            'update',
            'export',
            ...((role.code || role.id) === 'manager' ? ['approve'] : []),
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
      const id = stableId(store, `business-finance-${tenantId}`);
      if (state.roles.some((role) => role.id === id)) continue;
      store.put('roles', {
        id,
        code: `business-finance-${tenantId}`,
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
