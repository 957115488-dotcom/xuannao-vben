import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../store.mjs';
import { migrateOa } from '../oa-model.mjs';
import { handleOa } from '../oa.mjs';

test('employee confirmation updates probation only and enforces field and tenant permissions', t => {
  const store = openStore(':memory:'); t.after(() => store.close()); migrateOa(store);
  const state = store.load(); const root = state.users.find(user => user.username === 'vben');
  const employee = state.employees.find(row => row.tenantId === root.tenantId);
  store.put('employees', { ...employee, status: 'probation' });
  const invoke = (actor = root, body = {}) => {
    const path = `/api/oa/employees/${employee.id}/confirm`; let payload;
    handleOa({ path, method: 'POST', body, url: new URL(`http://localhost${path}`), actor, store, state: store.load(), send: data => { payload = data; } });
    return payload;
  };
  const role = { id: 'confirmation-reader', tenantId: root.tenantId, enabled: true, policies: { oa_employee: { scope: 'all', actions: ['read', 'update'], fields: { name: { read: 'full', write: true }, status: { read: 'full', write: false } } } } };
  store.put('roles', role);
  assert.throws(() => invoke({ ...root, roleIds: [role.id] }), error => error.status === 403);
  assert.throws(() => invoke({ ...root, tenantId: 'other-tenant' }), error => error.status === 404);
  assert.throws(() => invoke(root, { status: 'left' }), error => error.status === 400);
  assert.equal(invoke().id, employee.id);
  assert.equal(store.load().employees.find(row => row.id === employee.id).status, 'active');
  assert.throws(() => invoke(), error => error.status === 409);
  store.put('employees', { ...employee, status: 'left' });
  assert.throws(() => invoke(), error => error.status === 409);
});
