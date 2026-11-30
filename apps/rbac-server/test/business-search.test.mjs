import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.mjs';
import { handleBusiness } from '../business.mjs';
import { BUSINESS_FIELDS } from '../business-model.mjs';
import { fullFields } from '../engine.mjs';

function setup(t) {
  const { store } = createApp({ dbPath: ':memory:' });
  t.after(() => store.close());
  const admin = store.load().users.find(user => user.username === 'vben');
  const base = { tenantId: admin.tenantId, ownerId: admin.id, assigneeId: admin.id,
    deptId: admin.deptId, version: 1, status: 'draft', files: [], history: [] };
  const put = (id, type, data) => store.put('hr_records', { ...base, id, type, ...data });
  put('search-product', 'biz_productportfolio', { name: '权限检索产品' });
  put('search-other-product', 'biz_productportfolio', { name: '独立产品' });
  put('search-requirement', 'biz_requirements', { name: '联邦认证兼容性', productId: 'search-product' });
  store.put('resources', { ...base, id: 'search-project', type: 'project', name: '华东交付专项' });
  for (let i = 0; i < 3; i++) put(`search-case-${i}`, 'biz_testcases', {
    name: `登录成功场景 ${i}`, productId: i === 2 ? 'search-other-product' : 'search-product',
    requirementId: 'search-requirement', projectId: 'search-project',
    status: i === 1 ? 'approved' : 'draft', notes: '验证会话续期',
  });
  const call = (q, options = {}, actor = admin, exporting = false) => {
    const path = `/api/business/testcases${exporting ? '/export' : ''}`;
    const url = new URL(path, 'http://test');
    for (const [key, value] of Object.entries({ q, ...options })) url.searchParams.set(key, value);
    let result;
    handleBusiness({ path, method: 'GET', body: {}, url, state: store.load(), actor, store, send: data => { result = data; } });
    return result;
  };
  return { store, admin, call };
}

test('related-name search combines with product/status filters before pagination, totals and export', t => {
  const { call } = setup(t);
  const options = { businessFilters: JSON.stringify({ productId: 'search-product' }), size: '1' };
  const result = call('  联邦认证  ', options);
  assert.equal(result.total, 2);
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.statusCounts, { all: 2, draft: 1, approved: 1 });
  assert.equal(call('联邦认证', { ...options, status: 'approved' }).total, 1);
  assert.equal(call('华东交付', options).total, 2);
  assert.equal(call('会话续期', options).total, 2);
  assert.equal(call('无匹配关联内容', options).total, 0);
  assert.equal(call('联邦认证', options, undefined, true).length, 2);
  assert.equal(call('联邦认证', { ...options, page: '2' }).items.length, 1);
});

test('keyword joins never expose hidden references, protected names, denied records or another tenant', t => {
  const { store, admin, call } = setup(t);
  const full = type => Object.fromEntries(Object.keys(BUSINESS_FIELDS[type]).map(key => [key, { read: 'full', write: false }]));
  const role = { id: 'search-reader', code: 'search-reader', tenantId: admin.tenantId, enabled: true,
    policies: Object.fromEntries(['biz_testcases', 'biz_requirements'].map(type => [type,
      { scope: 'all', actions: ['read', 'export'], fields: full(type) }])) };
  role.policies.project = { scope: 'all', actions: ['read'], fields: fullFields() };
  const actor = { ...store.load().users.find(user => user.username === 'jack'), roleIds: [role.id] };
  store.put('users', actor);
  const saveRole = () => store.put('roles', role);
  saveRole();
  assert.equal(call('联邦认证', {}, actor).total, 3);
  for (const mode of ['hidden', 'mask']) {
    role.policies.biz_testcases.fields.requirementId.read = mode;
    saveRole();
    assert.equal(call('联邦认证', {}, actor).total, 0);
  }
  role.policies.biz_testcases.fields.requirementId.read = 'full';
  for (const mode of ['hidden', 'mask']) {
    role.policies.biz_requirements.fields.name.read = mode;
    saveRole();
    assert.equal(call('联邦认证', {}, actor).total, 0);
  }
  role.policies.biz_requirements.fields.name.read = 'full';
  role.policies.biz_requirements.actions = [];
  saveRole();
  assert.equal(call('联邦认证', {}, actor).total, 0);
  role.policies.project.fields.name.read = 'mask';
  saveRole();
  assert.equal(call('华东交付', {}, actor).total, 0);
  const requirement = store.load().hr_records.find(row => row.id === 'search-requirement');
  store.put('hr_records', { ...requirement, tenantId: 'foreign-tenant' });
  assert.equal(call('联邦认证').total, 0);
  assert.equal(call('登录成功', {}, actor).total, 3);
});
