import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.mjs';
import { migrateOa, oaFields } from '../oa-model.mjs';

test('OA persistence, scopes, field protection and workflow transitions', async t => {
  const { server, store } = createApp({ dbPath: ':memory:' });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const req = async (path, token, method = 'GET', body) => {
    const response = await fetch(base + '/api' + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, ...(await response.json()) };
  };
  const login = async name => (await req('/auth/login', null, 'POST', { username: name, password: 'Vben#2026!' })).data.accessToken;
  const root = await login('vben'), manager = await login('admin'), jack = await login('jack'), finance = await login('finance');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close(); });
  const form = (day = '24') => ({ leaveType: 'personal', startAt: `2026-11-${day}T09:00:00+08:00`, endAt: `2026-11-${day}T18:00:00+08:00`, reason: 'private-reason' });
  let leaveId;

  await t.test('migration is additive and idempotent; login required', async () => {
    assert.equal((await req('/oa/employees')).status, 401);
    const before = store.load(); migrateOa(store); const after = store.load();
    assert.equal(after.employees.length, 4); assert.equal(after.roles.length, before.roles.length); assert.deepEqual(before.users, after.users);
    assert(after.roles.some(r => r.name === '人事专员'));
    assert.deepEqual(after.roles.find(r => r.id === 'staff').policies.oa_attendance.fields.checkIn, { read: 'full', write: true });
  });
  await t.test('list counts, employee edits and hidden-field search enforce scopes', async () => {
    assert.equal((await req('/oa/employees', root)).data.total, 4);
    assert.equal((await req('/oa/employees', jack)).data.total, 1);
    assert.equal((await req('/oa/employees', manager)).data.total, 2);
    assert.equal((await req('/oa/employees/oa-employee-u-jack', root, 'PUT', { phone: '13811112222', emergencyContact: 'private-contact' })).status, 200);
    const row = (await req('/oa/employees', manager)).data.items.find(r => r.id === 'oa-employee-u-jack');
    assert(!Object.hasOwn(row, 'phone')); assert(!Object.hasOwn(row, 'emergencyContact'));
    assert.equal((await req('/oa/employees?q=private-contact', manager)).data.total, 0);
    assert.equal((await req('/oa/employees/oa-employee-u-jack', jack, 'PUT', { phone: '123' })).status, 403);
    assert.equal((await req('/oa/employees/oa-employee-u-finance', manager, 'PUT', { position: 'x' })).status, 404);
    assert.equal((await req('/oa/employees/oa-employee-u-jack', root, 'PUT', { ownerId: 'u-finance' })).status, 400);
  });
  await t.test('clock uses server date, rejects duplicates and forged identity/time', async () => {
    assert.equal((await req('/oa/attendance/clock', jack, 'POST', { action: 'in', checkIn: 'fake' })).status, 400);
    const role = store.load().roles.find(r => r.id === 'staff');
    const original = structuredClone(role);
    role.policies.oa_attendance.fields.checkIn.write = false;
    store.put('roles', role);
    assert.equal((await req('/oa/attendance/clock', jack, 'POST', { action: 'in' })).status, 403);
    store.put('roles', original);
    const results = await Promise.all([req('/oa/attendance/clock', jack, 'POST', { action: 'in' }), req('/oa/attendance/clock', jack, 'POST', { action: 'in' })]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const firstIn = results.find(r => r.status === 200).data;
    assert.equal((await req('/oa/context', jack)).data.todayRecord.checkOut, '');
    assert.equal((await req('/oa/attendance/clock', finance, 'POST', { action: 'out' })).status, 409);
    const checkOutPolicy = structuredClone(store.load().roles.find(r => r.id === 'staff'));
    checkOutPolicy.policies.oa_attendance.fields.checkOut.write = false;
    store.put('roles', checkOutPolicy);
    assert.equal((await req('/oa/attendance/clock', jack, 'POST', { action: 'out' })).status, 403);
    const restoredPolicy = structuredClone(store.load().roles.find(r => r.id === 'staff'));
    restoredPolicy.policies.oa_attendance.fields.checkOut.write = true;
    store.put('roles', restoredPolicy);
    const firstOut = await req('/oa/attendance/clock', jack, 'POST', { action: 'out' });
    assert.equal(firstOut.status, 200);
    assert.equal(firstOut.data.todayWorkedMs, Date.parse(firstOut.data.checkOut) - Date.parse(firstIn.checkIn));
    assert.equal((await req('/oa/context', jack)).data.todayRecord.status, 'checked_out');
    assert.equal((await req('/oa/attendance/clock', jack, 'POST', { action: 'out' })).status, 409);
    const overtimeIn = await req('/oa/attendance/clock', jack, 'POST', { action: 'in' });
    assert.equal(overtimeIn.status, 200);
    assert.notEqual(overtimeIn.data.id, firstIn.id);
    assert.equal((await req('/oa/context', jack)).data.todayRecord.checkIn, overtimeIn.data.checkIn);
    assert.equal((await req('/oa/context', jack)).data.todayRecord.checkOut, '');
    assert.equal((await req('/oa/attendance/clock', jack, 'POST', { action: 'in' })).status, 409);
    const overtimeOut = await req('/oa/attendance/clock', jack, 'POST', { action: 'out' });
    assert.equal(overtimeOut.status, 200);
    assert.equal(overtimeOut.data.id, overtimeIn.data.id);
    assert.ok(Date.parse(overtimeOut.data.checkOut) >= Date.parse(overtimeIn.data.checkIn));
    assert.equal(overtimeOut.data.todayWorkedMs, firstOut.data.todayWorkedMs + Date.parse(overtimeOut.data.checkOut) - Date.parse(overtimeIn.data.checkIn));
    const list = (await req('/oa/attendance', jack)).data;
    assert.equal(list.total, 2);
    assert.equal(list.items.filter((r) => r.status === 'checked_out').length, 2);
    assert.equal((await req('/oa/attendance', finance)).data.total, 0);
    assert.equal((await req('/oa/attendance/export', jack)).data.length, 0);
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(firstIn.checkIn));
    const filtered = (await req(`/oa/attendance?startDate=${today}&endDate=${today}`, jack)).data;
    assert.equal(filtered.total, 2);
    assert.equal(
      filtered.items.reduce((sum, row) => sum + row.workedMs, 0),
      overtimeOut.data.todayWorkedMs,
    );
    assert.equal(
      (await req(`/oa/attendance?startDate=2000-01-01&endDate=2000-01-02`, root)).data.total,
      0,
    );
    assert.equal(
      (await req(`/oa/attendance?startDate=${today}&endDate=${today}&ownerId=u-jack`, root)).data.total,
      2,
    );
    assert.equal(
      (await req(`/oa/attendance?startDate=${today}&endDate=${today}&ownerId=u-finance`, root)).data.total,
      0,
    );
    const overview = (await req(`/oa/attendance/overview?startDate=${today}&endDate=${today}`, jack)).data;
    assert.equal(overview.days.length, 1);
    assert.equal(overview.days[0].workDate, today);
    assert.equal(overview.days[0].employeeCount, 1);
    assert.equal(overview.days[0].recordCount, 2);
    assert.equal(overview.days[0].openCount, 0);
    assert.equal(overview.summary.attendedDays, 1);
    assert.equal(overview.summary.totalWorkedMs, overtimeOut.data.todayWorkedMs);
    assert.equal(overview.employees[0].ownerId, 'u-jack');
    assert.equal(
      (await req(`/oa/attendance/overview?startDate=${today}&endDate=${today}`, finance)).data.days.length,
      0,
    );
    assert.equal(
      (await req(`/oa/attendance/overview?startDate=not-a-date&endDate=${today}`, jack)).status,
      400,
    );
    const previousDate = new Date(
      Date.parse(`${today}T00:00:00Z`) - 86_400_000,
    ).toISOString().slice(0, 10);
    const state = store.load();
    store.put('attendance', {
      id: 'attendance-previous-day',
      tenantId: state.attendance[0].tenantId,
      type: 'oa_attendance',
      ownerId: 'u-jack',
      workDate: previousDate,
      checkIn: `${previousDate}T09:00:00+08:00`,
      checkOut: `${previousDate}T17:30:00+08:00`,
      status: 'checked_out',
    });
    const rangeOverview = (await req(`/oa/attendance/overview?startDate=${previousDate}&endDate=${today}`, jack)).data;
    assert.equal(rangeOverview.days.length, 2);
    assert.deepEqual(rangeOverview.days.map((day) => day.workDate), [previousDate, today]);
    assert.equal(rangeOverview.summary.attendedDays, 2);
    assert.equal(rangeOverview.summary.recordCount, 3);
    assert.equal(
      rangeOverview.summary.totalWorkedMs,
      overtimeOut.data.todayWorkedMs + 8.5 * 3_600_000,
    );
    const rangeList = (await req(`/oa/attendance?startDate=${previousDate}&endDate=${today}`, jack)).data;
    assert.equal(rangeList.total, 3);
    assert.equal(
      rangeList.items.find((row) => row.workDate === previousDate)?.workedMs,
      8.5 * 3_600_000,
    );
    const filteredOverview = (await req(
      `/oa/attendance/overview?startDate=${previousDate}&endDate=${today}&ownerId=u-jack`,
      root,
    )).data;
    assert.equal(filteredOverview.employees.length, 1);
    assert.equal(filteredOverview.employees[0].ownerId, 'u-jack');
    assert.equal(filteredOverview.summary.recordCount, 3);
    assert.equal(
      (await req(
        `/oa/attendance/overview?startDate=${previousDate}&endDate=${today}&ownerId=u-finance`,
        root,
      )).data.days.length,
      0,
    );
    const lateDate = '2026-10-15';
    const tenantId = store.load().attendance[0].tenantId;
    for (const [ownerId, checkIn] of [
      ['u-jack', '09:00:00'],
      ['u-finance', '10:05:00'],
    ]) {
      store.put('attendance', {
        id: `attendance-late-${ownerId}`,
        tenantId,
        type: 'oa_attendance',
        ownerId,
        workDate: lateDate,
        checkIn: `${lateDate}T${checkIn}+08:00`,
        checkOut: `${lateDate}T18:00:00+08:00`,
        status: 'checked_out',
      });
    }
    store.put('attendance', {
      id: 'attendance-late-u-jack-later',
      tenantId,
      type: 'oa_attendance',
      ownerId: 'u-jack',
      workDate: lateDate,
      checkIn: `${lateDate}T10:30:00+08:00`,
      checkOut: `${lateDate}T11:00:00+08:00`,
      status: 'checked_out',
    });
    const lateOverview = (await req(
      `/oa/attendance/overview?startDate=${lateDate}&endDate=${lateDate}`,
      root,
    )).data;
    assert.equal(lateOverview.days[0].employeeCount, 2);
    assert.equal(lateOverview.days[0].checkedInCount, 2);
    assert.equal(lateOverview.days[0].recordCount, 3);
    assert.equal(lateOverview.days[0].lateCount, 1);
    const jackLateOverview = (await req(
      `/oa/attendance/overview?startDate=${lateDate}&endDate=${lateDate}&ownerId=u-jack`,
      root,
    )).data;
    assert.equal(jackLateOverview.days[0].lateCount, 0);
    const financeLateOverview = (await req(
      `/oa/attendance/overview?startDate=${lateDate}&endDate=${lateDate}&ownerId=u-finance`,
      root,
    )).data;
    assert.equal(financeLateOverview.days[0].lateCount, 1);
  });
  await t.test('leave validation rejects spoofed fields, invalid times and overlapping intervals', async () => {
    assert.equal((await req('/oa/leaves', jack, 'POST', { ...form(), ownerId: 'u-finance' })).status, 400);
    assert.equal((await req('/oa/leaves', jack, 'POST', { ...form(), endAt: form().startAt })).status, 400);
    assert.equal((await req('/oa/leaves', jack, 'POST', { ...form(), startAt: '2026-02-30T09:00:00+08:00' })).status, 400);
    const result = await req('/oa/leaves', jack, 'POST', form()); assert.equal(result.status, 200); leaveId = result.data.id;
    assert.equal((await req('/oa/leaves', jack, 'POST', form())).status, 409);
    assert.equal((await req('/oa/leaves', finance)).data.total, 0);
  });
  await t.test('approval scope, self approval, rejection reason and stale state are enforced', async () => {
    assert.equal((await req('/oa/approvals', jack)).data.total, 0);
    assert.equal((await req('/oa/approvals', manager)).data.total, 1);
    assert.equal((await req(`/oa/leaves/${leaveId}/review`, jack, 'POST', { decision: 'approved' })).status, 403);
    assert.equal((await req(`/oa/leaves/${leaveId}/review`, finance, 'POST', { decision: 'approved' })).status, 404);
    assert.equal((await req(`/oa/leaves/${leaveId}/review`, manager, 'POST', { decision: 'rejected' })).status, 400);
    const approvals = await Promise.all([req(`/oa/leaves/${leaveId}/review`, manager, 'POST', { decision: 'approved' }), req(`/oa/leaves/${leaveId}/review`, root, 'POST', { decision: 'approved' })]);
    assert.deepEqual(approvals.map(r => r.status).sort(), [200, 409]);
    assert.equal((await req(`/oa/leaves/${leaveId}/cancel`, jack, 'POST', {})).status, 409);
    const own = await req('/oa/leaves', root, 'POST', form('25'));
    assert.equal((await req(`/oa/leaves/${own.data.id}/review`, root, 'POST', { decision: 'approved' })).status, 403);
  });
  await t.test('withdrawal allows only pending own requests and enables a new application', async () => {
    const result = await req('/oa/leaves', jack, 'POST', form('26'));
    assert.equal((await req(`/oa/leaves/${result.data.id}/cancel`, manager, 'POST', {})).status, 403);
    assert.equal((await req(`/oa/leaves/${result.data.id}/cancel`, jack, 'POST', {})).status, 200);
    assert.equal((await req(`/oa/leaves/${result.data.id}/review`, manager, 'POST', { decision: 'approved' })).status, 409);
    assert.equal((await req('/oa/leaves', jack, 'POST', form('26'))).status, 200);
  });
  await t.test('editing allows only pending own requests and validates the result', async () => {
    const created = await req('/oa/leaves', jack, 'POST', form('23'));
    assert.equal(created.status, 200);
    const id = created.data.id;
    assert.equal((await req('/oa/leaves', jack)).data.items.find(r => r.id === id)._access.canEdit, true);
    const body = { ...form('23'), startAt: '2026-11-23T13:00:00+08:00', endAt: '2026-11-23T18:00:00+08:00', reason: 'updated-reason' };
    assert.equal((await req(`/oa/leaves/${id}`, manager, 'PUT', body)).status, 403);
    assert.equal((await req(`/oa/leaves/${id}`, jack, 'PUT', { ...body, endAt: body.startAt })).status, 400);
    assert.equal((await req(`/oa/leaves/${id}`, jack, 'PUT', body)).status, 200);
    const edited = (await req('/oa/leaves', jack)).data.items.find(r => r.id === id);
    assert.equal(edited.reason, 'updated-reason'); assert.equal(edited.startAt, new Date(body.startAt).toISOString());
    assert.equal((await req(`/oa/leaves/${id}/review`, manager, 'POST', { decision: 'approved' })).status, 200);
    assert.equal((await req(`/oa/leaves/${id}`, jack, 'PUT', body)).status, 409);
  });
  await t.test('instance grants, masking, revocation and export field rules apply to OA', async () => {
    const fields = oaFields('oa_employee', ['email', 'emergencyContact', 'notes']); fields.phone.read = 'mask';
    const g = await req('/rbac/grants', root, 'POST', { resourceId: 'oa-employee-u-jack', subjectType: 'user', subjectId: 'u-finance', enabled: true, expiresAt: '', actions: ['read', 'export'], fields });
    assert.equal(g.status, 200);
    const row = (await req('/oa/employees', finance)).data.items.find(r => r.id === 'oa-employee-u-jack');
    assert.equal(row.phone, '138****2222'); assert(!Object.hasOwn(row, 'emergencyContact'));
    const exported = (await req('/oa/employees/export', finance)).data; assert.equal(exported.length, 1); assert.equal(exported[0].phone, '138****2222'); assert(!Object.hasOwn(exported[0], '_access'));
    assert.equal((await req('/oa/employees?q=13811112222', finance)).data.total, 0);
    await req(`/rbac/grants/${g.data.id}`, root, 'DELETE');
    assert.equal((await req('/oa/employees', finance)).data.total, 1);
  });
  await t.test('role changes revoke live permissions; HR can create and edit employee records', async () => {
    const role = store.load().roles.find(r => r.id === 'staff');
    const updated = structuredClone(role); updated.policies.oa_leave.actions = [];
    assert.equal((await req(`/rbac/roles/${role.id}`, root, 'PUT', updated)).status, 200);
    assert.equal((await req('/oa/leaves', jack, 'POST', form('27'))).status, 403);
    store.put('roles', role);
    const user = store.load().users.find(u => u.id === 'u-finance'); store.put('users', { ...user, roleIds: [...user.roleIds, `${user.tenantId}:oa-hr`] });
    assert.equal((await req('/oa/employees/oa-employee-u-jack', finance, 'PUT', { position: '客户经理' })).status, 200);
    const created = await req('/rbac/users', root, 'POST', { username: 'new.employee', realName: '新员工', enabled: true, deptId: 'sales', roleIds: ['staff'], password: 'TestPass123!' });
    const employee = await req('/oa/employees', finance, 'POST', { ownerId: created.data.id, employeeNo: 'NEW-001', position: '助理', status: 'probation' });
    assert.equal(employee.status, 200);
    assert.equal((await req('/oa/employees', finance, 'POST', { ownerId: created.data.id, employeeNo: 'NEW-002' })).status, 409);
    assert.equal((await req(`/rbac/users/${created.data.id}`, root, 'DELETE')).status, 409);
  });
  await t.test('employee creation generates hashed credentials and department edits keep the account in sync', async () => {
    const body = { name: '自动账号员工', deptId: 'sales', employeeNo: ' emp9901 ', status: 'active' };
    const before = store.load();
    assert.equal((await req('/oa/employees', jack, 'POST', body)).status, 403);
    assert.equal((await req('/oa/employees', root, 'POST', { ...body, deptId: 'missing' })).status, 400);
    assert.equal(store.load().users.length, before.users.length);
    assert.equal(store.load().employees.length, before.employees.length);
    const created = await req('/oa/employees', root, 'POST', body);
    assert.equal(created.status, 200);
    assert.equal(created.data.username, 'xnemp9901');
    assert.match(created.data.initialPassword, /^Aa1![A-Za-z0-9_-]{24}$/);
    const employee = store.load().employees.find(row => row.id === created.data.id);
    assert.equal(employee.employeeNo, 'EMP9901');
    const user = store.load().users.find(row => row.id === employee.ownerId);
    const context = (await req('/oa/context', root)).data;
    assert.equal(context.depts.find(dept => dept.id === 'sales-east').parentId, 'sales');
    assert(context.employeePositions.every(position => position.name && position.deptId));
    assert.equal(user.deptId, 'sales');
    assert.deepEqual(user.roleIds, ['staff']);
    assert.notEqual(user.passwordHash, '12345678');
    assert(!JSON.stringify(user).includes('12345678'));
    assert.equal((await req('/auth/login', null, 'POST', { username: created.data.username, password: created.data.initialPassword })).status, 200);
    assert.equal((await req('/oa/employees', root, 'POST', body)).status, 409);
    assert.equal((await req('/oa/employees', root, 'POST', { ...body, employeeNo: 'emp9901' })).status, 409);
    assert.equal((await req(`/oa/employees/${employee.id}`, root, 'PUT', { employeeNo: ' eMp9901 ' })).status, 200);
    assert.equal(store.load().employees.find(row => row.id === employee.id).employeeNo, 'EMP9901');
    assert.equal((await req('/oa/employees/oa-employee-u-jack', root, 'PUT', { employeeNo: ' emp9901 ' })).status, 409);
    assert.equal((await req(`/oa/employees/${employee.id}`, root, 'PUT', { employeeNo: ' emp9902 ' })).status, 200);
    assert.equal(store.load().employees.find(row => row.id === employee.id).employeeNo, 'EMP9902');
    assert.equal((await req(`/oa/employees/${employee.id}`, root, 'PUT', { deptId: 'finance' })).status, 200);
    const updated = store.load();
    assert.equal(updated.users.find(row => row.id === user.id).deptId, 'finance');
    assert.equal(updated.employees.find(row => row.id === employee.id).deptId, 'finance');
    assert.equal(updated.users.find(row => row.id === user.id).passwordHash, user.passwordHash);
    assert.equal(updated.users.length, before.users.length + 1);
  });

  await t.test('tenant isolation applies to admin and audit does not include private form content', async () => {
    const row = store.load().employees[0]; store.put('employees', { ...row, id: 'other-tenant-record', tenantId: 'other', employeeNo: 'OTHER' });
    assert(!(await req('/oa/employees', root)).data.items.some(r => r.id === 'other-tenant-record'));
    assert.equal((await req('/oa/employees/other-tenant-record', root, 'PUT', { position: 'x' })).status, 404);
    const logs = (await req('/rbac/audit', root)).data;
    assert(logs.some(r => r.action === 'OA提交请假'));
    assert(!JSON.stringify(logs).includes('private-reason'));
    assert(!JSON.stringify(logs).includes('private-contact'));
  });
});
