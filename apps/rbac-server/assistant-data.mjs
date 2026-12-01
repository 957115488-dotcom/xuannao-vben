import { assistantValues } from './assistant-values.mjs';
import { createHash } from 'node:crypto';
import { BUSINESS_MODULES } from './business-model.mjs';
import { HR_MODULES } from './hr-model.mjs';
import { FINANCE_DEFINITIONS } from './finance-model.mjs';
import { handleBusiness } from './business.mjs';
import { handleFinance } from './finance.mjs';
import { handleOa } from './oa.mjs';
import { handleEmployeeChanges } from './employee-changes.mjs';
import { isAdmin, projectResource, LABELS } from './engine.mjs';
import { filterTableRows } from './table-filters.mjs';
import { authorizedMenus } from './menus.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const basic = [
  ['customer', '客户档案', '/business/customer/customers'],
  ['project', '项目档案', '/business/delivery/projects'],
  ['document', '文档资料', '/rbac/resources'],
].map(([key, title, page]) => ({
  key: `resource.${key}`,
  title,
  page,
  type: key,
  fields: LABELS,
  family: 'resource',
}));
const oa = [
  ['employees', '员工档案'],
  ['attendance', '考勤记录'],
  ['leaves', '请假申请'],
  ['approvals', '请假待审批'],
].map(([key, title]) => ({
  key: `oa.${key}`,
  title,
  page: `/oa/${key}`,
  endpoint: `/api/oa/${key}`,
  family: 'oa',
}));
export const DATASETS = [
  ...basic,
  ...oa,
  {
    key: 'oa.employee-changes',
    title: '员工异动',
    page: '/oa/employee-changes',
    endpoint: '/api/oa/employee-changes',
    family: 'changes',
  },
  {
    key: 'notifications.mine',
    title: '我的站内通知',
    page: '/workbench',
    family: 'notifications',
    local: true,
  },
  ...BUSINESS_MODULES.map((module) => ({
    key: `business.${module.key}`,
    title: module.title,
    page: `/business/${module.area}/${module.key}`,
    endpoint: `/api/business/${module.key}`,
    family: 'business',
    fields: Object.fromEntries(module.fields.map((f) => [f.key, f.label])),
  })),
  ...Object.entries(HR_MODULES).map(([key, module]) => ({
    key: `hr.${key}`,
    title: module.title,
    page: `/oa/${key}`,
    endpoint: `/api/oa/hr/${key}`,
    family: 'oa',
  })),
  ...Object.entries(FINANCE_DEFINITIONS).map(([key, module]) => ({
    key: `finance.${key}`,
    title: module.title,
    page: `/business/finance/${key}`,
    endpoint: `/api/finance/${key}`,
    family: 'finance',
    fields: Object.fromEntries(module.fields.map((f) => [f.key, f.label])),
  })),
  ...[
    ['slips', '本人已发布工资条', 'my-payslips'],
    ['profiles', '薪资档案', 'salary-profiles'],
    ['batches', '工资批次', 'payroll-batches'],
    ['standards', '薪酬标准', 'salary-standards'],
  ].map(([key, title, page]) => ({
    key: `payroll.${key}`,
    title,
    page: `/oa/${page}`,
    endpoint: `/api/oa/payroll/${key}`,
    family: 'oa',
    local: true,
  })),
  ...[
    ['pending', '我的业务待办'],
    ['mine', '我负责的进行中事项'],
    ['soon', '七天内到期事项'],
    ['overdue', '逾期事项'],
    ['receivableReady', '待生成应收款'],
  ].map(([key, title]) => ({
    key: `workbench.${key}`,
    title,
    page: '/workbench',
    endpoint: '/api/business-workbench',
    group: key,
    family: 'business',
    local: true,
  })),
  ...[
    ['users', '账号管理'],
    ['roles', '角色权限'],
    ['depts', '权限部门'],
    ['grants', '资源授权'],
    ['audit', '审计记录（最近200条）'],
  ].map(([key, title]) => ({
    key: `system.${key}`,
    title,
    page: {
      users: '/rbac/organization/users',
      roles: '/rbac/access/roles',
      depts: '/rbac/organization/departments',
      grants: '/rbac/access/grants',
      audit: '/rbac/audit',
    }[key],
    family: 'system',
    local: true,
  })),
];
export const dataTool = {
  type: 'function',
  function: {
    name: 'read_platform_data',
    description: `只读查询当前账号有权访问的真实平台数据，可一次查询最多3个数据集。禁止SQL、URL及写操作。分页每页20条。查询自己的记录时用ownerId等于$currentUser（工资条和我的待办天然限定本人）。日期区间可用range筛选workDate、startDate、dueDate、date等字段；工资月份用period。查询单条用id筛选；无结果不代表记录不存在。数据集目录：${DATASETS.map((d) => `${d.key}=${d.title}`).join('；')}`,
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['queries', 'continueOperations'],
      properties: {
        continueOperations: {
          type: 'boolean',
          description:
            '本次查询是为了继续新增、修改、删除或流程操作时为true；仅查询展示时false。',
        },
        queries: {
          type: 'array',
          minItems: 1,
          maxItems: 3,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['dataset', 'keyword', 'page', 'filters'],
            properties: {
              dataset: { type: 'string', enum: DATASETS.map((d) => d.key) },
              keyword: {
                type: 'string',
                description: '名称等可见文本关键词；无则空字符串。',
              },
              page: { type: 'integer', minimum: 1, maximum: 100_000 },
              filters: {
                type: 'array',
                maxItems: 5,
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['field', 'operator', 'value', 'to'],
                  properties: {
                    field: { type: 'string' },
                    operator: {
                      type: 'string',
                      enum: ['eq', 'contains', 'range'],
                    },
                    value: { type: 'string' },
                    to: {
                      type: 'string',
                      description: '日期区间上界；其他筛选为空。',
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

export function validateDataQueries(input) {
  if (
    !input ||
    Object.keys(input).length !== 1 ||
    !Array.isArray(input.queries) ||
    input.queries.length === 0 ||
    input.queries.length > 3
  )
    fail(400, '业务查询参数无效');
  for (const query of input.queries) {
    if (
      !query ||
      Object.keys(query).some(
        (key) => !['dataset', 'keyword', 'page', 'filters'].includes(key),
      ) ||
      !DATASETS.some((d) => d.key === query.dataset) ||
      typeof query.keyword !== 'string' ||
      query.keyword.length > 200 ||
      !Number.isInteger(query.page) ||
      query.page < 1 ||
      query.page > 100_000 ||
      !Array.isArray(query.filters) ||
      query.filters.length > 5
    )
      fail(400, '业务查询参数无效');
    for (const f of query.filters) {
      if (
        !f ||
        Object.keys(f).some(
          (key) => !['field', 'operator', 'value', 'to'].includes(key),
        ) ||
        typeof f.field !== 'string' ||
        !/^[a-zA-Z][a-zA-Z0-9]{0,63}$/.test(f.field) ||
        ['constructor', 'prototype'].includes(f.field) ||
        !['eq', 'contains', 'range'].includes(f.operator) ||
        typeof f.value !== 'string' ||
        f.value.length > 200 ||
        typeof f.to !== 'string' ||
        f.to.length > 200
      )
        fail(400, '业务筛选参数无效');
      if (
        f.operator === 'range' &&
        (![f.value, f.to].every(
          (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)),
        ) ||
          f.value > f.to)
      )
        fail(400, '日期范围无效');
    }
  }
  return input.queries;
}

// Tool queries cannot invoke an arbitrary endpoint or a mutation, even via a future GET handler.
function readOnlyStore(store, state) {
  const deny = () => fail(403, '助手查询不允许修改数据');
  return {
    layout: store.layout,
    storage: store.storage,
    load: () => state,
    put: deny,
    remove: deny,
    transaction: deny,
    audit: deny,
    db: { prepare: deny, exec: deny },
  };
}
function sanitize(value, depth = 0) {
  if (depth > 6) return '[内容层级过深，请到页面查看]';
  if (typeof value === 'string')
    return value.length > 1000 ? `${value.slice(0, 1000)}…[已截断]` : value;
  if (Array.isArray(value))
    return value.slice(0, 20).map((item) => sanitize(item, depth + 1));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key]) =>
            !key.startsWith('_') &&
            !/password|token|secret|apiKey|credential|fileId|storagePath/i.test(
              key,
            ) &&
            !['files', 'attachments', 'capabilities'].includes(key),
        )
        .map(([key, item]) => [key, sanitize(item, depth + 1)]),
    );
  return value;
}
const fingerprint = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function readPlatformData(store, actor, queries) {
  const state = store.load();
  const allowedPaths = new Set();
  const collect = (routes) => {
    for (const route of routes) {
      allowedPaths.add(route.path);
      if (route.children) collect(route.children);
    }
  };
  collect(authorizedMenus(state, actor));
  const results = queries.map((query) => {
    const dataset = DATASETS.find((d) => d.key === query.dataset);
    const url = new URL(
      dataset.endpoint || '/api/assistant/read',
      'http://localhost',
    );
    url.searchParams.set('page', String(query.page));
    url.searchParams.set('size', '20');
    url.searchParams.set('q', query.keyword);
    const filters = query.filters.map((f) => ({
      keys: [f.field],
      keyword: f.operator === 'contains' ? f.value : '',
      values:
        f.operator === 'eq'
          ? [f.value === '$currentUser' ? actor.id : f.value]
          : [],
      ...(f.operator === 'range'
        ? { rangeType: 'date', min: f.value, max: f.to }
        : {}),
    }));
    url.searchParams.set('columnFilters', JSON.stringify(filters));
    let payload;
    const local = (items) => {
      let rows = filterTableRows(items, url);
      if (query.keyword)
        rows = rows.filter((row) =>
          Object.entries(row).some(
            ([key, value]) =>
              !key.startsWith('_') &&
              typeof value === 'string' &&
              value !== '***' &&
              value.toLowerCase().includes(query.keyword.toLowerCase()),
          ),
        );
      return {
        total: rows.length,
        items: rows.slice((query.page - 1) * 20, query.page * 20),
      };
    };
    try {
      if (dataset.family === 'resource')
        payload = local(
          state.resources
            .filter((r) => r.type === dataset.type)
            .map((r) => projectResource(state, actor, r))
            .filter(Boolean),
        );
      else if (dataset.family === 'notifications')
        payload = local(
          state.hr_records
            .filter(
              (r) =>
                r.type === 'user_notification' &&
                r.tenantId === actor.tenantId &&
                r.ownerId === actor.id &&
                !r.dismissed,
            )
            .map((r) =>
              Object.fromEntries(
                ['id', 'title', 'message', 'isRead', 'createdAt'].map((key) => [
                  key,
                  r[key],
                ]),
              ),
            ),
        );
      else if (dataset.family === 'system') {
        if (!isAdmin(state, actor))
          fail(403, '只有系统管理员可以查看系统管理数据');
        const key = dataset.key.split('.')[1];
        const rows =
          key === 'audit'
            ? store.db
                .prepare(
                  'SELECT id,time,actor,action,target FROM audit WHERE tenantId=? ORDER BY id DESC LIMIT 200',
                )
                .all(actor.tenantId)
            : state[key].filter((r) => r.tenantId === actor.tenantId);
        payload = local(
          rows.map((row) =>
            key === 'users'
              ? Object.fromEntries(
                  [
                    'id',
                    'username',
                    'realName',
                    'deptId',
                    'roleIds',
                    'enabled',
                  ].map((field) => [field, row[field]]),
                )
              : sanitize(row),
          ),
        );
      } else {
        const handler = {
          business: handleBusiness,
          oa: handleOa,
          finance: handleFinance,
          changes: handleEmployeeChanges,
        }[dataset.family];
        const handled = handler({
          path: url.pathname,
          method: 'GET',
          body: {},
          url,
          state,
          actor,
          store: readOnlyStore(store, state),
          readOnly: true,
          send: (data) => {
            payload = data;
          },
        });
        if (!handled || !payload) fail(404, '该业务查询尚不可用');
        if (dataset.local)
          payload = local(
            dataset.group ? payload[dataset.group] : payload.items,
          );
      }
      // Only projected business values go to the model. No attachment payloads or control metadata.
      const items = [];
      let budget = 0;
      let truncated = false;
      for (const row of payload.items) {
        let item = sanitize(assistantValues(dataset.key, row));
        let size = JSON.stringify(item).length;
        if (size > 8000) {
          const compact = {};
          const omitted = [];
          for (const [key, value] of Object.entries(item)) {
            if (
              JSON.stringify(compact).length + JSON.stringify(value).length >
              7000
            )
              omitted.push(key);
            else compact[key] = value;
          }
          item = {
            ...compact,
            omittedFields: omitted,
            contentNote: '此记录较长，部分字段请到来源页面查看。',
          };
          size = JSON.stringify(item).length;
          truncated = true;
        }
        if (budget + size > 16_000) break;
        items.push(item);
        budget += size;
      }
      return {
        dataset: dataset.key,
        title: dataset.title,
        filters: query.filters,
        keyword: query.keyword,
        page: query.page,
        pageSize: 20,
        total: payload.total,
        returned: items.length,
        hasMore: query.page * 20 < payload.total,
        truncated: truncated || items.length < payload.items.length,
        fieldLabels: dataset.fields,
        summary: sanitize(payload.summary),
        items,
        ...(allowedPaths.has(dataset.page) ? { path: dataset.page } : {}),
        note: '总数和汇总仅包含当前账号可见且满足筛选条件的记录与字段；本页不是全部数据。隐藏金额不计入汇总，不能据此判定业务金额为零。***代表脱敏；缺失字段不可推断。附件内容不在查询范围内；长文本、嵌套列表可能截断，请到来源页面查看完整内容。',
      };
    } catch (error) {
      if (![400, 403, 404, 405].includes(error.status)) throw error;
      return {
        dataset: dataset.key,
        title: dataset.title,
        error:
          error.status === 403
            ? '无权访问该数据或该读取需要页面处理。'
            : error.message,
      };
    }
  });
  return { results, version: fingerprint(results) };
}
