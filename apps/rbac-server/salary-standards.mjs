import { nextId } from './snowflake.mjs';
import { isAdmin, rulesFor } from './engine.mjs';
import { salaryInputs, cents, payrollPermission } from './payroll-access.mjs';
const TYPE = 'payroll_grade_standard';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
function month(value) {
  if (typeof value !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(value))
    fail(400, '请选择有效的生效月份');
  return value;
}
function gradeDepartment(state, grade) {
  const depts = state.depts.filter(
    (d) => d.tenantId === grade.tenantId && (d.id === grade.deptId || d.name === grade.deptId),
  );
  return depts.length === 1 ? depts[0] : null;
}
function readableGrade(state, actor, grade) {
  return (
    isAdmin(state, actor) ||
    ['name', 'code', 'deptId', 'status'].every((f) =>
      rulesFor(state, actor, grade, 'read').some((p) => p.fields?.[f]?.read === 'full'),
    )
  );
}
const anchor = (state, grade) => ({
  ...grade,
  type: 'oa_payroll',
  deptId: gradeDepartment(state, grade)?.id || '__unmapped_department__',
});
export function salaryForGrade(state, tenantId, gradeId, period) {
  return state.hr_records
    .filter(
      (r) =>
        r.type === TYPE &&
        r.tenantId === tenantId &&
        r.gradeId === gradeId &&
        r.effectiveMonth <= period,
    )
    .sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth))[0];
}
export function employeeGrades(state, actor) {
  return state.hr_records
    .filter(
      (g) =>
        g.type === 'oa_job_grade' &&
        g.tenantId === actor.tenantId &&
        gradeDepartment(state, g) &&
        readableGrade(state, actor, g),
    )
    .map((g) => ({
      id: g.id,
      name: g.name,
      code: g.code,
      category: g.category,
      active: g.status === 'active',
      deptId: gradeDepartment(state, g).id,
      department: gradeDepartment(state, g).name,
    }));
}
export function migrateSalaryStandards(store) {
  if (store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('salary-grade-link-v1'))
    return;
  store.transaction(() => {
    for (const role of store.load().roles) {
      const p = role.policies?.oa_employee;
      if (!p || p.fields?.gradeId) continue;
      store.put('roles', {
        ...role,
        policies: {
          ...role.policies,
          oa_employee: {
            ...p,
            fields: {
              ...p.fields,
              gradeId: { ...(p.fields?.position || { read: 'hidden', write: false }) },
            },
          },
        },
      });
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('salary-grade-link-v1');
  });
}
// Return a planned profile so employee, account and salary are committed atomically by the caller.
export function planGradeSalary(state, actor, employee, previous) {
  if (!employee.gradeId) return null;
  const grade = state.hr_records.find(
    (g) => g.id === employee.gradeId && g.type === 'oa_job_grade' && g.tenantId === actor.tenantId,
  );
  const changed =
    !previous ||
    previous.gradeId !== employee.gradeId ||
    previous.position !== employee.position ||
    previous.deptId !== employee.deptId;
  if (
    changed &&
    (!grade ||
      grade.status !== 'active' ||
      !readableGrade(state, actor, grade) ||
      gradeDepartment(state, grade)?.id !== employee.deptId ||
      grade.name !== employee.position)
  )
    fail(400, '请选择与员工部门、岗位一致的有效职级');
  if (
    state.hr_records.some(
      (r) =>
        r.type === 'payroll_profile' &&
        r.tenantId === employee.tenantId &&
        r.employeeId === employee.id,
    )
  )
    return null;
  if (!grade) fail(400, '职级不存在');
  if (!payrollPermission(state, actor, employee, 'create'))
    fail(403, '自动建立薪资档案需要该员工的薪资新增权限');
  if (
    typeof employee.joinDate !== 'string' ||
    !/^20\d{2}-\d{2}-\d{2}$/.test(employee.joinDate) ||
    !Number.isFinite(Date.parse(employee.joinDate)) ||
    new Date(employee.joinDate).toISOString().slice(0, 10) !== employee.joinDate
  )
    fail(400, '请填写有效入职日期以匹配职级薪资');
  const period = month(employee.joinDate.slice(0, 7)),
    standard = salaryForGrade(state, actor.tenantId, grade.id, period);
  if (!standard)
    fail(400, `${grade.name} ${grade.code} 缺少入职月份生效的薪资标准，请先维护职级薪资标准`);
  const now = new Date().toISOString();
  return {
    id: nextId(),
    type: 'payroll_profile',
    tenantId: employee.tenantId,
    employeeId: employee.id,
    ownerId: employee.ownerId,
    deptId: employee.deptId,
    name: employee.name,
    effectiveMonth: period,
    ...Object.fromEntries(salaryInputs.map((k) => [k, standard[k]])),
    gradeId: grade.id,
    gradeCode: grade.code,
    gradeName: grade.name,
    standardId: standard.id,
    standardRevision: standard.revision,
    note: `入职按 ${grade.name} ${grade.code} 薪资标准自动建档`,
    revision: 1,
    updatedAt: now,
    versions: [],
    history: [
      {
        action: '职级薪资自动建档',
        actor: actor.realName,
        time: now,
        note: `采用 ${standard.effectiveMonth} 生效标准，第 ${standard.revision} 版`,
      },
    ],
  };
}
export function handleSalaryStandards({ path, method, body, url, state, store, actor, send }) {
  const match = /^\/api\/oa\/payroll\/(standards|grade-default)(?:\/([^/]+))?$/.exec(path);
  if (!match) return false;
  const [, section, id] = match;
  const grades = state.hr_records.filter(
    (g) =>
      g.type === 'oa_job_grade' &&
      g.tenantId === actor.tenantId &&
      gradeDepartment(state, g) &&
      readableGrade(state, actor, g),
  );
  const standards = state.hr_records.filter(
    (r) => r.type === TYPE && r.tenantId === actor.tenantId,
  );
  const allowed = (g, action) => g && payrollPermission(state, actor, anchor(state, g), action);
  if (section === 'grade-default' && method === 'GET' && !id) {
    const grade = grades.find(
      (g) => g.id === url.searchParams.get('gradeId') && g.status === 'active',
    );
    if (!grade || !allowed(grade, 'read') || !allowed(grade, 'create'))
      fail(403, '无权查看或采用此职级薪资标准');
    const standard = salaryForGrade(
      state,
      actor.tenantId,
      grade.id,
      month(url.searchParams.get('month')),
    );
    send({
      standard: standard ? { ...standard } : null,
      grade: { id: grade.id, name: grade.name, code: grade.code },
    });
    return true;
  }
  if (section !== 'standards') fail(405, '不支持的操作');
  if (method === 'GET' && !id) {
    const visible = grades.filter(
      (g) =>
        allowed(g, 'read') && ['create', 'update', 'approve', 'pay'].some((a) => allowed(g, a)),
    );
    send({
      grades: visible.map((g) => ({
        id: g.id,
        name: g.name,
        code: g.code,
        category: g.category,
        deptId: gradeDepartment(state, g).id,
        department: gradeDepartment(state, g).name,
        salaryBand:
          readableGrade(state, actor, g) &&
          (isAdmin(state, actor) ||
            rulesFor(state, actor, g, 'read').some((p) => p.fields?.salaryBand?.read === 'full'))
            ? g.salaryBand
            : '',
        active: g.status === 'active',
        canCreate: allowed(g, 'create'),
      })),
      items: standards
        .filter((s) => visible.some((g) => g.id === s.gradeId))
        .map((s) => ({
          ...s,
          canEdit: allowed(
            grades.find((g) => g.id === s.gradeId),
            'update',
          ),
        })),
    });
    return true;
  }
  if (!['POST', 'PUT'].includes(method) || !!id !== (method === 'PUT')) fail(405, '不支持的操作');
  const fields = [
    'gradeId',
    'effectiveMonth',
    ...salaryInputs,
    'note',
    ...(id ? ['revision'] : []),
  ];
  if (Object.keys(body).some((k) => !fields.includes(k))) fail(400, '包含不允许写入的字段');
  const previous = id && standards.find((s) => s.id === id);
  if (id && !previous) fail(404, '薪资标准不存在');
  const grade = grades.find((g) => g.id === body.gradeId && g.status === 'active');
  if (!grade) fail(400, '请选择有效的岗位职级');
  if (!allowed(grade, 'read') || !allowed(grade, id ? 'update' : 'create'))
    fail(403, '没有维护职级薪资标准的权限');
  const effectiveMonth = month(body.effectiveMonth);
  if (previous && body.revision !== previous.revision) fail(409, '薪资标准已更新，请刷新后重试');
  if (previous && (previous.gradeId !== grade.id || previous.effectiveMonth !== effectiveMonth))
    fail(400, '请新增生效版本，不可更改原版本的职级或月份');
  if (
    standards.some(
      (s) => s.id !== id && s.gradeId === grade.id && s.effectiveMonth === effectiveMonth,
    )
  )
    fail(409, '该职级此月份已有薪资标准，请编辑或新增其他月份版本');
  if (typeof body.note !== 'string' || !body.note.trim() || body.note.length > 500)
    fail(400, '请填写制定或调整原因（最多 500 字）');
  const now = new Date().toISOString(),
    row = {
      ...(previous || {}),
      id: id || nextId(),
      type: TYPE,
      tenantId: actor.tenantId,
      gradeId: grade.id,
      name: grade.name,
      gradeCode: grade.code,
      deptId: gradeDepartment(state, grade).id,
      department: gradeDepartment(state, grade).name,
      effectiveMonth,
      ...Object.fromEntries(salaryInputs.map((k) => [k, cents(body[k])])),
      note: body.note.trim(),
      revision: (previous?.revision || 0) + 1,
      updatedAt: now,
      versions: [
        ...(previous?.versions || []),
        ...(previous
          ? [
              {
                ...Object.fromEntries(salaryInputs.map((k) => [k, previous[k]])),
                revision: previous.revision,
                note: previous.note,
                updatedAt: previous.updatedAt,
              },
            ]
          : []),
      ],
      history: [
        ...(previous?.history || []),
        {
          action: previous ? '调整职级薪资标准' : '制定职级薪资标准',
          actor: actor.realName,
          time: now,
          note: body.note.trim(),
        },
      ],
    };
  store.transaction(() => {
    store.put('hr_records', row);
    store.audit(actor, '职级薪资标准', row.id, body.note.trim());
  });
  send(row);
  return true;
}
