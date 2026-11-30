import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { createApp } from '../server.mjs';
import { migrateSalaryStandards } from '../salary-standards.mjs';
async function setup(t) {
  const { store, server } = createApp({ dbPath: ':memory:' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
  });
  const state = store.load(),
    root = state.users.find((u) => u.username === 'vben'),
    staff = state.users.find((u) => u.username === 'jack');
  const headers = new Map();
  for (const u of [root, staff]) {
    const token = randomBytes(32).toString('hex'),
      hash = (v) => createHash('sha256').update(v).digest('hex');
    store.db
      .prepare('INSERT INTO sessions VALUES (?,?,?,?,?)')
      .run(
        hash(token),
        hash(randomBytes(32).toString('hex')),
        u.id,
        Date.now() + 60000,
        Date.now() + 60000,
      );
    headers.set(u.id, token);
  }
  async function call(path, method = 'GET', body, user = root) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api` + path, {
      method,
      headers: {
        Authorization: `Bearer ${headers.get(user.id)}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json();
    return { status: response.status, data: json.data, message: json.message };
  }
  const grade = {
    id: 'grade-finance-P3',
    type: 'oa_job_grade',
    tenantId: root.tenantId,
    ownerId: root.id,
    deptId: '财务部',
    name: '会计',
    code: 'P3',
    category: '技术岗',
    salaryBand: '6000-10000',
    status: 'active',
  };
  store.put('hr_records', grade);
  return { store, root, staff, call, grade };
}
const standard = (grade) => ({
  gradeId: grade.id,
  effectiveMonth: '2026-01',
  baseSalary: 8000.25,
  allowance: 500,
  performanceBase: 2000,
  socialInsurance: 500,
  housingFund: 300,
  tax: 100,
  note: 'P3 默认薪资',
});
const employee = (grade, n, date = '2026-11-01') => ({
  name: `薪资关联员工${n}`,
  employeeNo: `GRADE${n}`,
  deptId: 'finance',
  position: '会计',
  gradeId: grade.id,
  joinDate: date,
  status: 'probation',
});
test('grade salary defaults are versioned and atomically assigned on employee creation', async (t) => {
  const { store, root, staff, call, grade } = await setup(t);
  assert.equal((await call('/oa/payroll/standards', 'POST', standard(grade), staff)).status, 400);
  const created = await call('/oa/payroll/standards', 'POST', standard(grade));
  assert.equal(created.status, 200, created.message);
  assert.equal(created.data.baseSalary, 800025);
  assert.equal((await call('/oa/payroll/standards', 'POST', standard(grade))).status, 409);
  const first = await call('/oa/employees', 'POST', employee(grade, 1));
  assert.equal(first.status, 200, first.message);
  const e = store.load().employees.find((e) => e.id === first.data.id),
    p = store.load().hr_records.find((p) => p.type === 'payroll_profile' && p.employeeId === e.id);
  assert.equal(e.gradeId, grade.id);
  assert.equal(p.baseSalary, 800025);
  assert.equal(p.ownerId, e.ownerId);
  assert.notEqual(p.ownerId, root.id);
  assert.equal(p.effectiveMonth, '2026-11');
  assert.equal(p.standardId, created.data.id);
  const future = await call('/oa/payroll/standards', 'POST', {
    ...standard(grade),
    effectiveMonth: '2026-12',
    baseSalary: 9500,
  });
  assert.equal(future.status, 200);
  const second = await call('/oa/employees', 'POST', employee(grade, 2, '2026-12-05'));
  assert.equal(second.status, 200);
  assert.equal(
    store
      .load()
      .hr_records.find((p) => p.employeeId === second.data.id && p.type === 'payroll_profile')
      .baseSalary,
    950000,
  );
  const revised = await call('/oa/payroll/standards/' + created.data.id, 'PUT', {
    ...standard(grade),
    baseSalary: 8200,
    revision: 1,
  });
  assert.equal(revised.status, 200);
  assert.equal(revised.data.versions.length, 1);
  assert.equal(
    (
      await call('/oa/payroll/standards/' + created.data.id, 'PUT', {
        ...standard(grade),
        revision: 1,
      })
    ).status,
    409,
  );
  assert.equal(
    store.load().hr_records.find((r) => r.id === p.id).baseSalary,
    800025,
    'standards must never retroactively change assigned salaries',
  );
  const batch = await call('/oa/payroll/batches', 'POST', {
    period: '2026-11',
    employeeIds: [e.id],
  });
  assert.equal(batch.status, 200);
  assert.equal(batch.data.lines[0].baseSalary, 800025);
  const defaults = await call('/oa/payroll/grade-default?gradeId=' + grade.id + '&month=2026-11');
  assert.equal(defaults.data.standard.baseSalary, 820000);
  assert.equal(
    (
      await call(
        '/oa/payroll/grade-default?gradeId=' + grade.id + '&month=2026-11',
        'GET',
        undefined,
        staff,
      )
    ).status,
    403,
  );
  assert.deepEqual((await call('/oa/payroll/standards', 'GET', undefined, staff)).data.items, []);
  const profiles = (await call('/oa/payroll/profiles')).data.items;
  assert.equal(profiles.find((r) => r.id === p.id).currentGradeCode, 'P3');
  migrateSalaryStandards(store);
  assert.equal(store.load().hr_records.find((r) => r.id === p.id).baseSalary, 800025);
});
test('missing standards and mismatched grades leave no partial employee, account or salary', async (t) => {
  const { store, call, grade } = await setup(t);
  const before = store.load();
  assert.equal((await call('/oa/employees', 'POST', employee(grade, 10))).status, 400);
  assert.equal(store.load().employees.length, before.employees.length);
  assert.equal(store.load().users.length, before.users.length);
  await call('/oa/payroll/standards', 'POST', standard(grade));
  assert.equal(
    (await call('/oa/employees', 'POST', { ...employee(grade, 11), deptId: 'sales' })).status,
    400,
  );
  assert.equal(
    (await call('/oa/employees', 'POST', { ...employee(grade, 12), position: '其他岗位' })).status,
    400,
  );
  assert.equal(
    (await call('/oa/employees', 'POST', employee(grade, 13, '2025-12-01'))).status,
    400,
  );
  store.put('hr_records', { ...grade, status: 'inactive' });
  assert.equal((await call('/oa/employees', 'POST', employee(grade, 14))).status, 400);
  assert.equal(store.load().employees.length, before.employees.length);
  assert.equal(store.load().users.length, before.users.length);
});
test('recruitment confirmation creates the linked salary, and unauthorized indirect salary writes fail', async (t) => {
  const { store, call, root, staff, grade } = await setup(t);
  await call('/oa/payroll/standards', 'POST', standard(grade));
  const candidate = {
    id: 'grade-candidate',
    type: 'oa_recruitment',
    tenantId: root.tenantId,
    ownerId: root.id,
    deptId: 'finance',
    name: '入职薪资验收',
    position: '会计',
    stage: 'offered',
  };
  store.put('hr_records', candidate);
  const body = {
    ...employee(grade, 20),
    phone: '13800000000',
    gender: 'female',
    birthDate: '1995-01-01',
    idNumber: 'DEMO-ID',
    education: 'bachelor',
    emergencyContact: '家属',
    emergencyContactPhone: '13800000001',
  };
  delete body.name;
  delete body.deptId;
  const entered = await call('/oa/hr/recruitment/' + candidate.id + '/onboard', 'POST', body);
  assert.equal(entered.status, 200, entered.message);
  assert.equal(
    store
      .load()
      .hr_records.find((r) => r.type === 'payroll_profile' && r.employeeId === entered.data.id)
      .baseSalary,
    800025,
  );
  assert.equal(
    (await call('/oa/hr/recruitment/' + candidate.id + '/onboard', 'POST', body)).status,
    409,
  );
  const hr = store.load().roles.find((r) => r.id === `${root.tenantId}:oa-hr`);
  store.put('roles', {
    ...hr,
    id: 'recruiter-no-payroll',
    policies: { ...hr.policies, oa_payroll: { ...hr.policies.oa_payroll, actions: ['read'] } },
  });
  store.put('users', { ...staff, roleIds: ['recruiter-no-payroll'] });
  const counts = store.load();
  assert.equal((await call('/oa/employees', 'POST', employee(grade, 21), staff)).status, 403);
  assert.equal(store.load().users.length, counts.users.length);
  assert.equal(store.load().employees.length, counts.employees.length);
});
