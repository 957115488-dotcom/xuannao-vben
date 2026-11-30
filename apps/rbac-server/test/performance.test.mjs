import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../store.mjs';
import { migrateOa } from '../oa-model.mjs';
import { handleOa } from '../oa.mjs';
function setup(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  migrateOa(store);
  const state = store.load(),
    root = state.users.find((u) => u.username === 'vben'),
    staff = state.users.find((u) => u.username === 'jack');
  const employee = state.employees.find((e) => e.ownerId === staff.id);
  const invoke = (method, suffix = '', body, actor = root) => {
    let payload;
    const path = '/api/oa/hr/performance' + suffix,
      url = new URL('http://localhost' + path);
    handleOa({
      path: url.pathname,
      url,
      method,
      body,
      actor,
      state: store.load(),
      store,
      send: (d) => (payload = d),
    });
    return payload;
  };
  const items = [
    { name: '交付', target: '按期完成任务', weight: 60, score: null },
    { name: '质量', target: '验收通过', weight: 40, score: null },
  ];
  const plan = {
    employeeId: employee.id,
    reviewerId: root.id,
    period: '2026-q4',
    goal: '完成交付',
    indicators: JSON.stringify(items),
  };
  const row = (id) => store.load().hr_records.find((r) => r.id === id);
  const update = (id, body, actor = root) =>
    invoke(
      'PUT',
      '/' + id,
      { revision: row(id).revision || 0, ...body },
      actor,
    );
  return { store, root, staff, employee, invoke, items, plan, row, update };
}
test('performance links target ownership, canonical periods, unique cycle and protects tenant and field permissions', (t) => {
  const { store, root, staff, employee, invoke, plan, row } = setup(t);
  const { id } = invoke('POST', '', plan);
  const saved = row(id);
  const options=invoke('GET','/options');
  const rootOption=options.reviewers.find(r=>r.id===root.id);
  assert(rootOption.employeeIds.includes(employee.id));
  const rootEmployee=store.load().employees.find(e=>e.ownerId===root.id);
  assert(!rootOption.employeeIds.includes(rootEmployee.id));
  assert.equal(saved.ownerId, staff.id);
  assert.equal(saved.deptId, employee.deptId);
  assert.equal(saved.name, employee.name);
  assert.equal(saved.period, '2026-Q4');
  assert.throws(
    () => invoke('POST', '', plan),
    (e) => e.status === 409,
  );
  for (const period of ['2026-Q5', '2026-13', '随意周期'])
    assert.throws(
      () => invoke('POST', '', { ...plan, period }),
      (e) => e.status === 400,
    );
  assert.throws(
    () => invoke('POST', '', { ...plan, period: '2026-11', score: 99 }),
    (e) => e.status === 400,
  );
  assert.throws(
    () =>
      invoke(
        'POST',
        '',
        { ...plan, period: '2026-11' },
        { ...root, tenantId: 'other' },
      ),
    (e) => e.status === 400,
  );
  assert.equal(
    invoke('GET', '?status=pending', undefined, staff).items.some(
      (r) => r.id === id,
    ),
    true,
  );
  const fields = Object.fromEntries(
    ['employeeId', 'period', 'goal', 'reviewerId'].map((key) => [
      key,
      { read: 'full', write: true },
    ]),
  );
  store.put('roles', {
    id: 'restricted',
    tenantId: root.tenantId,
    enabled: true,
    policies: {
      oa_performance: {
        scope: 'all',
        actions: ['create', 'read', 'update'],
        fields,
      },
    },
  });
  assert.throws(
    () =>
      invoke(
        'POST',
        '',
        { ...plan, period: '2026-11' },
        { ...root, roleIds: ['restricted'] },
      ),
    (e) => e.status === 403,
  );
});
test('weighted scoring, reviewer assignment, result confirmation, return and immutable completion', (t) => {
  const { root, staff, invoke, plan, items, row, update } = setup(t);
  const { id } = invoke('POST', '', plan);
  assert.throws(
    () => update(id, { operation: 'submit' }),
    (e) => e.status === 403,
  );
  assert.throws(
    () => update(id, { operation: 'confirm' }, staff),
    (e) => e.status === 403,
  );
  update(id, { operation: 'start' });
  assert.equal(
    invoke('GET', '?mine=true').items.some((r) => r.id === id),
    true,
  );
  assert.throws(
    () => update(id, { operation: 'submit' }),
    (e) => e.status === 400,
  );
  assert.throws(
    () => update(id, { period: '2026-Q3' }),
    (e) => e.status === 400,
  );
  assert.throws(
    () =>
      update(id, {
        indicators: JSON.stringify(
          items.map((m) => ({ ...m, weight: 50, score: 90 })),
        ),
      }),
    (e) => e.status === 400,
  );
  for (const score of [-1, 101, '90'])
    assert.throws(
      () =>
        update(id, {
          indicators: JSON.stringify(items.map((m) => ({ ...m, score }))),
        }),
      (e) => e.status === 400,
    );
  update(id, {
    indicators: JSON.stringify(
      items.map((m, i) => ({ ...m, score: i ? 80 : 100 })),
    ),
    reviewComment: '表现良好',
  });
  assert.equal(row(id).score, 92);
  assert.equal(row(id).rating, 'A');
  assert.throws(
    () => update(id, { reviewComment: '自评' }, staff),
    (e) => e.status === 403,
  );
  update(id, { operation: 'submit' });
  assert.equal(row(id).status, 'reviewing');
  assert.equal(
    invoke('GET', '?mine=true', undefined, staff).items.some(
      (r) => r.id === id,
    ),
    true,
  );
  assert.throws(
    () => update(id, { operation: 'confirm' }, root),
    (e) => e.status === 403,
  );
  assert.throws(
    () => update(id, { operation: 'return', confirmationNote: '' }, staff),
    (e) => e.status === 400,
  );
  update(id, { operation: 'return', confirmationNote: '请复核质量项' }, staff);
  assert.equal(row(id).status, 'processing');
  update(id, { operation: 'submit' });
  update(id, { operation: 'confirm' }, staff);
  assert.equal(row(id).status, 'completed');
  assert.ok(row(id).confirmedAt);
  assert.throws(
    () => update(id, { reviewComment: '修改' }),
    (e) => e.status === 409,
  );
});
test('invalid plans and stale writes are rejected, legacy data requires explicit repair', (t) => {
  const { store, root, staff, invoke, plan, items, row, update } = setup(t);
  assert.throws(
    () => invoke('POST', '', { ...plan, reviewerId: staff.id }),
    (e) => e.status === 400,
  );
  assert.throws(
    () =>
      invoke('POST', '', {
        ...plan,
        indicators: JSON.stringify([{ ...items[0], weight: 50 }]),
      }),
    (e) => e.status === 400,
  );
  assert.throws(
    () =>
      invoke('POST', '', {
        ...plan,
        indicators: JSON.stringify(items.map((m) => ({ ...m, score: 0 }))),
      }),
    (e) => e.status === 400,
  );
  const { id } = invoke('POST', '', plan);
  assert.throws(
    () => invoke('PUT', '/' + id, { revision: 0, goal: 'stale' }),
    (e) => e.status === 409,
  );
  const legacy = store
    .load()
    .hr_records.find((r) => r.type === 'oa_performance' && !r.employeeId);
  assert.ok(legacy);
  assert.equal(
    invoke('GET', '', undefined, staff).items.some((r) => r.id === legacy.id),
    false,
  );
  assert.throws(
    () => update(legacy.id, { operation: 'start' }),
    (e) => e.status === 400,
  );
  update(legacy.id, { ...plan, period: '2026-11' });
  assert.equal(row(legacy.id).status, 'pending');
  assert.ok(row(legacy.id).legacySnapshot);
  assert.equal(JSON.parse(row(legacy.id).legacySnapshot).score, legacy.score);
});

