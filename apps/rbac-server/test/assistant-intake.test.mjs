/* oxlint-disable vitest/no-import-node-test -- Backend tests use the Node runner. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server.mjs';
import { intakeCustomer, canIntakeOwnCustomer } from '../crm.mjs';
import { fullFields } from '../engine.mjs';
import { customerRecovery } from '../customer-recovery.mjs';
import {
  isPlaceholder,
  customerMissingQuestion,
} from '../assistant-quality.mjs';
import {
  publicProfile,
  safePublicUrl,
  separateCustomerDraft,
} from '../assistant-public.mjs';

test('my-customer intent runs standard pool intake and claim atomically with existing permissions', () => {
  const { store } = createApp({ dbPath: ':memory:' });
  try {
    const state = store.load(),
      actor = state.users.find((u) => u.username === 'jack'),
      role = state.roles.find((r) => r.id === 'staff');
    role.policies.customer = {
      scope: 'self',
      actions: ['read', 'create', 'update'],
      fields: fullFields(),
    };
    store.put('roles', role);
    assert.equal(canIntakeOwnCustomer(store.load(), actor), true);
    const idempotency = randomUUID(),
      body = { name: '标准流程验收客户', notes: '用户真实提供的拜访备注' };
    const saved = intakeCustomer(store, actor, body, idempotency, 'mine');
    const row = store.load().resources.find((r) => r.id === saved.id);
    assert.equal(row.ownerId, actor.id);
    assert.equal(row.customerPool, '专属');
    assert.equal(row.customerRevision, 1);
    assert.deepEqual(
      row.customerAssignments.map((r) => r.action),
      ['录入公海', '领取客户'],
    );
    assert.equal(row.customerAssignments[1].fromName, '公海');
    assert.ok(customerRecovery(store.load(), row));
    const audit = new Set(
      store.db
        .prepare('SELECT action FROM audit WHERE target=? ORDER BY id')
        .all(row.id)
        .map((r) => r.action),
    );
    assert.ok(audit.has('录入公海客户'));
    assert.ok(audit.has('领取客户'));
    assert.equal(
      intakeCustomer(store, actor, body, idempotency, 'mine').replayed,
      true,
    );
    assert.throws(
      () => intakeCustomer(store, actor, body, idempotency, 'pool'),
      { status: 409 },
    );
    assert.equal(
      store.load().resources.filter((r) => r.name === body.name).length,
      1,
    );
    const put = store.put;
    const auditCount = store.db
      .prepare('SELECT COUNT(*) AS count FROM audit')
      .get().count;
    store.put = (table, record) => {
      if (
        table === 'resources' &&
        record.name === '领取失败回滚' &&
        record.customerPool === '专属'
      )
        throw new Error('Simulated claim persistence failure');
      return put(table, record);
    };
    try {
      assert.throws(
        () =>
          intakeCustomer(
            store,
            actor,
            { name: '领取失败回滚' },
            randomUUID(),
            'mine',
          ),
        /Simulated/,
      );
    } finally {
      store.put = put;
    }
    assert.ok(!store.load().resources.some((r) => r.name === '领取失败回滚'));
    assert.equal(
      store.db.prepare('SELECT COUNT(*) AS count FROM audit').get().count,
      auditCount,
    );
    role.policies.customer.actions = ['read', 'create'];
    store.put('roles', role);
    assert.throws(
      () =>
        intakeCustomer(
          store,
          actor,
          { name: '无领取权限不得遗留公海' },
          randomUUID(),
          'mine',
        ),
      { status: 403 },
    );
    assert.ok(
      !store.load().resources.some((r) => r.name === '无领取权限不得遗留公海'),
    );
    const pool = intakeCustomer(
      store,
      actor,
      { name: '明确选择公海' },
      randomUUID(),
      'pool',
    );
    assert.equal(
      store.load().resources.find((r) => r.id === pool.id).customerPool,
      '公海',
    );
    assert.throws(
      () =>
        intakeCustomer(
          store,
          actor,
          { name: '不能指定别人', ownerId: 'u-vben' },
          randomUUID(),
          'mine',
        ),
      { status: 400 },
    );
  } finally {
    store.close();
  }
});

test('public enrichment requires retrieved sources and never merges ambiguous company identities', () => {
  const data = {
    output: [
      {
        type: 'web_search_call',
        action: { sources: [{ url: 'https://company.example/about' }] },
      },
    ],
  };
  const profile = {
    matched: true,
    question: '联系人请告诉我。',
    fields: [
      {
        field: 'industry',
        value: '软件',
        sourceUrl: 'https://company.example/about',
        sourceTitle: '企业官网',
      },
      {
        field: 'phone',
        value: '123456',
        sourceUrl: 'https://invented.example/',
        sourceTitle: '未检索来源',
      },
    ],
  };
  assert.equal(publicProfile(data, JSON.stringify(profile)).fields.length, 1);
  assert.equal(
    publicProfile(data, JSON.stringify({ ...profile, matched: false })).fields
      .length,
    0,
  );
  for (const url of [
    'javascript:alert(1)',
    'http://company.example',
    'https://localhost/',
    'https://127.0.0.1/',
    'https://user:pass@company.example',
  ])
    assert.equal(safePublicUrl(url), undefined);
});

test('unknown values become questions rather than customer facts, with writable fields only', () => {
  for (const value of ['待补充', '未知', '暂无', 'TBD', 'N/A'])
    assert.equal(isPlaceholder(value), true);
  assert.equal(isPlaceholder('采购数量待确认，已联系王经理'), false);
  const question = customerMissingQuestion(
    { name: '已知客户', industry: '待补充' },
    ['name', 'industry', 'address'],
  );
  assert.match(question, /行业、公司地址/);
  assert.ok(!question.includes('企业邮箱'));
});

test('new customer drafts do not inherit another customer contact, while completing the same draft preserves it', () => {
  const previous = {
    name: '',
    contactPhone: '13800138000',
    notes: '旧客户需求',
  };
  const supplied = { ...previous, name: '新企业', notes: '新的需求' };
  assert.equal(
    separateCustomerDraft(previous, supplied, '核实新企业，补全新客户草稿')
      .contactPhone,
    '',
  );
  assert.equal(
    separateCustomerDraft(previous, supplied, '这家公司名称是新企业')
      .contactPhone,
    '13800138000',
  );
  assert.equal(
    separateCustomerDraft(
      { ...previous, name: '旧企业' },
      supplied,
      '改为新企业',
    ).contactPhone,
    '',
  );
  assert.equal(
    separateCustomerDraft(
      previous,
      supplied,
      '录入新客户新企业，电话13800138000',
    ).contactPhone,
    '13800138000',
  );
});
