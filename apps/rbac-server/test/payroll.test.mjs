import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../server.mjs';
import { cents } from '../payroll.mjs';
import { removeMaterialFile } from '../material-files.mjs';
async function fixture(t) {
  const { server, store } = createApp({ dbPath: ':memory:' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const uploads = [];
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
    uploads.forEach(removeMaterialFile);
  });
  const state = store.load(),
    root = state.users.find((u) => u.username === 'vben'),
    staff = state.users.find((u) => u.username === 'jack'),
    reviewer = state.users.find((u) => u.username === 'admin'),
    finance = state.users.find((u) => u.username === 'finance');
  store.put('users', { ...reviewer, roleIds: [`${root.tenantId}:oa-hr`] });
  const headers = {};
  for (const user of [root, staff, reviewer, finance]) {
    const token = randomBytes(32).toString('hex'),
      hash = (v) => createHash('sha256').update(v).digest('hex');
    store.db
      .prepare('INSERT INTO sessions VALUES (?,?,?,?,?)')
      .run(
        hash(token),
        hash(randomBytes(32).toString('hex')),
        user.id,
        Date.now() + 300000,
        Date.now() + 300000,
      );
    headers[user.id] = { Authorization: `Bearer ${token}` };
  }
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function call(path, method = 'GET', body, user = root) {
    const res = await fetch(base + path, {
      method,
      headers: { ...headers[user.id], 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json();
    return { status: res.status, data: json.data, message: json.message };
  }
  const employee = state.employees.find((e) => e.ownerId === staff.id),
    other = state.employees.find((e) => e.ownerId === finance.id);
  async function upload() {
    const res = await fetch(base + '/oa/payroll-uploads', {
      method: 'POST',
      headers: {
        ...headers[root.id],
        'Content-Type': 'application/pdf',
        'X-File-Name': encodeURIComponent('发放凭证.pdf'),
      },
      body: Buffer.from('%PDF-1.4\npayroll receipt'),
    });
    assert.equal(res.status, 200);
    const id = (await res.json()).data.uploadId;
    uploads.push(id);
    return { uploadId: id };
  }
  return { store, call, root, staff, reviewer, finance, employee, other, upload };
}
const api = '/oa/payroll';
const profile = (e) => ({
  employeeId: e.id,
  effectiveMonth: '2026-01',
  baseSalary: 10000.01,
  allowance: 200,
  performanceBase: 1000,
  socialInsurance: 500,
  housingFund: 300,
  tax: 100,
  note: '薪资核定',
});
const lineBody = (l) => ({
  lineId: l.id,
  bonus: l.bonus / 100,
  deduction: 0,
  adjustment: 0.02,
  socialInsurance: l.socialInsurance / 100,
  housingFund: l.housingFund / 100,
  tax: l.tax / 100,
  adjustmentNote: '补发两分钱',
  checked: true,
  checkNote: '已核对考勤、绩效和税费',
});
test('payroll: salary versions, source snapshots, approval, payment retry and private publication', async (t) => {
  const { store, call, root, staff, reviewer, finance, employee, other, upload } = await fixture(t);
  assert.equal((await call(api + '/profiles', 'POST', profile(employee), staff)).status, 403);
  const created = await call(api + '/profiles', 'POST', profile(employee));
  assert.equal(created.status, 200, created.message);
  assert.equal(created.data.ownerId, staff.id);
  assert.equal(created.data.baseSalary, 1000001);
  assert.equal((await call(api + '/profiles', 'POST', profile(employee))).status, 409);
  await call(api + '/profiles', 'POST', profile(other));
  const future = await call(api + '/profiles', 'POST', {
    ...profile(employee),
    effectiveMonth: '2026-12',
    baseSalary: 20000,
  });
  assert.equal(future.status, 200);
  store.put('attendance', {
    id: 'payroll-attendance',
    type: 'oa_attendance',
    tenantId: root.tenantId,
    ownerId: staff.id,
    deptId: staff.deptId,
    name: staff.realName,
    workDate: '2026-11-01',
    checkIn: '2026-11-01T09:00:00',
    checkOut: '2026-11-01T18:00:00',
    status: 'checked_out',
  });
  store.put('leaves', {
    id: 'payroll-leave',
    type: 'oa_leave',
    tenantId: root.tenantId,
    ownerId: staff.id,
    deptId: staff.deptId,
    name: staff.realName,
    startAt: '2026-10-31T09:00:00',
    endAt: '2026-11-01T18:00:00',
    leaveType: 'annual',
    status: 'approved',
    reason: 'PRIVATE',
  });
  const perf = {
    id: 'payroll-performance',
    type: 'oa_performance',
    tenantId: root.tenantId,
    ownerId: staff.id,
    deptId: staff.deptId,
    employeeId: employee.id,
    name: staff.realName,
    period: '2026-11',
    status: 'completed',
    score: 85.5,
    rating: 'B',
  };
  store.put('hr_records', perf);
  const generated = await call(api + '/batches', 'POST', {
    period: '2026-11',
    employeeIds: [employee.id, other.id],
  });
  assert.equal(generated.status, 200, generated.message);
  let batch = generated.data;
  const path = api + '/batches/' + batch.id;
  assert.equal(batch.lines[0].baseSalary, 1000001);
  assert.equal(batch.lines[0].bonus, 85500);
  assert.equal(batch.lines[0].source.attendance.length, 1);
  assert.equal(batch.lines[0].source.leaves.length, 1);
  assert(!JSON.stringify(batch).includes('PRIVATE'));
  assert(batch.lines[1].source.warnings.length);
  assert.equal(
    (await call(api + '/batches', 'POST', { period: '2026-11', employeeIds: [employee.id] }))
      .status,
    409,
  );
  assert.equal((await call(path, 'GET', undefined, staff)).status, 404);
  assert.deepEqual((await call(api + '/slips', 'GET', undefined, staff)).data.items, []);
  assert.deepEqual((await call(api + '/profiles', 'GET', undefined, staff)).data.items, []);
  assert.equal(
    (await call('/oa/hr/payroll', 'POST', { name: 'forged', status: 'paid' }, staff)).status,
    403,
  );
  assert.equal(
    (await call(path + '/submit', 'POST', { revision: batch.revision, reviewerId: reviewer.id }))
      .status,
    400,
  );
  assert.equal((await call(path + '/payment', 'POST', { revision: batch.revision })).status, 403);
  const amended = await call(api + '/profiles/' + created.data.id, 'PUT', {
    ...profile(employee),
    baseSalary: 11000,
    revision: created.data.revision,
  });
  assert.equal(amended.status, 200);
  assert.equal(amended.data.versions.length, 1);
  assert.equal((await call(path)).data.lines[0].baseSalary, 1000001);
  for (const l of batch.lines) {
    const res = await call(path + '/line', 'POST', { revision: batch.revision, ...lineBody(l) });
    assert.equal(res.status, 200, res.message);
    batch = res.data;
  }
  const revision = batch.revision;
  assert.equal(
    (await call(path + '/line', 'POST', { revision: 1, ...lineBody(batch.lines[0]) })).status,
    409,
  );
  const refreshed = await call(path + '/refresh', 'POST', { revision });
  assert.equal(refreshed.status, 200);
  batch = refreshed.data;
  assert(batch.lines.every((l) => !l.checked));
  for (const l of batch.lines)
    batch = (await call(path + '/line', 'POST', { revision: batch.revision, ...lineBody(l) })).data;
  assert.equal(
    (await call(path + '/submit', 'POST', { revision: batch.revision, reviewerId: root.id }))
      .status,
    400,
  );
  batch = (
    await call(path + '/submit', 'POST', { revision: batch.revision, reviewerId: reviewer.id })
  ).data;
  assert.equal(batch.status, 'submitted');
  assert.equal(
    (await call(path + '/approve', 'POST', { revision: batch.revision, note: '自己审批' })).status,
    403,
  );
  assert.equal(
    (await call(path + '/line', 'POST', { revision: batch.revision, ...lineBody(batch.lines[0]) }))
      .status,
    403,
  );
  batch = (
    await call(
      path + '/reject',
      'POST',
      { revision: batch.revision, note: '补充核对依据' },
      reviewer,
    )
  ).data;
  assert.equal(batch.status, 'rejected');
  batch = (
    await call(path + '/submit', 'POST', { revision: batch.revision, reviewerId: reviewer.id })
  ).data;
  batch = (
    await call(
      path + '/approve',
      'POST',
      { revision: batch.revision, note: '金额和依据核对无误' },
      reviewer,
    )
  ).data;
  assert.equal(batch.status, 'approved');
  assert.equal((await call(path + '/publish', 'POST', { revision: batch.revision })).status, 403);
  assert.equal((await call(path + '/refresh', 'POST', { revision: batch.revision })).status, 403);
  const success = (l) => ({
    lineId: l.id,
    status: 'success',
    amount: l.netPay / 100,
    paidAt: '2026-11-01',
    receiptNo: 'BANK-001',
    note: '已核对银行回单',
    materials: [],
  });
  assert.equal(
    (
      await call(path + '/payment', 'POST', {
        revision: batch.revision,
        ...success(batch.lines[0]),
        amount: 1,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call(path + '/payment', 'POST', {
        revision: batch.revision,
        ...success(batch.lines[0]),
        paidAt: '2026-02-30',
      })
    ).status,
    400,
  );
  batch = (
    await call(path + '/payment', 'POST', {
      revision: batch.revision,
      lineId: batch.lines[0].id,
      status: 'failed',
      note: '银行卡信息有误',
      materials: [],
    })
  ).data;
  assert.equal(batch.status, 'paying');
  const file = await upload();
  batch = (
    await call(path + '/payment', 'POST', {
      revision: batch.revision,
      ...success(batch.lines[0]),
      materials: [file],
    })
  ).data;
  assert.equal(batch.lines[0].paymentHistory.length, 2);
  const fileId = batch.lines[0].payment.materials[0].id;
  assert.equal((await call(path + '/files/' + fileId)).status, 200);
  assert.equal((await call(path + '/files/' + fileId, 'GET', undefined, staff)).status, 404);
  assert.equal(
    (
      await call(path + '/payment', 'POST', {
        revision: batch.revision,
        ...success(batch.lines[0]),
      })
    ).status,
    409,
  );
  batch = (
    await call(path + '/payment', 'POST', { revision: batch.revision, ...success(batch.lines[1]) })
  ).data;
  assert.equal(batch.status, 'paid');
  assert.equal(
    (await call(path + '/files/' + fileId)).status,
    200,
    'other payment must not remove existing evidence',
  );
  assert.deepEqual((await call(api + '/slips', 'GET', undefined, staff)).data.items, []);
  batch = (await call(path + '/publish', 'POST', { revision: batch.revision })).data;
  assert.equal(batch.status, 'published');
  const slips = (await call(api + '/slips', 'GET', undefined, staff)).data.items;
  assert.equal(slips.length, 1);
  assert.equal(slips[0].netPay, 1015503);
  assert(!('source' in slips[0]));
  assert(!('receiptNo' in slips[0]));
  assert.equal((await call(api + '/slips/' + slips[0].id, 'GET', undefined, finance)).status, 404);
  assert.equal((await call(path + '/publish', 'POST', { revision: batch.revision })).status, 403);
  assert.equal(
    (await call('/notifications', 'GET', undefined, staff)).data.items.filter(
      (n) => n.query?.slipId === slips[0].id,
    ).length,
    1,
  );
  store.put('users', { ...staff, tenantId: 'another-tenant' });
  assert.deepEqual((await call(api + '/slips', 'GET', undefined, staff)).data.items, []);
});
test('payroll: missing salaries, invalid amounts, cancellation and permission scopes', async (t) => {
  const { store, call, root, staff, reviewer, employee, other } = await fixture(t);
  assert.equal(cents('0.29'), 29);
  assert.throws(() => cents(1.001));
  assert.throws(() => cents(Infinity));
  assert.throws(() => cents(-1));
  assert.equal(cents('-1.01', true), -101);
  assert.equal(
    (await call(api + '/batches', 'POST', { period: '2026-11', employeeIds: [employee.id] }))
      .status,
    400,
  );
  assert.equal(
    (await call(api + '/profiles', 'POST', { ...profile(employee), baseSalary: '1.001' })).status,
    400,
  );
  await call(api + '/profiles', 'POST', profile(employee));
  await call(api + '/profiles', 'POST', profile(other));
  let batch = (
    await call(api + '/batches', 'POST', { period: '2026-11', employeeIds: [employee.id] })
  ).data;
  const path = api + '/batches/' + batch.id;
  const role = store.load().roles.find((r) => r.id === `${root.tenantId}:oa-hr`),
    p = role.policies.oa_payroll;
  store.put('roles', {
    ...role,
    policies: {
      ...role.policies,
      oa_payroll: { ...p, fields: { ...p.fields, netPay: { read: 'hidden', write: false } } },
    },
  });
  assert.equal((await call(path, 'GET', undefined, reviewer)).status, 404);
  assert(!(await call(path)).data.reviewers.some((u) => u.id === reviewer.id));
  store.put('roles', role);
  batch = (await call(path + '/cancel', 'POST', { revision: batch.revision, note: '月份选错' }))
    .data;
  assert.equal(batch.status, 'cancelled');
  assert.equal(
    (await call(api + '/batches', 'POST', { period: '2026-11', employeeIds: [employee.id] }))
      .status,
    200,
  );
  store.put('users', { ...staff, roleIds: [] });
  assert.equal((await call(api + '/options', 'GET', undefined, staff)).data.canManage, false);
});
test('payroll: field write protection, concurrent edits and all contributors excluded from approval', async (t) => {
  const { store, call, root, reviewer, employee } = await fixture(t);
  const role = store.load().roles.find((r) => r.id === `${root.tenantId}:oa-hr`),
    policy = role.policies.oa_payroll;
  store.put('roles', {
    ...role,
    policies: {
      ...role.policies,
      oa_payroll: {
        ...policy,
        fields: { ...policy.fields, baseSalary: { read: 'full', write: false } },
      },
    },
  });
  assert.equal((await call(api + '/profiles', 'POST', profile(employee), reviewer)).status, 403);
  store.put('roles', role);
  await call(api + '/profiles', 'POST', profile(employee));
  let batch = (
    await call(api + '/batches', 'POST', { period: '2026-11', employeeIds: [employee.id] })
  ).data;
  const path = api + '/batches/' + batch.id;
  const results = await Promise.all([
    call(
      path + '/line',
      'POST',
      { revision: batch.revision, ...lineBody(batch.lines[0]) },
      reviewer,
    ),
    call(
      path + '/line',
      'POST',
      { revision: batch.revision, ...lineBody(batch.lines[0]) },
      reviewer,
    ),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  batch = (await call(path)).data;
  batch = (
    await call(path + '/line', 'POST', { revision: batch.revision, ...lineBody(batch.lines[0]) })
  ).data;
  assert(!batch.reviewers.some((u) => u.id === reviewer.id));
  assert.equal(
    (await call(path + '/submit', 'POST', { revision: batch.revision, reviewerId: reviewer.id }))
      .status,
    400,
  );
});
