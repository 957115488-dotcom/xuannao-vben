import { uploadedMaterial, attachmentData } from './material-files.mjs';
import { randomUUID, createHash } from 'node:crypto';
import {
  matchesScope,
  projectResource,
  isAdmin,
  userRoles,
} from './engine.mjs';
import {
  BUSINESS_MODULES,
  BUSINESS_FIELDS,
  STATUS_LABELS,
  businessRules,
  fieldModes,
  writable,
  transitions,
  projectBusiness,
} from './business-model.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const requiredText = (value, label, max = 2000) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    fail(400, `${label}不能为空且长度不能超过 ${max}`);
  return value.trim();
};
const amount = (value) => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1e10 ||
    Math.abs(value * 100 - Math.round(value * 100)) > 0.0001
  )
    fail(400, '金额必须是非负数，最多两位小数');
  return Math.round(value * 100);
};
const sameTenant = (state, actor) =>
  state.hr_records.filter(
    (row) => row.tenantId === actor.tenantId && row.type?.startsWith('biz_'),
  );
function visibleRelation(state, actor, target, id) {
  const module = BUSINESS_MODULES.find((item) => item.key === target);
  const row = (module ? state.hr_records : state.resources).find(
    (item) =>
      item.id === id &&
      item.tenantId === actor.tenantId &&
      item.type === (module?.type || target),
  );
  return (
    row &&
    (module
      ? projectBusiness(state, actor, row, module)
      : projectResource(state, actor, row))
  );
}
function validate(state, actor, module, input, existing) {
  for (const key of Object.keys(input))
    if (!module.fields.some((field) => field.key === key))
      fail(400, `不允许写入字段 ${key}`);
  const values = { ...input };
  for (const field of module.fields) {
    const value = input[field.key];
    if (value === undefined) continue;
    if (value === '' || value === null) {
      if (field.required) fail(400, `${field.label}不能为空`);
      values[field.key] = '';
      continue;
    }
    switch (field.kind) {
      case 'money':
        amount(value);
        break;
      case 'number':
        if (!Number.isInteger(value) || value < 1 || value > 1000000)
          fail(400, `${field.label}必须为正整数`);
        break;
      case 'select':
        if (!field.options.includes(value)) fail(400, `${field.label}选项无效`);
        break;
      case 'date':
        if (
          typeof value !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
          !Number.isFinite(Date.parse(value)) ||
          new Date(value).toISOString().slice(0, 10) !== value
        )
          fail(400, `${field.label}日期无效`);
        break;
      case 'datetime':
        if (
          typeof value !== 'string' ||
          !/([+-]\d{2}:\d{2}|Z)$/.test(value) ||
          !Number.isFinite(Date.parse(value))
        )
          fail(400, `${field.label}必须含时区`);
        break;
      case 'department': {
        if (
          !state.depts.some(
            (dept) => dept.id === value && dept.tenantId === actor.tenantId,
          )
        )
          fail(400, '部门无效');
        if (
          value !== actor.deptId &&
          !isAdmin(state, actor) &&
          !userRoles(state, actor).some((role) => {
            const policy = role.policies?.[module.type];
            return (
              policy?.actions?.some((action) =>
                ['create', 'update'].includes(action),
              ) &&
              matchesScope(state, actor, policy, { ownerId: '', deptId: value })
            );
          })
        )
          fail(403, '不能将单据分配到授权范围外的部门');
        break;
      }
      case 'relation':
        if (!visibleRelation(state, actor, field.target, value))
          fail(400, `${field.label}不存在或无权访问`);
        break;
      case 'members': {
        if (
          !Array.isArray(value) ||
          value.length > 200 ||
          new Set(value).size !== value.length
        )
          fail(400, '成员列表无效');
        const allowed = memberOptions(state, actor, module).map(
          (user) => user.id,
        );
        if (value.some((id) => !allowed.includes(id)))
          fail(403, '成员不在可分配范围内');
        break;
      }
      case 'items': {
        if (!Array.isArray(value) || !value.length || value.length > 100)
          fail(400, '明细需为 1–100 行');
        let total = 0;
        values.items = value.map((item) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) fail(400, '明细格式无效');
          requiredText(item.name, '明细名称', 200);
          if (
            !Number.isInteger(item.quantity) ||
            item.quantity <= 0 ||
            item.quantity > 1000000
          )
            fail(400, '明细数量必须为正整数');
          const cents = amount(item.price) * item.quantity;
          if (!Number.isSafeInteger(cents)) fail(400, '明细金额超限');
          total += cents;
          return {
            name: item.name.trim(),
            quantity: item.quantity,
            price: item.price,
            total: cents / 100,
          };
        });
        if (total > 1e12) fail(400, '合计金额超限');
        values.amount = total / 100;
        break;
      }
      case 'files': {
        if (!Array.isArray(value) || value.length > 100)
          fail(400, '单据最多保存 100 个附件');
        const used = new Set();
        values.files = value.map((file) => {
          if (!file || typeof file !== 'object' || Array.isArray(file)) fail(400, '附件格式无效');
          if (file.id) {
            const saved = existing?.files?.find((item) => item.id === file.id);
            if (!saved || used.has(file.id)) fail(400, '附件引用无效');
            used.add(file.id);
            return saved;
          }
          if (file.uploadId)
            return {
              id: randomUUID(),
              ...uploadedMaterial(file.uploadId, actor),
            };
          const name = requiredText(file.name, '文件名', 150);
          if (
            !/\.(pdf|png|jpe?g|docx|xlsx|txt|csv)$/i.test(name) ||
            /[\\/]/.test(name)
          )
            fail(400, '附件类型不支持');
          if (
            typeof file.data !== 'string' ||
            !/^[A-Za-z0-9+/]*={0,2}$/.test(file.data)
          )
            fail(400, '附件内容无效');
          const size = Buffer.from(file.data, 'base64').length;
          if (!size || size > 1024 * 1024) fail(400, '单个附件需在 1MB 以内');
          return { id: randomUUID(), name, size, data: file.data };
        });
        break;
      }
      default:
        requiredText(
          value,
          field.label,
          field.kind === 'textarea' ? 10000 : 200,
        );
    }
  }
  return values;
}
function validateRow(state, actor, module, row) {
  for (const field of module.fields)
    if (
      field.required &&
      (row[field.key] === undefined ||
        row[field.key] === '' ||
        row[field.key] === null)
    )
      fail(400, `${field.label}不能为空`);
  if (
    ['payment', 'invoice', 'quote', 'purchase'].includes(module.flow) &&
    !(row.amount > 0)
  )
    fail(400, '单据金额必须大于零');
  if (row.startDate && row.endDate && row.startDate > row.endDate)
    fail(400, '结束日期不能早于开始日期');
  if (
    row.startAt &&
    row.endAt &&
    Date.parse(row.startAt) >= Date.parse(row.endAt)
  )
    fail(400, '结束时间必须晚于开始时间');
  if (
    row.code &&
    sameTenant(state, actor).some(
      (item) =>
        item.type === row.type &&
        item.id !== row.id &&
        item.code === row.code &&
        item.status !== 'cancelled',
    )
  )
    fail(409, '编号已存在');
  // Revalidate references on submission; access can have changed after a draft was saved.
  for (const field of module.fields.filter(
    (field) => field.kind === 'relation',
  ))
    if (
      row[field.key] &&
      !visibleRelation(state, actor, field.target, row[field.key])
    )
      fail(400, `${field.label}已不可访问，请重新选择`);
}
function memberOptions(state, actor, module) {
  return state.users
    .filter(
      (user) =>
        user.enabled &&
        user.tenantId === actor.tenantId &&
        (isAdmin(state, actor) ||
          user.id === actor.id ||
          userRoles(state, actor).some((role) => {
            const policy = role.policies?.[module.type];
            return (
              policy?.actions?.includes('read') &&
              matchesScope(state, actor, policy, {
                ownerId: user.id,
                deptId: user.deptId,
              })
            );
          })),
    )
    .map((user) => ({
      id: user.id,
      name: user.realName,
      deptId: user.deptId,
      department:
        state.depts.find((dept) => dept.id === user.deptId)?.name || '',
      employeeNo:
        state.employees.find(
          (employee) =>
            employee.ownerId === user.id &&
            employee.tenantId === actor.tenantId,
        )?.employeeNo || '',
    }));
}
function businessChecks(state, actor, module, row, step) {
  if (['settle', 'issue', 'stamp', 'receive'].includes(step.key))
    requiredText(row.reference, '办理凭证号', 200);
  if (module.key === 'meetings' && step.key === 'reserve') {
    if (Date.parse(row.startAt) <= Date.now()) fail(400, '只能预约未来时段');
    if (
      row.room !== '线上会议' &&
      sameTenant(state, actor).some(
        (item) =>
          item.id !== row.id &&
          item.type === row.type &&
          item.room === row.room &&
          item.status === 'approved' &&
          Date.parse(item.startAt) < Date.parse(row.endAt) &&
          Date.parse(item.endAt) > Date.parse(row.startAt),
      )
    )
      fail(409, '该会议室在所选时间已被预约');
  }
  if (
    module.key === 'assets' &&
    step.key === 'checkout' &&
    !row.memberIds?.length
  )
    fail(400, '请在草稿中选择领用人员');
  if (module.key === 'collections' && step.key === 'settle') {
    const contract = state.hr_records.find(
      (item) => item.id === row.contractId && item.tenantId === actor.tenantId,
    );
    if (!contract || !['approved', 'completed'].includes(contract.status))
      fail(409, '销售合同尚未批准');
    const received = sameTenant(state, actor)
      .filter(
        (item) =>
          item.type === row.type &&
          item.contractId === row.contractId &&
          item.status === 'completed',
      )
      .reduce((sum, item) => sum + amount(item.amount), 0);
    if (received + amount(row.amount) > amount(contract.amount))
      fail(409, '累计回款不能超过合同金额');
  }
  if (
    module.key === 'invoices' &&
    step.key === 'issue' &&
    sameTenant(state, actor).some(
      (item) =>
        item.id !== row.id &&
        item.type === row.type &&
        item.reference === row.reference &&
        item.status === 'completed',
    )
  )
    fail(409, '发票号码已登记');
}