test('hidden scores cannot leak through nested indicators or exports', (t) => {
  const { store, root, invoke, plan } = setup(t);
  const { id } = invoke('POST', '', plan);
  const fields = Object.fromEntries(
    [
      'employeeId',
      'name',
      'period',
      'goal',
      'indicators',
      'reviewer',
      'status',
    ].map((key) => [key, { read: 'full', write: false }]),
  );
  store.put('roles', {
    id: 'no-scores',
    tenantId: root.tenantId,
    enabled: true,
    policies: {
      oa_performance: { scope: 'all', actions: ['read', 'export'], fields },
    },
  });
  const actor = { ...root, roleIds: ['no-scores'] };
  const visible = invoke('GET', '', undefined, actor).items.find(
    (r) => r.id === id,
  );
  assert.equal(visible.indicators, undefined);
  assert.equal(visible.score, undefined);
  assert.equal(visible._actions.confirm, false);
  assert.equal(
    invoke('GET', '/export', undefined, actor).find((r) => r.id === id)
      .indicators,
    undefined,
  );
});

test('extra path segments cannot bypass lifecycle or readonly derived fields', (t) => {
  const { invoke, plan, row } = setup(t);
  const { id } = invoke('POST', '', plan);
  assert.throws(
    () => invoke('PUT', '/bypass/' + id, { score: 999, status: 'completed' }),
    (e) => e.status === 404,
  );
  assert.throws(
    () => invoke('POST', '/bypass/create', plan),
    (e) => e.status === 404,
  );
  assert.equal(row(id).status, 'pending');
  assert.equal(row(id).score, '');
});

test('pending assessments can be voided with status permission and replacement cycle remains available', (t) => {
 const {store,root,staff,invoke,plan,row,update}=setup(t);
 const {id}=invoke('POST','',plan);
 assert.throws(()=>update(id,{operation:'cancel'},staff), e=>e.status===403);
 assert.throws(()=>invoke('PUT','/'+id,{operation:'cancel',revision:99}), e=>e.status===409);
 update(id,{operation:'cancel'});
 assert.equal(row(id).status,'cancelled');
 for(const operation of ['save','start','cancel'])assert.throws(()=>update(id,{operation}),e=>e.status===409);
 const next=invoke('POST','',plan);
 update(next.id,{operation:'start'});
 assert.throws(()=>update(next.id,{operation:'cancel'}),e=>e.status===403);
});

test('voided legacy assessments are displayed as terminal instead of asking for repair',t=>{
 const {store,root,invoke,update}=setup(t);const id='legacy-void-assessment';
 store.put('hr_records',{id,type:'oa_performance',tenantId:root.tenantId,ownerId:root.id,deptId:root.deptId,name:'旧记录',period:'2026-Q1',goal:'旧目标',status:'pending'});
 update(id,{operation:'cancel'});
 const saved=invoke('GET','?q=旧记录').items.find(r=>r.id===id);
 assert.equal(saved.status,'cancelled');assert.equal(saved._legacy,false);assert.equal(saved._actions.repair,false);assert.equal(saved._actions.edit,false);
});
