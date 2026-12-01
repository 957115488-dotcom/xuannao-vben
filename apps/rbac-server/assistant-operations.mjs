import {
  TYPES,
  FIELDS,
  LABELS,
  ACTIONS,
  SCOPES,
  projectResource,
  isAdmin,
  rulesFor,
  writableFields,
} from './engine.mjs';
import { OA_FIELDS, OA_ACTIONS } from './oa-model.mjs';
import { BUSINESS_FIELDS, BUSINESS_ACTIONS } from './business-model.mjs';
import { assistantValues } from './assistant-values.mjs';
import { validatePassword } from './password-policy.mjs';
import { isPlaceholder } from './assistant-quality.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { OPERATION_CATALOG } from './assistant-operation-catalog.mjs';
import { assistantContext } from './assistant-context.mjs';
import { readPlatformData } from './assistant-data.mjs';
import { intakeCustomer } from './crm.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const object = (v) => v && typeof v === 'object' && !Array.isArray(v);
const hash = (v) =>
  createHash('sha256')
    .update(JSON.stringify(v) || 'null')
    .digest('hex');
const getDataset = (key) =>
  OPERATION_CATALOG.find((d) => d.key === key) || fail(400, '业务模块无效');
const idValid = (id) =>
  typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id);
// Native endpoints project their own field permissions. Never forward credentials or storage metadata.
export function operationSafe(value) {
  if (Array.isArray(value)) return value.map((v) => operationSafe(v));
  if (object(value))
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([k, v]) =>
            (['files', 'attachments'].includes(k) &&
              object(v) &&
              Object.keys(v).every((key) => ['read', 'write'].includes(key))) ||
            !/password|token|secret|apiKey|credential|storagePath|fileId|attachments|files/i.test(
              k,
            ),
        )
        .map(([k, v]) => [k, operationSafe(v)]),
    );
  return value;
}
export function operationSnapshot(store, actor, dataset, recordId) {
  if (!idValid(recordId)) fail(400, '记录编号无效，请先查询真实记录');
  const result = readPlatformData(store, actor, [
    {
      dataset,
      keyword: '',
      page: 1,
      filters: [{ field: 'id', operator: 'eq', value: recordId, to: '' }],
    },
  ]);
  let row = result.results[0]?.items?.find((r) => r.id === recordId);
  if (!row) fail(404, '记录不存在或当前账号不可见，请重新查询');
  if (getDataset(dataset).family === 'resource') {
    const state = store.load();
    const raw = state.resources.find(
      (r) => r.id === recordId && r.type === getDataset(dataset).type,
    );
    row = raw && projectResource(state, actor, raw);
    if (!row) fail(404, '记录不存在或无权访问');
    return { row: operationSafe(row), version: hash(operationSafe(row)) };
  }
  const state = store.load();
  let table = 'hr_records';
  if (dataset.startsWith('system.')) table = dataset.slice(7);
  if (dataset === 'oa.employees') table = 'employees';
  if (dataset === 'oa.attendance') table = 'attendance';
  if (['oa.leaves', 'oa.approvals'].includes(dataset)) table = 'leaves';
  const raw = state[table]?.find(
    (r) => r.id === recordId && r.tenantId === actor.tenantId,
  );
  return { row, version: raw ? hash(raw) : result.version };
}
const actionLabels = {
  create: '新增',
  update: '修改',
  delete: '删除',
  transition: '流程操作',
};
const transitionFields = [
  'action',
  'date',
  'ownerId',
  'note',
  'reference',
  'memberIds',
  'conclusion',
  'deliveryConfirmed',
  'decision',
  'reviewNote',
  'reviewerId',
  'paymentAccountId',
  'paymentDate',
  'paymentReference',
  'paidAt',
  'amount',
  'reason',
];
export function createOperationService() {
  const plans = new Map();
  async function inspect(env, dataset, recordId = '', policyType = '') {
    const d = getDataset(dataset),
      actor = env.authorize();
    if (d.family === 'system' && !isAdmin(env.store.load(), actor))
      fail(403, '只有系统管理员可以操作系统管理数据');
    let record, version;
    if (recordId) {
      ({ row: record, version } = operationSnapshot(
        env.store,
        actor,
        dataset,
        recordId,
      ));
      if (
        ['resource', 'business', 'finance', 'changes'].includes(d.family) &&
        !d.local
      ) {
        record = operationSafe(
          await env.callNative(`${d.endpoint}/${recordId}`, 'GET'),
        );
      }
    }
    if (
      recordId &&
      !['resource', 'business', 'finance', 'changes'].includes(d.family) &&
      d.endpoint
    ) {
      const filters = JSON.stringify([
        { keys: ['id'], keyword: '', values: [recordId] },
      ]);
      const query = new URLSearchParams({
        page: '1',
        size: '20',
        columnFilters: filters,
      });
      const payload = await env.callNative(`${d.endpoint}?${query}`, 'GET');
      const full = (Array.isArray(payload) ? payload : payload?.items)?.find(
        (r) => r.id === recordId,
      );
      if (full) record = operationSafe(full);
      else fail(409, '无法读取完整可编辑记录，请刷新后重试');
    }
    if (dataset === 'resource.customer' && recordId)
      record.ownership = operationSafe(
        await env.callNative(`/api/crm/customers/${recordId}/ownership`, 'GET'),
      );
    if (record) {
      record = assistantValues(dataset, record);
      if (dataset === 'oa.employee-changes') {
        record.gradeId = record.after?.gradeId;
        record.salary = record.salaryAfter;
      }
    }
    let context;
    if (d.context)
      context = assistantValues(
        dataset,
        operationSafe(await env.callNative(d.context, 'GET')),
      );
    let policyForm;
    if (dataset === 'system.roles') {
      if (record) {
        const policies = record.policies || {};
        record = {
          ...record,
          policyTypes: Object.keys(policies),
          policies: policyType
            ? { [policyType]: policies[policyType] }
            : undefined,
        };
      }
      if (policyType) {
        const labels =
          OA_FIELDS[policyType] ||
          BUSINESS_FIELDS[policyType] ||
          (TYPES.includes(policyType)
            ? Object.fromEntries(FIELDS.map((key) => [key, LABELS[key] || key]))
            : null);
        if (!labels) fail(400, '权限资源类型无效');
        policyForm = {
          type: policyType,
          fields: labels,
          actions:
            OA_ACTIONS[policyType] ||
            (BUSINESS_FIELDS[policyType] ? BUSINESS_ACTIONS : ACTIONS),
          scopes: SCOPES,
          fieldRule: { read: 'full、mask或hidden', write: '布尔值' },
        };
      }
      if (context) {
        context.roles = context.roles?.map((r) => ({
          id: r.id,
          name: r.name,
          enabled: r.enabled,
        }));
        delete context.grants;
        delete context.resourceOptions;
      }
    }
    // Avoid silently truncating editable arrays: refuse an overlarge record instead.
    if (record && JSON.stringify(record).length > 24_000)
      fail(400, '该记录内容过多，请通过页面分项维护，避免遗漏原有内容');
    const contextText = JSON.stringify(context || {});
    if (contextText.length > 16_000) {
      context = {
        note: '关联选项较多，只返回当前账号和权限。关联记录请使用 read_platform_data 分页查询，不得猜测 ID。',
        me: context?.me,
        create: context?.create,
        writable: context?.writable,
        permissions: context?.permissions,
      };
    }
    return {
      dataset,
      title: d.title,
      operations: d.operations,
      readonlyReason: d.readonlyReason,
      form: d.form,
      secretFields: d.secretFields || [],
      statusOptions: d.statusOptions,
      record,
      version,
      context,
      instructions:
        dataset === 'resource.customer'
          ? 'contacts 为完整联系人数组 [{name,phone,email,position,role}]，更新时保留其他联系人；可按明确请求清空字段或移除指定联系人。新建 destination 必须明确 mine 或 pool。'
          : undefined,
      policyForm,
      transitionFields,
      transitionOptions: d.transitionOptions,
      transitionNote:
        '流程 action 必须使用当前记录实际可用动作；取消、作废、撤回不等于删除。没有删除动作时明确告知。',
    };
  }
  async function prepare(env, input, inspected) {
    if (
      !object(input) ||
      !Array.isArray(input.operations) ||
      input.operations.length === 0 ||
      input.operations.length > 20 ||
      input.expectedCount !== input.operations.length ||
      !['preview', 'execute'].includes(input.execution)
    )
      fail(
        400,
        '操作清单不完整：请包含用户要求的全部记录（最多20条），不能只处理其中一条',
      );
    const actor = env.authorize();
    if (
      [...plans.values()].some(
        (p) =>
          p.running && p.actorId === actor.id && p.tenantId === actor.tenantId,
      )
    )
      fail(409, '上一份操作清单仍在执行，请先核对结果');
    const contextVersion = assistantContext(env.store.load(), actor).version;
    const operations = [];
    const targets = new Set();
    for (const op of input.operations) {
      const d = getDataset(op.dataset);
      if (!d.operations.includes(op.operation))
        fail(
          400,
          `${d.title}不支持${actionLabels[op.operation] || op.operation}。${d.readonlyReason || '请使用系统提供的撤回、停用或作废流程；不能绕过业务规则。'}`,
        );
      const recordId = op.recordId || '';
      if (op.operation === 'create' ? recordId !== '' : !idValid(recordId))
        fail(400, '新增不得指定主键，修改/删除必须提供已查询的真实记录编号');
      if (!inspected.has(`${op.dataset}:${recordId}`))
        fail(400, `请先读取${d.title}的真实表单及当前记录权限`);
      const target = `${op.dataset}:${recordId}`;
      if (recordId && targets.has(target))
        fail(400, '同一记录的修改应合并为一条操作，避免相互覆盖');
      targets.add(target);
      let values;
      try {
        values = JSON.parse(op.valuesJson);
      } catch {
        fail(400, '字段内容必须是JSON对象');
      }
      if (!object(values) || JSON.stringify(values).length > 16_000)
        fail(400, '操作字段格式无效或过大');
      if (
        /"(?:__proto__|constructor|prototype|password\w*|\w*token|\w*secret|apiKey)"\s*:/i.test(
          JSON.stringify(values),
        )
      )
        fail(400, '不得在对话操作中提交密码、密钥或系统字段');
      const hasPlaceholder = (v) => {
        if (typeof v === 'string') return isPlaceholder(v);
        if (Array.isArray(v)) return v.some((item) => hasPlaceholder(item));
        if (object(v))
          return Object.values(v).some((item) => hasPlaceholder(item));
        return false;
      };
      if (hasPlaceholder(values))
        fail(400, '不能把待补充、未知等占位词保存成业务事实，请先向用户确认');
      const allowed =
        op.operation === 'transition'
          ? transitionFields
          : d.form.map((f) => f.key);
      for (const key of Object.keys(values))
        if (!allowed.includes(key))
          fail(400, `${d.title}不接受字段 ${key}，请依据表单填写`);
      for (const f of d.form) {
        const v = values[f.key];
        if (v === undefined || v === null || v === '') continue;
        if (
          f.kind === 'select' &&
          Array.isArray(f.options) &&
          !f.options.includes(v)
        )
          fail(400, `${f.label}选项无效，请按表单可选项填写`);
        if (f.kind === 'items') {
          if (!Array.isArray(v) || v.length > 100)
            fail(400, `${f.label}必须是最多100行的数组`);
          const keys =
            d.family === 'finance'
              ? ['name', 'date', 'amount']
              : ['name', 'quantity', 'price'];
          for (const row of v)
            if (
              !object(row) ||
              keys.some((k) => row[k] === undefined) ||
              Object.keys(row).some((k) => !keys.includes(k) && k !== 'total')
            )
              fail(
                400,
                `${f.label}明细字段必须为：${keys.join(
                  '、',
                )}。请依据用户原始信息修正字段，不得丢弃明细。`,
              );
        }
      }
      if (op.operation === 'delete' && Object.keys(values).length > 0)
        fail(400, '删除操作不接受修改字段');
      if (op.dataset === 'system.roles' && values.policies)
        for (const type of Object.keys(values.policies))
          if (!inspected.has(`${op.dataset}:${recordId}:${type}`))
            fail(
              400,
              `请先使用policyType读取权限模块 ${type} 的表单，不能猜测字段权限`,
            );
      const info = await inspect(env, op.dataset, recordId);
      if (
        recordId &&
        inspected.get(`${op.dataset}:${recordId}`) !== info.version
      )
        fail(409, '记录在理解需求期间已变化，请重新读取并确认');
      if (info.record?.canEdit === false && op.operation === 'update')
        fail(403, '当前记录不可修改，请使用允许的流程操作');
      const access = info.record?._access;
      if (
        op.operation === 'delete' &&
        (access?.deletable === false ||
          (Array.isArray(access?.actions) &&
            !access.actions.includes('delete')))
      )
        fail(403, '当前记录不可删除，请使用系统允许的业务流程');
      if (op.operation === 'transition') {
        const allowedActions =
          info.record?.actions || access?.transitions?.map((a) => a.key);
        if (
          Array.isArray(allowedActions) &&
          !allowedActions.includes(values.action)
        )
          fail(
            403,
            `当前状态或权限不允许该流程动作；可用动作：${allowedActions.join(
              '、',
            )}`,
          );
      }
      if (access && op.operation === 'update') {
        if (access.update === false) fail(403, `没有修改${d.title}的权限`);
        const writable = access.writable;
        if (
          Array.isArray(writable) &&
          Object.keys(values).some((k) => !writable.includes(k))
        )
          fail(403, '包含无权修改的字段，请检查当前账号字段权限');
      }
      if (op.operation === 'create') {
        if (info.context?.create === false)
          fail(403, '没有新增该模块数据的权限');
        if (d.family === 'resource') {
          const permitted = writableFields(
            rulesFor(
              env.store.load(),
              actor,
              {
                ...values,
                type: d.type,
                tenantId: actor.tenantId,
                ownerId: values.ownerId || actor.id,
                deptId: values.deptId || actor.deptId,
                status: values.status || 'active',
              },
              'create',
            ),
          );
          if (
            !permitted.includes('name') ||
            Object.keys(values)
              .filter((k) => k !== 'destination')
              .some((k) => !permitted.includes(k))
          )
            fail(403, '没有新增这些资料或字段的权限');
        }
        const missing = d.form
          .filter(
            (f) =>
              f.required &&
              (values[f.key] === undefined ||
                values[f.key] === null ||
                values[f.key] === ''),
          )
          .map((f) => f.label);
        if (missing.length > 0)
          fail(400, `请向用户确认必填内容：${missing.join('、')}`);
      }
      if (
        op.operation === 'transition' &&
        !/^[a-z][a-z-]{0,30}$/.test(values.action || '')
      )
        fail(400, '请指定有效的标准流程动作');
      operations.push({
        id: randomUUID(),
        dataset: op.dataset,
        operation: op.operation,
        recordId,
        values,
        label: String(op.label || d.title).slice(0, 160),
        snapshot: info.version,
        record: info.record,
        fullVersion: hash(info.record),
      });
    }
    for (const [id, p] of plans)
      if (p.expires < Date.now() && !p.running) plans.delete(id);
    if (plans.size >= 200) fail(429, '待处理操作较多，请稍后重试');
    const plan = {
      id: randomUUID(),
      actorId: actor.id,
      tenantId: actor.tenantId,
      contextVersion,
      expires: Date.now() + 20 * 60_000,
      operations,
      running: false,
      result: null,
    };
    plans.set(plan.id, plan);
    const needsConfirmation = operations.some(
      (op) =>
        ['delete', 'transition'].includes(op.operation) ||
        op.dataset.startsWith('system.') ||
        getDataset(op.dataset).secretFields?.length,
    );
    const items = operations.map((op, index) => {
      const d = getDataset(op.dataset);
      return {
        index: index + 1,
        label: op.label,
        dataset: d.title,
        operation: actionLabels[op.operation],
        recordId: op.recordId,
        changes: Object.entries(op.values).map(([k, v]) => ({
          field: d.form.find((f) => f.key === k)?.label || k,
          value: v,
        })),
        secretFields: op.operation === 'create' ? d.secretFields || [] : [],
        operationId: op.id,
        path: d.page,
      };
    });
    return {
      action: 'operations',
      planId: plan.id,
      items: [],
      operations: items,
      autoExecute: input.execution === 'execute' && !needsConfirmation,
      message: `共 ${items.length} 项操作，尚未执行。\n${items
        .map((i) => `${i.index}. ${i.operation}${i.dataset}：${i.label}`)
        .join('\n')}`,
    };
  }
  async function execute(env, body) {
    if (
      !object(body) ||
      Object.keys(body).some(
        (k) => !['planId', 'confirm', 'cancel', 'secrets'].includes(k),
      )
    )
      fail(400, '操作请求格式无效');
    const plan = plans.get(body.planId),
      actor = env.authorize();
    if (!plan || plan.tenantId !== actor.tenantId || plan.actorId !== actor.id)
      fail(404, '操作清单已失效，请重新提出需求；未自动重试写入');
    if (
      assistantContext(env.store.load(), actor).version !== plan.contextVersion
    )
      fail(409, '账号或权限已变更，请重新生成操作清单');
    if (plan.result) return plan.result;
    if (plan.running) fail(409, '操作仍在执行，请勿重复提交');
    if (plan.expires < Date.now())
      fail(409, '操作清单已过期，请重新确认最新记录');
    if (body.cancel === true) {
      plans.delete(plan.id);
      return { action: 'reply', message: '已取消这份操作清单，没有执行。' };
    }
    if (body.confirm !== true) fail(400, '请确认操作清单');
    // Validate all credentials before any side effect. Passwords never enter model history or audit.
    for (const op of plan.operations)
      if (
        op.dataset === 'system.users' &&
        op.operation === 'create' &&
        typeof body.secrets?.[op.id]?.password !== 'string'
      )
        fail(400, '请在安全输入框中填写新账号初始密码');
    for (const op of plan.operations)
      if (op.dataset === 'system.users' && op.operation === 'create')
        validatePassword(body.secrets[op.id].password);
    plan.running = true;
    const receipts = [];
    const credentials = [];
    let stopped = false;
    try {
      for (const op of plan.operations) {
        const d = getDataset(op.dataset);
        if (stopped) {
          receipts.push({
            label: op.label,
            status: 'skipped',
            message: '前项失败，未执行',
          });
          continue;
        }
        try {
          const fresh = env.authorize();
          if (
            assistantContext(env.store.load(), fresh).version !==
            plan.contextVersion
          )
            fail(409, '账号或权限已变更，已停止后续操作');
          if (
            op.recordId &&
            operationSnapshot(env.store, fresh, op.dataset, op.recordId)
              .version !== op.snapshot
          )
            fail(409, '记录已发生变化，请重新读取并确认，避免覆盖他人修改');
          if (
            op.recordId &&
            ['resource', 'business', 'finance', 'changes'].includes(d.family)
          ) {
            const current = await inspect(env, op.dataset, op.recordId);
            if (hash(current.record) !== op.fullVersion)
              fail(409, '记录已更新，请重新读取并确认');
          }
          let values = { ...op.values },
            path = d.endpoint,
            method = {
              create: 'POST',
              delete: 'DELETE',
              update: 'PUT',
              transition: 'POST',
            }[op.operation];
          if (op.recordId) path += `/${op.recordId}`;
          if (
            op.operation === 'update' &&
            (['business', 'finance', 'system', 'changes'].includes(d.family) ||
              d.key === 'oa.leaves' ||
              d.key.startsWith('payroll.'))
          ) {
            const full = Object.fromEntries(
              d.form
                .filter(
                  (f) =>
                    op.record?.[f.key] !== undefined &&
                    op.record[f.key] !== '***' &&
                    (!Array.isArray(op.record?._access?.writable) ||
                      op.record._access.writable.includes(f.key)),
                )
                .map((f) => [f.key, op.record[f.key]]),
            );
            values = { ...full, ...values };
          }
          if (op.record?.version !== undefined)
            values.version = op.record.version;
          if (
            op.record?.revision !== undefined &&
            ['changes', 'oa'].includes(d.family)
          )
            values.revision = op.record.revision;
          if (op.dataset === 'hr.training' && op.recordId)
            values.revision = op.record._revision;
          if (
            op.operation === 'create' &&
            ['business', 'finance'].includes(d.family)
          )
            values.requestId = op.id;
          if (d.family === 'resource' && op.operation === 'create')
            values.type = d.type;
          if (op.operation === 'transition') {
            method = 'POST';
            if (d.family === 'business') path += '/transition';
            else {
              path += `/${values.action}`;
              delete values.action;
            }
            if (d.key === 'notifications.mine') {
              path = '/api/notifications';
              method = 'PUT';
              values = { operation: op.values.action, id: op.recordId };
            }
          }
          if (
            op.dataset === 'resource.customer' &&
            op.operation === 'transition'
          ) {
            if (!['claim', 'release', 'assign'].includes(op.values.action))
              fail(400, '客户归属动作无效');
            path = `/api/crm/customers/${op.recordId}/${op.values.action}`;
            values = {
              revision: op.record.ownership.revision,
              reason: op.values.reason,
              ...(op.values.ownerId ? { ownerId: op.values.ownerId } : {}),
            };
          }
          if (
            op.dataset === 'notifications.mine' &&
            op.operation === 'transition' &&
            !['read', 'remove'].includes(op.values.action)
          )
            fail(400, '请逐条列出要处理的通知，不支持隐式批量清空');
          if (op.dataset === 'oa.approvals' && op.operation === 'transition')
            path = `/api/oa/leaves/${op.recordId}/${op.values.action}`;
          if (op.dataset === 'oa.attendance' && op.operation === 'create') {
            path = '/api/oa/attendance/clock';
            method = 'POST';
          }
          if (op.dataset === 'system.roles' && op.operation === 'update') {
            const rows = await env.callNative('/api/rbac/roles', 'GET');
            const original = rows.find((r) => r.id === op.recordId);
            if (!original) fail(404, '角色不存在');
            const policies = structuredClone(original.policies);
            for (const [type, patch] of Object.entries(
              op.values.policies || {},
            ))
              policies[type] = {
                ...policies[type],
                ...patch,
                fields: { ...policies[type]?.fields, ...patch.fields },
              };
            values.policies = policies;
          }
          if (op.dataset === 'system.users' && op.operation === 'create')
            values.password = body.secrets[op.id].password;
          env.store.audit(
            fresh,
            'AI操作开始',
            op.id,
            JSON.stringify({
              planId: plan.id,
              dataset: op.dataset,
              operation: op.operation,
              recordId: op.recordId,
              fields: Object.keys(op.values),
            }),
          );
          let result;
          if (op.dataset === 'resource.customer' && op.operation === 'create') {
            const { destination, type: _type, ...customer } = values;
            result = intakeCustomer(
              env.store,
              fresh,
              customer,
              op.id,
              destination,
            );
          } else
            result = await env.callNative(
              path,
              method,
              values,
              op.recordId
                ? {
                    dataset: op.dataset,
                    recordId: op.recordId,
                    version: op.snapshot,
                  }
                : undefined,
            );
          const id = result?.id || op.recordId;
          if (result?.username && result?.initialPassword)
            credentials.push({
              username: result.username,
              password: result.initialPassword,
            });
          env.store.audit(
            env.authorize(),
            'AI操作完成',
            op.id,
            JSON.stringify({ planId: plan.id, recordId: id }),
          );
          receipts.push({
            label: op.label,
            status: 'success',
            message: `${actionLabels[op.operation]}成功`,
            id,
            path:
              id &&
              op.operation !== 'delete' &&
              ['resource', 'business'].includes(d.family)
                ? `${d.page}?recordId=${encodeURIComponent(id)}`
                : d.page,
          });
        } catch (error) {
          stopped = true;
          const uncertain = !error.status || error.status >= 500;
          receipts.push({
            label: op.label,
            status: uncertain ? 'unknown' : 'failed',
            message: uncertain
              ? '操作结果需要核查，请到业务页面查看；为防重复写入，不自动重试。'
              : error.message,
          });
          env.store.audit(
            actor,
            'AI操作中止',
            op.id,
            JSON.stringify({
              planId: plan.id,
              status: uncertain ? 'unknown' : 'failed',
            }),
          );
        }
      }
      const successes = receipts.filter((r) => r.status === 'success');
      plan.result = {
        action: 'receipt',
        credentials,
        receipts,
        message: `执行完成：成功 ${successes.length} / ${receipts.length} 项。\n${receipts
          .map((r, i) => `${i + 1}. ${r.label}：${r.message}`)
          .join('\n')}`,
        items: successes.map((r, i) => ({
          id: r.id || String(i),
          name: `查看${r.label}`,
          path: r.path,
        })),
      };
      return plan.result;
    } finally {
      plan.running = false;
    }
  }
  function pending(env, id) {
    const p = plans.get(id),
      a = env.authorize();
    if (
      !p ||
      p.actorId !== a.id ||
      p.tenantId !== a.tenantId ||
      p.expires < Date.now() ||
      p.result
    )
      return undefined;
    if (p.contextVersion !== assistantContext(env.store.load(), a).version)
      fail(409, '账号或权限已变更，请重新准备操作');
    return p.operations.map((o) => ({
      dataset: o.dataset,
      operation: o.operation,
      recordId: o.recordId,
      values: o.values,
      label: o.label,
    }));
  }
  return { inspect, prepare, execute, pending };
}
