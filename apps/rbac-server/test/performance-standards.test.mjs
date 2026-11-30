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
    staff = state.users.find((u) => u.username === 'jack'),
    employee = state.employees.find((e) => e.ownerId === staff.id);
  employee.position = '研发工程师';
  store.put('employees', employee);
  const invoke = (kind, method, suffix = '', body, actor = root) => {
    const url = new URL('http://localhost/api/oa/hr/' + kind + suffix);
    let payload;
    handleOa({
      path: url.pathname,
      url,
      method,
      body,
      actor,
      store,
      state: store.load(),
      send: (d) => (payload = d),
    });
    return payload;
  };
  const spec = {
    name: '研发岗位标准',
    position: employee.position,
    goal: '高质量交付',
    indicators: JSON.stringify([
      { name: '交付质量', target: '验收通过', weight: 100, score: null },
    ]),
    ratingRules: JSON.stringify({ A: 95, B: 85, C: 70 }),
    status: 'active',
  };
  const row = (id) => store.load().hr_records.find((r) => r.id === id);
  const plan = {
    employeeId: employee.id,
    reviewerId: root.id,
    period: '2026-Q4',
  };
  return { store, root, staff, employee, invoke, spec, row, plan };
}
test('standards validate definitions, duplicates, revisions, authorization and tenant isolation', (t) => {
  const { invoke, spec, staff, root, row } = setup(t);
  const { id } = invoke('performance-standards', 'POST', '', spec);
  assert.equal(row(id).revision, 1);
  assert.throws(
    () => invoke('performance-standards', 'POST', '', spec),
    (e) => e.status === 409,
  );
  assert.throws(
    () =>
      invoke('performance-standards', 'POST', '', {
        ...spec,
        name: 'bad',
        ratingRules: '{"A":50,"B":80,"C":60}',
      }),
    (e) => e.status === 400,
  );
  assert.throws(
    () =>
      invoke('performance-standards', 'POST', '', {
        ...spec,
        name: 'bad',
        indicators: '[{"name":"x","target":"y","weight":50,"score":null}]',
      }),
    (e) => e.status === 400,
  );
  assert.throws(
    () => invoke('performance-standards', 'POST', '', spec, staff),
    (e) => e.status === 403,
  );
  assert.throws(
    () =>
      invoke('performance-standards', 'PUT', '/' + id, {
        ...spec,
        revision: 0,
      }),
    (e) => e.status === 409,
  );
  assert.throws(
    () =>
      invoke(
        'performance-standards',
        'PUT',
        '/' + id,
        { ...spec, revision: 1 },
        { ...root, tenantId: 'other' },
      ),
    (e) => e.status === 404,
  );
  assert.throws(
    () => invoke('performance-standards', 'PUT', '/bypass/' + id, spec),
    (e) => e.status === 404,
  );
  assert.equal(
    invoke('performance-standards', 'GET', '/options', undefined, staff)
      .canCreate,
    false,
  );
});
test('referenced standards snapshot definitions and rating rules, unaffected by update or deactivation', (t) => {
  const { invoke, spec, plan, row } = setup(t);
  const { id: standardId } = invoke('performance-standards', 'POST', '', spec);
  const { id } = invoke('performance', 'POST', '', { ...plan, standardId });
  assert.equal(row(id).standardVersion, 1);
  assert.equal(row(id).goal, spec.goal);
  invoke('performance-standards', 'PUT', '/' + standardId, {
    ...spec,
    goal: '新版目标',
    ratingRules: '{"A":90,"B":80,"C":60}',
    status: 'inactive',
    revision: 1,
  });
  assert.equal(row(id).goal, spec.goal);
  assert.equal(row(id).standardVersion, 1);
  assert.throws(
    () =>
      invoke('performance', 'POST', '', {
        ...plan,
        period: '2026-Q3',
        standardId,
      }),
    (e) => e.status === 400,
  );
  assert.throws(
    () =>
      invoke('performance', 'PUT', '/' + id, {
        revision: row(id).revision,
        goal: '随意更改',
      }),
    (e) => e.status === 400,
  );
  invoke('performance', 'PUT', '/' + id, {
    revision: row(id).revision,
    operation: 'start',
  });
  invoke('performance', 'PUT', '/' + id, {
    revision: row(id).revision,
    indicators: JSON.stringify([
      { ...JSON.parse(spec.indicators)[0], score: 92 },
    ]),
    reviewComment: '良好',
  });
  assert.equal(row(id).score, 92);
  assert.equal(row(id).rating, 'B');
  invoke('performance', 'PUT', '/' + id, {
    revision: row(id).revision,
    operation: 'submit',
  });
  assert.equal(row(id).rating, 'B');
});
test('only active, readable standards matching the employee position can be adopted', (t) => {
  const { store, invoke, spec, plan, employee } = setup(t);
  const { id } = invoke('performance-standards', 'POST', '', {
    ...spec,
    status: 'draft',
  });
  assert.equal(
    invoke('performance', 'GET', '/options').standards.some((r) => r.id === id),
    false,
  );
  assert.throws(
    () => invoke('performance', 'POST', '', { ...plan, standardId: id }),
    (e) => e.status === 400,
  );
  invoke('performance-standards', 'PUT', '/' + id, { ...spec, revision: 1 });
  assert.equal(
    invoke('performance', 'GET', '/options').standards.find((r) => r.id === id)
      .version,
    2,
  );
  store.put('employees', { ...employee, position: '其他岗位' });
  assert.throws(
    () => invoke('performance', 'POST', '', { ...plan, standardId: id }),
    (e) => e.status === 400,
  );
});