export function handleBusiness({
  path,
  method,
  body,
  url,
  state,
  actor,
  store,
  send,
}) {
  if (path === '/api/business-workbench' && method === 'GET') {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
    const accessible = sameTenant(state, actor).flatMap(row => {
      const module = BUSINESS_MODULES.find(module => module.type === row.type);
      if (!module) return [];
      const visible = projectBusiness(state, actor, row, module);
      return visible ? [{ ...visible, module: module.title, path: `/business/${module.area}/${module.key}` }] : [];
    });
    const pending = accessible.filter(row => row._access.transitions.some(step => step.permission === 'approve'));
    const mine = accessible.filter(row => row.ownerId === actor.id && !['completed', 'cancelled'].includes(row.status));
    const overdue = accessible.filter(row => !['completed', 'cancelled'].includes(row.status) && typeof row.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.dueDate) && row.dueDate < today);
    const compact = rows => rows.slice(0, 8).map(row => ({ id: row.id, name: row.name || '授权记录', module: row.module, path: row.path, status: STATUS_LABELS[row.status] || '—' }));
    send({ counts: { pending: pending.length, mine: mine.length, overdue: overdue.length }, pending: compact(pending), mine: compact(mine), overdue: compact(overdue) });
    return true;
  }
  const match =
    /^\/api\/business\/([a-z]+)(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(
      path,
    );
  if (!match) return false;
  const [, key, id, operation, fileId] = match;
  const module = BUSINESS_MODULES.find((item) => item.key === key);
  if (!module) fail(404, '业务模块不存在');
  const candidate = {
    type: module.type,
    tenantId: actor.tenantId,
    ownerId: actor.id,
    deptId: actor.deptId,
  };
  if (id === 'context' && method === 'GET') {
    const rules = businessRules(state, actor, candidate, 'create');
    const relations = Object.fromEntries(
      module.fields
        .filter((field) => field.kind === 'relation')
        .map((field) => {
          const target = BUSINESS_MODULES.find(
            (item) => item.key === field.target,
          );
          const rows = (target ? state.hr_records : state.resources).filter(
            (row) => row.type === (target?.type || field.target),
          );
          return [
            field.key,
            rows
              .map((row) => visibleRelation(state, actor, field.target, row.id))
              .filter((row) => row && row.name && row.name !== '***')
              .map((row) => ({ id: row.id, name: row.name })),
          ];
        }),
    );
    send({
      me: { id: actor.id, name: actor.realName, deptId: actor.deptId },
      departments: state.depts
        .filter((dept) => dept.tenantId === actor.tenantId)
        .map(({ id, name, parentId }) => ({ id, name, parentId })),
      members: memberOptions(state, actor, module),
      relations,
      create: { allowed: !!rules.length, writable: writable(rules, module) },
      statuses: STATUS_LABELS,
    });
    return true;
  }
  if ((!id || id === 'export') && method === 'GET') {
    const exporting = id === 'export';
    let rows = sameTenant(state, actor)
      .filter((row) => row.type === module.type)
      .map((row) =>
        projectBusiness(
          state,
          actor,
          row,
          module,
          exporting ? 'export' : 'read',
        ),
      )
      .filter(Boolean);
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const status = url.searchParams.get('status');
    const dept = url.searchParams.get('deptId');
    rows = rows.filter(
      (row) =>
        (!status || row.status === status) &&
        (!dept || row.deptId === dept) &&
        (!q ||
          Object.entries(row).some(
            ([key, value]) =>
              !['_access', 'history', 'files'].includes(key) &&
              typeof value === 'string' &&
              value.toLowerCase().includes(q),
          )),
    );
    rows.sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')),
    );
    if (exporting) {
      store.audit(actor, '导出业务', module.type, `${rows.length} 条`);
      send(rows);
      return true;
    }
    const total = rows.length;
    const page = Math.max(
      1,
      Math.min(1000000, Number(url.searchParams.get('page')) || 1),
    );
    const size = Math.max(
      1,
      Math.min(100, Number(url.searchParams.get('size')) || 20),
    );
    // Totals derive only from projected rows; hidden amounts cannot leak through statistics.
    const summary = {
      total,
      pending: rows.filter((row) => ['pending', 'review'].includes(row.status))
        .length,
      completed: rows.filter((row) => row.status === 'completed').length,
      amount:
        rows.reduce(
          (sum, row) =>
            sum + (typeof row.amount === 'number' ? amount(row.amount) : 0),
          0,
        ) / 100,
    };
    send({ items: rows.slice((page - 1) * size, page * size), total, summary });
    return true;
  }
  const existing =
    id &&
    sameTenant(state, actor).find(
      (row) => row.id === id && row.type === module.type,
    );
  if (
    id &&
    (!existing || !businessRules(state, actor, existing, 'read').length)
  )
    fail(404, '记录不存在');
  if (existing && method === 'GET') {
    if (operation === 'files') {
      if (
        fieldModes(businessRules(state, actor, existing, 'read'), module.type)
          .files !== 'full'
      )
        fail(403, '无权下载附件');
      const file = existing.files?.find((file) => file.id === fileId);
      if (!file) fail(404, '附件不存在');
      store.audit(actor, '下载业务附件', existing.id, file.name);
      send({ ...file, data: attachmentData(file) });
      return true;
    }
    const result = projectBusiness(state, actor, existing, module);
    if (module.key === 'budgets' && typeof result.amount === 'number') {
      const expenses = BUSINESS_MODULES.find((item) => item.key === 'expenses');
      const spent =
        sameTenant(state, actor)
          .filter(
            (row) =>
              row.type === expenses.type &&
              row.status === 'completed' &&
              row.deptId === existing.deptId &&
              row.category === existing.category &&
              row.dueDate >= existing.startDate &&
              row.dueDate <= existing.endDate,
          )
          .map((row) => projectBusiness(state, actor, row, expenses))
          .filter(Boolean)
          .reduce(
            (sum, row) =>
              sum + (typeof row.amount === 'number' ? amount(row.amount) : 0),
            0,
          ) / 100;
      result.execution = {
        spent,
        remaining: Math.round((result.amount - spent) * 100) / 100,
        scope: '按当前账号可见的已支付报销计算',
      };
    }
    send(result);
    return true;
  }
  if (
    !(method === 'POST' && (!id || operation === 'transition')) &&
    !(method === 'PUT' && existing && !operation)
  )
    fail(405, '不支持的操作');
  let result;
  store.transaction(() => {
    // Lock before reloading so multi-process MySQL writers cannot bypass version checks.
    if (store.storage === 'mysql')
      store.db.prepare('SELECT doc FROM users WHERE id=? FOR UPDATE').get(
        state.users
          .filter((user) => user.tenantId === actor.tenantId)
          .map((user) => user.id)
          .sort()[0],
      );
    const current = store.load();
    if (!existing && body.requestId) {
      if (
        typeof body.requestId !== 'string' ||
        !/^[a-f0-9-]{36}$/.test(body.requestId)
      )
        fail(400, '请求标识无效');
      const prior = sameTenant(current, actor).find(
        (item) =>
          item.type === module.type &&
          item.ownerId === actor.id &&
          item.requestId === body.requestId,
      );
      if (prior) {
        if (
          prior.requestHash !==
          createHash('sha256').update(JSON.stringify(body)).digest('hex')
        )
          fail(409, '重复请求的内容不一致，请重新打开新增窗口');
        result = projectBusiness(current, actor, prior, module);
        if (!result) fail(403, '当前已无权访问该记录');
        return;
      }
    }
    const row = existing
      ? current.hr_records.find((row) => row.id === existing.id)
      : null;
    if (
      row &&
      (body.version !== row.version || !Number.isInteger(body.version))
    )
      fail(409, '记录已更新，请刷新后重试');
    let updated;
    let action;
    if (operation === 'transition') {
      if (
        Object.keys(body).some(
          (key) =>
            !['version', 'action', 'note', 'reference', 'memberIds'].includes(
              key,
            ),
        )
      )
        fail(400, '流程参数无效');
      const step = transitions(current, actor, row, module).find(
        (step) => step.key === body.action,
      );
      if (!step) fail(403, '当前状态或权限不允许此操作，且不能审批本人单据');
      const note = requiredText(body.note, '办理说明', 2000);
      updated = { ...row, status: step.to };
      if (body.memberIds !== undefined) {
        if (module.key !== 'assets' || step.key !== 'checkout')
          fail(400, '当前流程不接受领用人员');
        updated.memberIds = validate(
          current,
          actor,
          module,
          { memberIds: body.memberIds },
          row,
        ).memberIds;
      }
      if (['settle', 'issue', 'stamp', 'receive'].includes(step.key))
        updated.reference = requiredText(body.reference, '办理凭证号', 200);
      validateRow(current, actor, module, updated);
      businessChecks(current, actor, module, updated, step);
      updated.history = [
        ...(row.history || []),
        {
          at: new Date().toISOString(),
          actor: actor.realName,
          action: step.label,
          note,
        },
      ];
      action = step.label;
    } else {
      const { version, requestId, ...input } = body;
      if (row && requestId !== undefined) fail(400, '编辑不能更改请求标识');
      const values = validate(current, actor, module, input, row);
      if (row && !['draft', 'active'].includes(row.status))
        fail(409, '当前状态不可编辑，请先退回或撤回');
      updated = row
        ? { ...row, ...values }
        : {
            ...candidate,
            id: randomUUID(),
            status: 'draft',
            createdAt: new Date().toISOString(),
            files: [],
            memberIds: [],
            ...values,
          };
      const operation = row ? 'update' : 'create';
      for (const target of [row || updated, updated]) {
        const rules = businessRules(current, actor, target, operation);
        if (
          !rules.length ||
          Object.keys(input).some(
            (key) => !writable(rules, module).includes(key),
          )
        )
          fail(403, '字段或数据范围超出权限');
      }
      validateRow(current, actor, module, updated);
      action = row ? '编辑' : '创建';
      updated.history = [
        ...(row?.history || []),
        { at: new Date().toISOString(), actor: actor.realName, action },
      ];
    }
    if (!row && body.requestId) {
      updated.requestId = body.requestId;
      updated.requestHash = createHash('sha256')
        .update(JSON.stringify(body))
        .digest('hex');
    }
    updated.version = (row?.version || 0) + 1;
    updated.updatedAt = new Date().toISOString();
    store.put('hr_records', updated);
    for (const file of updated.files || [])
      if (file.fileId)
        store.put('attachments', {
          ...file,
          tenantId: actor.tenantId,
          businessId: updated.id,
          uploadedAt: updated.updatedAt,
        });
    for (const file of row?.files || [])
      if (file.fileId && !updated.files.some((item) => item.id === file.id))
        store.remove('attachments', file.id);
    store.audit(actor, `${action}${module.title}`, updated.id);
    result = projectBusiness(current, actor, updated, module);
  });
  send(result);
  return true;
}
