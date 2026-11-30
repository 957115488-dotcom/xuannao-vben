import { nextId } from './snowflake.mjs';
import { isDeepStrictEqual } from 'node:util';
import { isAdmin, rulesFor } from './engine.mjs';
import { salaryInputs, cents, payrollPermission } from './payroll-access.mjs';
import { employeeGrades } from './salary-standards.mjs';
import { departmentFilter, listPageSize } from './list-options.mjs';
import { sortTableRows } from './table-sort.mjs';
import { filterTableRows } from './table-filters.mjs';

const TYPE = 'employee_change';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
export const changeToday = (now = Date.now()) =>
  new Date(now + 8 * 3600000).toISOString().slice(0, 10);
const date = (value) => {
  if (
    typeof value !== 'string' ||
    !/^20\d{2}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    fail(400, '请选择有效生效日期');
  return value;
};
const jobChange = (kind) => ['transfer', 'both'].includes(kind);
const payChange = (kind) => ['salary', 'both'].includes(kind);
const effectiveEmployee = (state, row) => {
  const user = state.users.find(
    (u) => u.id === row.ownerId && u.tenantId === row.tenantId,
  );
  return {
    ...row,
    deptId: user?.deptId || row.deptId,
    name: user?.realName || row.name,
  };
};
function employeePermission(state, actor, row, action = 'read') {
  if (!actor?.enabled || row.tenantId !== actor.tenantId) return false;
  if (isAdmin(state, actor)) return true;
  const policies = rulesFor(
    state,
    actor,
    { ...row, type: 'oa_employee' },
    action,
  );
  const fields = [
    'name',
    'employeeNo',
    'deptId',
    'position',
    'gradeId',
    'status',
  ];
  return (
    fields.every((f) => policies.some((p) => p.fields?.[f]?.read === 'full')) &&
    (action === 'read' ||
      ['deptId', 'position', 'gradeId'].every((f) =>
        policies.some(
          (p) => p.fields?.[f]?.write && p.fields[f].read === 'full',
        ),
      ))
  );
}
const salaryAt = (state, employee, month) =>
  state.hr_records
    .filter(
      (r) =>
        r.type === 'payroll_profile' &&
        r.tenantId === employee.tenantId &&
        r.employeeId === employee.id &&
        r.effectiveMonth <= month,
    )
    .sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth))[0];
const salarySnapshot = (profile) =>
  profile
    ? {
        id: profile.id,
        revision: profile.revision,
        effectiveMonth: profile.effectiveMonth,
        ...Object.fromEntries(salaryInputs.map((k) => [k, profile[k] || 0])),
      }
    : null;
