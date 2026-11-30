import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { openStore } from '../store.mjs';
import { migrateOa, OA_FIELDS } from '../oa-model.mjs';
import {
  handleEmployeeChanges,
  applyDueEmployeeChanges,
  changeToday,
} from '../employee-changes.mjs';
import { createApp } from '../server.mjs';
const salary = {
  baseSalary: 11000,
  allowance: 1000,
  performanceBase: 1500,
  socialInsurance: 700,
  housingFund: 500,
  tax: 100,
};
function setup(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  migrateOa(store);
  const state = store.load(),
    actor = state.users.find((u) => u.id === 'u-vben'),
    tenantId = actor.tenantId;
  const employee = {
    ...state.employees.find((e) => e.ownerId === 'u-admin'),
    deptId: 'sales',
    position: '销售代表',
    gradeId: 'change-grade-before',
  };
  store.put('employees', employee);
  for (const [id, deptId, name, code] of [
    ['change-grade-before', 'sales', '销售代表', 'P3'],
    ['change-grade-after', 'finance', '财务专员', 'P4'],
  ])
    store.put('hr_records', {
      id,
      type: 'oa_job_grade',
      tenantId,
      deptId,
      name,
      code,
      status: 'active',
      ownerId: actor.id,
    });
  store.put('hr_records', {
    id: 'change-profile',
    type: 'payroll_profile',
    tenantId,
    employeeId: employee.id,
    ownerId: employee.ownerId,
    deptId: 'sales',
    effectiveMonth: changeToday().slice(0, 7),
    baseSalary: 1000000,
    allowance: 50000,
    performanceBase: 100000,
    socialInsurance: 70000,
    housingFund: 50000,
    tax: 10000,
    revision: 1,
    versions: [],
    history: [],
  });
  const call = (method, suffix = '', body = {}, user = actor) => {
    let result;
    const path = '/api/oa/employee-changes' + suffix;
    assert.equal(
      handleEmployeeChanges({
        path: path.split('?')[0],
        method,
        body,
        url: new URL('http://test' + path),
        state: store.load(),
        store,
        actor: user,
        send: (data) => {
          result = data;
        },
      }),
      true,
    );
    return result;
  };
  const draft = (overrides = {}) =>
    call('POST', '', {
      employeeId: employee.id,
      changeType: 'both',
      effectiveDate: changeToday(),
      gradeId: 'change-grade-after',
      salary,
      reason: '岗位职责调整与薪资晋级',
      ...overrides,
    });
  const submit = (row) =>
    call('POST', `/${row.id}/submit`, { revision: row.revision });
  return { store, actor, employee, call, draft, submit };
}
test('confirmed changes atomically update job, linked account and salary with immutable history', (t) => {
  const { store, employee, call, draft, submit } = setup(t);
  const row = draft();
  assert.equal(row.status, 'draft');
  assert.equal(
    store.load().users.find((u) => u.id === employee.ownerId).deptId,
    'sales',
  );
  const done = submit(row);
  assert.equal(done.status, 'effective');
  const state = store.load();
  assert.equal(
    state.employees.find((e) => e.id === employee.id).position,
    '财务专员',
  );
  assert.equal(
    state.users.find((u) => u.id === employee.ownerId).deptId,
    'finance',
  );
  const profile = state.hr_records.find((r) => r.id === 'change-profile');
  assert.equal(profile.baseSalary, 1100000);
  assert.equal(profile.versions[0].baseSalary, 1000000);
  assert.equal(profile.changeId, row.id);
  assert.equal(done.before.position, '销售代表');
  assert.equal(done.after.position, '财务专员');
  assert.equal(done.salaryBefore.baseSalary, 1000000);
  assert.throws(
    () => submit(row),
    (e) => e.status === 409,
  );
  assert.throws(
    () => call('PUT', `/${row.id}`, { revision: done.revision }),
    (e) => e.status === 409,
  );
  applyDueEmployeeChanges(store);
  assert.equal(
    store.load().hr_records.find((r) => r.id === 'change-profile').revision,
    2,
  );
});
test('future changes wait, prevent competing schedules, allow cancellation, and execute once', (t) => {
  const { store, employee, call, draft, submit } = setup(t),
    future = changeToday(Date.now() + 35 * 86400000);
  let row = submit(draft({ effectiveDate: future }));
  assert.equal(row.status, 'scheduled');
  applyDueEmployeeChanges(store);
  assert.equal(
    store.load().users.find((u) => u.id === employee.ownerId).deptId,
    'sales',
  );
  const second = draft({ effectiveDate: future });
  assert.throws(
    () => submit(second),
    (e) => e.status === 409,
  );
  call('POST', `/${row.id}/cancel`, { revision: row.revision });
  row = submit(second);
  applyDueEmployeeChanges(store, future);
  applyDueEmployeeChanges(store, future);
  assert.equal(
    store.load().hr_records.find((r) => r.id === row.id).status,
    'effective',
  );
  assert.equal(
    store
      .load()
      .hr_records.filter(
        (r) => r.type === 'payroll_profile' && r.changeId === row.id,
      ).length,
    1,
  );
  assert.equal(
    store.load().hr_records.find((r) => r.id === 'change-profile').baseSalary,
    1000000,
  );
});
test('stale salary and revoked permissions stop scheduled work without partial employee writes', (t) => {
  const { store, employee, draft, submit } = setup(t),
    tomorrow = changeToday(Date.now() + 86400000);
  const row = submit(draft({ effectiveDate: tomorrow }));
  const profile = store
    .load()
    .hr_records.find((r) => r.id === 'change-profile');
  store.put('hr_records', { ...profile, revision: 2, baseSalary: 1250000 });
  applyDueEmployeeChanges(store, tomorrow);
  const failed = store.load().hr_records.find((r) => r.id === row.id);
  assert.equal(failed.status, 'failed');
  assert.match(failed.error, /薪资档案已发生变化/);
  assert.equal(
    store.load().users.find((u) => u.id === employee.ownerId).deptId,
    'sales',
  );
  assert.equal(
    store.load().hr_records.find((r) => r.id === 'change-profile').baseSalary,
    1250000,
  );
  const next = submit(draft({ effectiveDate: tomorrow }));
  const user = store.load().users.find((u) => u.id === 'u-vben');
  store.put('users', { ...user, enabled: false });
  applyDueEmployeeChanges(store, tomorrow);
  assert.equal(
    store.load().hr_records.find((r) => r.id === next.id).status,
    'failed',
  );
});
test('cross-tenant access, hidden salary fields, stale drafts and invalid amounts are rejected', (t) => {
  const { store, actor, employee, call, draft, submit } = setup(t);
  const row = draft();
  assert.throws(
    () => call('GET', `/${row.id}`, {}, { ...actor, tenantId: 'other' }),
    (e) => e.status === 404,
  );
  const fields = Object.fromEntries(
    Object.keys(OA_FIELDS.oa_employee).map((k) => [
      k,
      { read: 'full', write: true },
    ]),
  );
  const gradeFields = Object.fromEntries(
    ['name', 'code', 'deptId', 'status'].map((k) => [
      k,
      { read: 'full', write: false },
    ]),
  );
  store.put('roles', {
    id: 'job-only',
    tenantId: actor.tenantId,
    enabled: true,
    policies: {
      oa_employee: { scope: 'all', actions: ['read', 'update'], fields },
      oa_job_grade: { scope: 'all', actions: ['read'], fields: gradeFields },
    },
  });
  const hr = { ...actor, roleIds: ['job-only'] };
  assert.equal(call('GET', '', {}, hr).total, 0);
  assert.throws(
    () =>
      call(
        'POST',
        '',
        {
          employeeId: employee.id,
          changeType: 'salary',
          effectiveDate: changeToday(),
          salary,
          reason: '测试',
        },
        hr,
      ),
    (e) => e.status === 403,
  );
  assert.throws(
    () => draft({ salary: { ...salary, baseSalary: -1 } }),
    (e) => e.status === 400,
  );
  assert.throws(
    () => draft({ effectiveDate: '2026-02-30' }),
    (e) => e.status === 400,
  );
  store.put('employees', {
    ...store.load().employees.find((e) => e.id === employee.id),
    position: '新岗位',
  });
  assert.throws(
    () => submit(row),
    (e) => e.status === 409,
  );
});
test('storage failure rolls back account, employee and salary together', (t) => {
  const { store, employee, draft, submit } = setup(t),
    row = draft(),
    put = store.put;
  store.put = (table, value) => {
    if (value.type === 'payroll_profile')
      throw new Error('simulated storage failure');
    return put(table, value);
  };
  assert.throws(() => submit(row), /simulated storage failure/);
  store.put = put;
  const state = store.load();
  assert.equal(
    state.employees.find((e) => e.id === employee.id).position,
    '销售代表',
  );
  assert.equal(
    state.users.find((u) => u.id === employee.ownerId).deptId,
    'sales',
  );
  assert.equal(state.hr_records.find((r) => r.id === row.id).status, 'draft');
});
test('HTTP endpoint is authenticated and navigation puts employee changes immediately after probation', async (t) => {
  const { server, store } = createApp({ dbPath: ':memory:' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  assert.equal(
    (await fetch(base + '/oa/employee-changes/options')).status,
    401,
  );
  const login = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'vben', password: 'Vben#2026!' }),
  }).then((r) => r.json());
  const options = await fetch(base + '/oa/employee-changes/options', {
    headers: { Authorization: `Bearer ${login.data.accessToken}` },
  }).then((r) => r.json());
  assert.equal(options.code, 0);
  assert.ok(options.data.departments.length);
  const { rbacMenus } = await import('../menus.mjs');
  const walk = (routes) =>
    routes.flatMap((r) => [r, ...walk(r.children || [])]);
  const nav = walk(rbacMenus(true));
  assert.equal(
    nav[nav.findIndex((r) => r.path === '/oa/probation') + 1].path,
    '/oa/employee-changes',
  );
});