function snapshot(state, employee) {
  const grade = state.hr_records.find(
    (g) =>
      g.type === 'oa_job_grade' &&
      g.tenantId === employee.tenantId &&
      g.id === employee.gradeId,
  );
  return {
    deptId: employee.deptId,
    department:
      state.depts.find(
        (d) => d.tenantId === employee.tenantId && d.id === employee.deptId,
      )?.name || employee.deptId,
    position: employee.position || '',
    gradeId: employee.gradeId || '',
    gradeCode: grade?.code || '',
    ownerId: employee.ownerId,
    status: employee.status,
  };
}
function employeeFor(state, tenantId, id) {
  const raw = state.employees.find(
    (e) => e.tenantId === tenantId && e.id === id,
  );
  if (!raw) fail(404, '员工不存在');
  const employee = effectiveEmployee(state, raw);
  if (
    !['active', 'probation'].includes(employee.status) ||
    !state.users.some(
      (u) => u.tenantId === tenantId && u.id === employee.ownerId && u.enabled,
    )
  )
    fail(409, '只能为有有效账号的在职员工办理异动');
  return employee;
}
function checkPermissions(state, actor, employee, target, kind, month) {
  if (!employeePermission(state, actor, employee))
    fail(403, '没有查看该员工档案的权限');
  if (
    jobChange(kind) &&
    (!employeePermission(state, actor, employee, 'update') ||
      !employeePermission(state, actor, target, 'update'))
  )
    fail(403, '没有原部门或目标部门的员工调岗权限');
  if (payChange(kind)) {
    const current = salaryAt(state, employee, month);
    const action = current?.effectiveMonth === month ? 'update' : 'create';
    if (
      ![employee, target].every(
        (e) =>
          payrollPermission(state, actor, e, 'read') &&
          payrollPermission(state, actor, e, action),
      )
    )
      fail(403, '没有该员工或目标部门的薪资维护权限');
  }
}
function readable(state, actor, row) {
  const raw = state.employees.find(
    (e) => e.id === row.employeeId && e.tenantId === actor.tenantId,
  );
  if (!raw || row.tenantId !== actor.tenantId) return false;
  const current = effectiveEmployee(state, raw);
  const anchors = [
    current,
    { ...current, ...row.before },
    { ...current, ...row.after },
  ];
  return anchors.every(
    (e) =>
      employeePermission(state, actor, e) &&
      (!jobChange(row.changeType) ||
        employeePermission(state, actor, e, 'update')) &&
      (!payChange(row.changeType) ||
        (payrollPermission(state, actor, e, 'read') &&
          ['create', 'update'].some((a) =>
            payrollPermission(state, actor, e, a),
          ))),
  );
}
function targetFor(state, actor, employee, kind, gradeId) {
  if (!jobChange(kind)) return employee;
  const grade = employeeGrades(state, actor).find(
    (g) => g.id === gradeId && g.active,
  );
  if (!grade) fail(400, '请选择有效的目标部门、岗位和职级');
  const department = state.depts.find(
    (d) => d.id === grade.deptId && d.tenantId === actor.tenantId,
  );
  if (!department || department.status === 'inactive')
    fail(400, '目标部门已停用');
  return {
    ...employee,
    deptId: grade.deptId,
    position: grade.name,
    gradeId: grade.id,
  };
}
const write = (store, actor, row, action) => {
  const now = new Date().toISOString();
  const updated = {
    ...row,
    revision: (row.revision || 0) + 1,
    updatedAt: now,
    history: [
      ...(row.history || []),
      { action, actor: actor.realName || actor.username, time: now },
    ],
  };
  store.put('hr_records', updated);
  store.audit(actor, action, row.id, row.reason);
  return updated;
};
function validateCurrent(state, actor, row) {
  const employee = employeeFor(state, row.tenantId, row.employeeId);
  const current = snapshot(state, employee);
  if (
    ['deptId', 'position', 'gradeId', 'ownerId', 'status'].some(
      (k) => current[k] !== row.before[k],
    )
  )
    fail(409, '员工档案已发生变化，请重新编辑草稿；待生效记录请撤销后重新办理');
  const target = targetFor(
    state,
    actor,
    employee,
    row.changeType,
    row.after.gradeId,
  );
  if (
    jobChange(row.changeType) &&
    ['deptId', 'position', 'gradeId'].some((k) => target[k] !== row.after[k])
  )
    fail(409, '目标岗位职级已变化，请重新办理');
  checkPermissions(
    state,
    actor,
    employee,
    target,
    row.changeType,
    row.effectiveDate.slice(0, 7),
  );
  if (
    payChange(row.changeType) &&
    !isDeepStrictEqual(
      salarySnapshot(salaryAt(state, employee, row.effectiveDate.slice(0, 7))),
      row.salaryBefore,
    )
  )
    fail(409, '薪资档案已发生变化，请重新编辑草稿；待生效记录请撤销后重新办理');
  return { employee, target };
}
// Called inside a transaction, including the employee, account, salary and record writes.
function apply(store, state, actor, row) {
  const { employee, target } = validateCurrent(state, actor, row);
  if (jobChange(row.changeType)) {
    const user = state.users.find(
      (u) => u.id === employee.ownerId && u.tenantId === row.tenantId,
    );
    store.put('employees', target);
    store.put('users', { ...user, deptId: target.deptId });
  }
  if (payChange(row.changeType)) {
    const month = row.effectiveDate.slice(0, 7),
      current = salaryAt(state, employee, month);
    const previous = current?.effectiveMonth === month ? current : undefined;
    const now = new Date().toISOString();
    const profile = {
      ...(previous || {}),
      id: previous?.id || nextId(),
      type: 'payroll_profile',
      tenantId: row.tenantId,
      employeeId: employee.id,
      ownerId: employee.ownerId,
      deptId: target.deptId,
      name: employee.name,
      effectiveMonth: month,
      ...row.salaryAfter,
      note: row.reason,
      changeId: row.id,
      revision: (previous?.revision || 0) + 1,
      updatedAt: now,
      gradeId: target.gradeId || '',
      gradeCode: row.after.gradeCode,
      gradeName: target.position,
      // This is an explicit personal adjustment, not an adoption of a grade standard.
      standardId: '',
      standardRevision: undefined,
      versions: [
        ...(previous?.versions || []),
        ...(previous
          ? [
              {
                effectiveMonth: previous.effectiveMonth,
                ...Object.fromEntries(
                  salaryInputs.map((k) => [k, previous[k]]),
                ),
                note: previous.note,
                updatedAt: previous.updatedAt,
              },
            ]
          : []),
      ],
      history: [
        ...(previous?.history || []),
        {
          action: '员工异动调薪',
          actor: actor.realName,
          time: now,
          note: row.reason,
        },
      ],
    };
    store.put('hr_records', profile);
  }
  return write(
    store,
    actor,
    {
      ...row,
      status: 'effective',
      appliedAt: new Date().toISOString(),
      error: '',
    },
    '员工异动生效',
  );
}
export function applyDueEmployeeChanges(store, today = changeToday()) {
  const due = store
    .load()
    .hr_records.filter(
      (r) =>
        r.type === TYPE && r.status === 'scheduled' && r.effectiveDate <= today,
    );
  for (const candidate of due) {
    try {
      store.transaction(() => {
        const state = store.load(),
          row = state.hr_records.find((r) => r.id === candidate.id);
        if (row?.status !== 'scheduled') return;
        const actor = state.users.find(
          (u) =>
            u.id === row.submittedBy &&
            u.tenantId === row.tenantId &&
            u.enabled,
        );
        if (!actor) fail(403, '办理人的账号已失效，请重新办理');
        apply(store, state, actor, row);
      });
    } catch (error) {
      // Infrastructure failures remain retryable; only business conflicts stop the record.
      if (![400, 403, 404, 409].includes(error.status)) throw error;
      store.transaction(() => {
        const row = store.load().hr_records.find((r) => r.id === candidate.id);
        if (row?.status === 'scheduled')
          write(
            store,
            { tenantId: row.tenantId, username: 'system', realName: '系统' },
            { ...row, status: 'failed', error: error.message },
            '员工异动生效异常',
          );
      });
    }
  }
}
export function handleEmployeeChanges({
  path,
  method,
  body,
  url,
  state,
  store,
  actor,
  send,
}) {
  const match =
    /^\/api\/oa\/employee-changes(?:\/([^/]+)(?:\/(submit|cancel))?)?$/.exec(
      path,
    );
  if (!match) return false;
  const [, id, action] = match,
    today = changeToday();
  const same = (row) => row.tenantId === actor.tenantId;
  if (id === 'options' && !action && method === 'GET') {
    const effectiveDate = date(url.searchParams.get('date') || today),
      month = effectiveDate.slice(0, 7);
    const employees = state.employees
      .filter((e) => same(e) && ['active', 'probation'].includes(e.status))
      .map((e) => effectiveEmployee(state, e))
      .filter(
        (e) =>
          employeePermission(state, actor, e) &&
          state.users.some((u) => same(u) && u.id === e.ownerId && u.enabled),
      )
      .map((e) => {
        const canTransfer = employeePermission(state, actor, e, 'update');
        const profile = salaryAt(state, e, month);
        const canSalary =
          payrollPermission(state, actor, e, 'read') &&
          payrollPermission(
            state,
            actor,
            e,
            profile?.effectiveMonth === month ? 'update' : 'create',
          );
        return {
          id: e.id,
          name: e.name,
          employeeNo: e.employeeNo,
          ...snapshot(state, e),
          canTransfer,
          canSalary,
          ...(canSalary ? { salary: salarySnapshot(profile) } : {}),
        };
      })
      .filter((e) => e.canTransfer || e.canSalary);
    send({
      today,
      employees,
      departments: state.depts
        .filter(same)
        .map((d) => ({ id: d.id, name: d.name, parentId: d.parentId })),
      grades: employeeGrades(state, actor).filter((g) => g.active),
    });
    return true;
  }
  if (!id && method === 'GET') {
    let items = state.hr_records
      .filter((r) => r.type === TYPE && readable(state, actor, r))
      .map((r) => ({
        ...r,
        deptId: r.before.deptId,
        beforeDepartment: r.before.department,
        afterDepartment: r.after.department,
        beforePosition: r.before.position,
        afterPosition: r.after.position,
      }));
    items = departmentFilter(items, url, state.depts.filter(same));
    const q = (url.searchParams.get('q') || '').trim().toLowerCase(),
      kind = url.searchParams.get('kind'),
      status = url.searchParams.get('status');
    if (q)
      items = items.filter((r) =>
        [
          r.name,
          r.employeeNo,
          r.reason,
          r.beforeDepartment,
          r.afterDepartment,
          r.beforePosition,
          r.afterPosition,
        ].some((v) => String(v).toLowerCase().includes(q)),
      );
    if (kind) items = items.filter((r) => r.changeType === kind);
    items = filterTableRows(items, url);
    const counts = Object.fromEntries(
      ['draft', 'scheduled', 'effective', 'cancelled', 'failed'].map((s) => [
        s,
        items.filter((r) => r.status === s).length,
      ]),
    );
    if (status) items = items.filter((r) => r.status === status);
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    items = sortTableRows(items, url);
    const total = items.length,
      page = Math.max(1, Number(url.searchParams.get('page')) || 1),
      size = listPageSize(url);
    send({ items: items.slice((page - 1) * size, page * size), total, counts });
    return true;
  }
  const previous =
    id &&
    state.hr_records.find((r) => r.id === id && r.type === TYPE && same(r));
  if (id && (!previous || !readable(state, actor, previous)))
    fail(404, '异动记录不存在或无权访问');
  if (id && !action && method === 'GET') {
    send(previous);
    return true;
  }
  if (action && method === 'POST') {
    if (Object.keys(body).some((k) => k !== 'revision'))
      fail(400, '包含不允许修改的字段');
    if (previous.revision !== body.revision)
      fail(409, '记录已更新，请刷新后重试');
    if (action === 'cancel') {
      if (!['draft', 'scheduled', 'failed'].includes(previous.status))
        fail(409, '已生效或已撤销的异动不能撤销');
      let updated;
      store.transaction(() => {
        updated = write(
          store,
          actor,
          { ...previous, status: 'cancelled' },
          '撤销员工异动',
        );
      });
      send(updated);
      return true;
    }
    if (previous.status !== 'draft') fail(409, '只能确认草稿状态的异动');
    if (previous.effectiveDate < today)
      fail(400, '生效日期已过，请编辑草稿后重新确认');
    if (
      state.hr_records.some(
        (r) =>
          r.type === TYPE &&
          same(r) &&
          r.id !== id &&
          r.employeeId === previous.employeeId &&
          r.status === 'scheduled',
      )
    )
      fail(409, '该员工已有待生效异动，请先处理或撤销原记录');
    validateCurrent(state, actor, previous);
    let updated;
    store.transaction(() => {
      const row = { ...previous, submittedBy: actor.id };
      updated =
        row.effectiveDate === today
          ? apply(store, store.load(), actor, row)
          : write(
              store,
              actor,
              { ...row, status: 'scheduled' },
              '确认员工异动',
            );
    });
    send(updated);
    return true;
  }
  if (
    action ||
    !['POST', 'PUT'].includes(method) ||
    !!id !== (method === 'PUT')
  )
    fail(405, '不支持的操作');
  if (
    Object.keys(body).some(
      (k) =>
        ![
          'employeeId',
          'changeType',
          'effectiveDate',
          'gradeId',
          'salary',
          'reason',
          ...(id ? ['revision'] : []),
        ].includes(k),
    )
  )
    fail(400, '包含不允许修改的字段');
  if (
    previous &&
    (previous.status !== 'draft' || body.revision !== previous.revision)
  )
    fail(409, '记录状态或版本已变化，请刷新后重试');
  if (!['transfer', 'salary', 'both'].includes(body.changeType))
    fail(400, '请选择异动类型');
  const effectiveDate = date(body.effectiveDate);
  if (effectiveDate < today) fail(400, '生效日期不能早于今天');
  if (
    typeof body.reason !== 'string' ||
    !body.reason.trim() ||
    body.reason.length > 1000
  )
    fail(400, '请填写异动原因（最多 1000 字）');
  const employee = employeeFor(state, actor.tenantId, body.employeeId),
    target = targetFor(state, actor, employee, body.changeType, body.gradeId);
  checkPermissions(
    state,
    actor,
    employee,
    target,
    body.changeType,
    effectiveDate.slice(0, 7),
  );
  const before = snapshot(state, employee),
    after = snapshot(state, target);
  const profile = payChange(body.changeType)
    ? salarySnapshot(salaryAt(state, employee, effectiveDate.slice(0, 7)))
    : null;
  let salaryAfter = null;
  if (payChange(body.changeType)) {
    if (
      !body.salary ||
      typeof body.salary !== 'object' ||
      Array.isArray(body.salary) ||
      Object.keys(body.salary).some((k) => !salaryInputs.includes(k))
    )
      fail(400, '薪资项目无效');
    salaryAfter = Object.fromEntries(
      salaryInputs.map((k) => [k, cents(body.salary[k])]),
    );
  }
  if (
    (!jobChange(body.changeType) ||
      ['deptId', 'position', 'gradeId'].every((k) => before[k] === after[k])) &&
    (!payChange(body.changeType) ||
      (profile && salaryInputs.every((k) => profile[k] === salaryAfter[k])))
  )
    fail(400, '调整后的岗位或薪资未发生变化');
  const row = {
    ...(previous || {}),
    id: id || nextId(),
    type: TYPE,
    tenantId: actor.tenantId,
    employeeId: employee.id,
    name: employee.name,
    employeeNo: employee.employeeNo,
    changeType: body.changeType,
    effectiveDate,
    before,
    after,
    salaryBefore: profile,
    salaryAfter,
    reason: body.reason.trim(),
    status: 'draft',
    createdAt: previous?.createdAt || new Date().toISOString(),
    createdBy: previous?.createdBy || actor.id,
    error: '',
  };
  let updated;
  store.transaction(() => {
    updated = write(store, actor, row, id ? '编辑员工异动' : '创建员工异动');
  });
  send(updated);
  return true;
}
