/* oxlint-disable vitest/no-import-node-test, unicorn/no-await-expression-member -- Node backend tests use inline HTTP assertions. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';
import {
  DATASETS,
  readPlatformData,
  validateDataQueries,
} from '../assistant-data.mjs';
import { BUSINESS_MODULES } from '../business-model.mjs';
import { OA_FIELDS } from '../oa-model.mjs';
import { FINANCE_FIELDS } from '../finance-model.mjs';
const query = (dataset, extra = {}) => ({
  dataset,
  keyword: '',
  page: 1,
  filters: [],
  ...extra,
});
const fields = (keys) =>
  Object.fromEntries(keys.map((key) => [key, { read: 'full', write: false }]));

test('all data readers are read-only, tenant scoped and share page permissions', () => {
  const { store } = createApp({ dbPath: ':memory:' });
  try {
    const state = store.load();
    const root = state.users.find((u) => u.username === 'vben');
    const staff = state.users.find((u) => u.username === 'jack');
    const role = state.roles.find((r) => r.id === 'staff');
    role.policies.customer = {
      scope: 'self',
      actions: ['read'],
      fields: {
        ...fields(['name', 'ownerId']),
        notes: { read: 'hidden', write: false },
      },
    };
    const module = BUSINESS_MODULES.find((m) => m.key === 'leads');
    role.policies[module.type] = {
      scope: 'self',
      actions: ['read'],
      fields: fields(['name', 'ownerId', 'status']),
    };
    role.policies.oa_employee = {
      scope: 'self',
      actions: ['read'],
      fields: fields(['name', 'ownerId', 'position']),
    };
    role.policies.oa_payroll = {
      scope: 'self',
      actions: ['read'],
      fields: fields(Object.keys(OA_FIELDS.oa_payroll)),
    };
    role.policies.fin_bill = {
      scope: 'self',
      actions: ['read'],
      fields: fields(Object.keys(FINANCE_FIELDS.fin_bill)),
    };
    store.put('roles', role);
    for (let i = 0; i < 24; i++)
      store.put('resources', {
        id: `data-own-${i}`,
        type: 'customer',
        tenantId: staff.tenantId,
        ownerId: staff.id,
        deptId: staff.deptId,
        name: `查询验收-${i}`,
        notes: 'HIDDEN_CANARY',
        status: 'active',
      });
    store.put('resources', {
      id: 'data-other',
      type: 'customer',
      tenantId: staff.tenantId,
      ownerId: root.id,
      name: 'OTHER_CANARY',
      status: 'active',
    });
    store.put('resources', {
      id: 'data-foreign',
      type: 'customer',
      tenantId: 'foreign',
      ownerId: staff.id,
      name: 'FOREIGN_CANARY',
      status: 'active',
    });
    store.put('hr_records', {
      id: 'data-lead',
      type: module.type,
      tenantId: staff.tenantId,
      ownerId: staff.id,
      deptId: staff.deptId,
      name: '真实销售线索',
      status: 'draft',
      notes: 'HIDDEN_LEAD',
    });
    const line = {
      id: 'own-slip',
      tenantId: staff.tenantId,
      ownerId: staff.id,
      deptId: staff.deptId,
      name: staff.realName,
      netPay: 8888,
      payment: { amount: 8888, paidAt: '2026-11-28' },
    };
    store.put('hr_records', {
      id: 'published-batch',
      type: 'payroll_batch',
      tenantId: staff.tenantId,
      status: 'published',
      period: '2026-11',
      lines: [
        line,
        {
          ...line,
          id: 'other-slip',
          ownerId: root.id,
          name: 'OTHER_PAYROLL',
          netPay: 9999,
        },
      ],
    });
    store.put('hr_records', {
      id: 'draft-batch',
      type: 'payroll_batch',
      tenantId: staff.tenantId,
      status: 'draft',
      period: '2026-12',
      lines: [{ ...line, id: 'unpublished-slip', name: 'UNPUBLISHED_PAYROLL' }],
    });
    const run = (q, actor = staff) =>
      readPlatformData(store, actor, [q]).results[0];
    for (const [id, tenantId, ownerId, amount] of [
      ['own-expense', staff.tenantId, staff.id, 123],
      ['other-expense', staff.tenantId, root.id, 999],
      ['foreign-expense', 'foreign', staff.id, 999],
    ]) {
      store.put('hr_records', {
        id,
        type: 'fin_bill',
        kind: 'expense',
        tenantId,
        ownerId,
        deptId: staff.deptId,
        status: 'draft',
        name: id,
        amount,
      });
    }
    const expenses = run(query('finance.expenses'));
    assert.equal(expenses.total, 1);
    assert.equal(expenses.summary.amount, 123);
    assert.ok(!JSON.stringify(expenses).includes('other-expense'));
    role.policies.fin_bill.fields.amount.read = 'hidden';
    store.put('roles', role);
    assert.equal(
      run(query('finance.expenses')).total,
      0,
      'partial finance policy cannot expose totals',
    );
    const first = run(query('resource.customer', { keyword: '查询验收' }));
    assert.equal(first.total, 24);
    assert.equal(first.items.length, 20);
    assert.equal(first.hasMore, true);
    assert.equal(
      run(query('resource.customer', { keyword: '查询验收', page: 2 })).items
        .length,
      4,
    );
    for (const secret of ['HIDDEN_CANARY', 'OTHER_CANARY', 'FOREIGN_CANARY'])
      assert.ok(
        !JSON.stringify(run(query('resource.customer'))).includes(secret),
      );
    assert.equal(
      run(query('resource.customer', { keyword: 'HIDDEN_CANARY' })).total,
      0,
    );
    assert.equal(
      run(
        query('resource.customer', {
          filters: [
            { field: 'notes', operator: 'eq', value: 'HIDDEN_CANARY', to: '' },
          ],
        }),
      ).total,
      0,
    );
    const leads = run(query('business.leads', { keyword: '真实销售线索' }));
    assert.equal(leads.total, 1);
    assert.ok(!JSON.stringify(leads).includes('HIDDEN_LEAD'));
    const payslips = run(query('payroll.slips'));
    assert.equal(payslips.total, 1);
    assert.equal(payslips.items[0].netPay, 88.88);
    assert.ok(!JSON.stringify(payslips).includes('OTHER_PAYROLL'));
    assert.ok(!JSON.stringify(payslips).includes('UNPUBLISHED_PAYROLL'));
    assert.ok(run(query('system.users')).error);
    assert.ok(
      !JSON.stringify(run(query('system.users'), root)).includes(
        'passwordHash',
      ),
    );
    assert.throws(() =>
      validateDataQueries({ queries: [query('https://evil.test')] }),
    );
    assert.throws(() =>
      validateDataQueries({
        queries: [
          query('oa.employees', {
            filters: [{ field: '_access', operator: 'eq', value: '', to: '' }],
          }),
        ],
      }),
    );
    const before = JSON.stringify(store.load());
    for (const dataset of DATASETS) {
      const result = run(query(dataset.key), root);
      assert.equal(result.error, undefined, `${dataset.key}: ${result.error}`);
      assert.ok(Array.isArray(result.items), dataset.key);
    }
    assert.equal(
      JSON.stringify(store.load()),
      before,
      'queries never change business state',
    );
  } finally {
    store.close();
  }
});

for (const responses of [false, true])
  test(`model reads real projected data and rejects in-flight revocation (${responses ? 'Responses' : 'Chat Completions'})`, async (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'assistant-read-'));
    const configFile = join(directory, 'ai.local');
    writeFileSync(
      configFile,
      JSON.stringify({
        enabled: true,
        baseUrl: responses
          ? 'https://api.openai.com/v1'
          : 'https://example.test/v1',
        model: 'test',
        apiKey: 'MODEL_SECRET',
      }),
    );
    const requests = [];
    let mutate = false;
    const { server, store } = createApp({
      dbPath: ':memory:',
      assistantOptions: {
        configFile,
        fetchImpl: async (_url, options) => {
          const body = JSON.parse(options.body);
          requests.push(body);
          if (body.tool_choice === 'none') {
            const data = JSON.parse(
              (body.input || body.messages).at(-1).content,
            ).platformQueryResults[0];
            assert.equal(data.total, 1);
            assert.equal(data.items[0].name, '有权限的真实客户');
            assert.ok(!JSON.stringify(data).includes('PRIVATE_SECRET'));
            if (mutate) {
              const row = store
                .load()
                .resources.find((r) => r.id === 'read-customer');
              store.put('resources', { ...row, ownerId: 'another-user' });
            }
            return Response.json(
              responses
                ? {
                    status: 'completed',
                    output: [
                      {
                        type: 'message',
                        role: 'assistant',
                        content: [
                          {
                            type: 'output_text',
                            text: '你有 1 条可查看的客户：有权限的真实客户。',
                          },
                        ],
                      },
                    ],
                  }
                : {
                    choices: [
                      {
                        message: {
                          content: '你有 1 条可查看的客户：有权限的真实客户。',
                        },
                      },
                    ],
                  },
            );
          }
          const args = JSON.stringify({
            queries: [
              query('resource.customer', { keyword: '有权限的真实客户' }),
            ],
          });
          return Response.json(
            responses
              ? {
                  status: 'completed',
                  output: [
                    {
                      type: 'function_call',
                      name: 'read_platform_data',
                      arguments: args,
                    },
                  ],
                }
              : {
                  choices: [
                    {
                      message: {
                        tool_calls: [
                          {
                            function: {
                              name: 'read_platform_data',
                              arguments: args,
                            },
                          },
                        ],
                      },
                    },
                  ],
                },
          );
        },
      },
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      store.close();
      rmSync(directory, { recursive: true, force: true });
    });
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const auth = await (
      await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'jack', password: 'Vben#2026!' }),
      })
    ).json();
    const state = store.load();
    const actor = state.users.find((u) => u.username === 'jack');
    const role = state.roles.find((r) => r.id === 'staff');
    role.policies.customer = {
      scope: 'self',
      actions: ['read'],
      fields: fields(['name']),
    };
    store.put('roles', role);
    store.put('resources', {
      id: 'read-customer',
      type: 'customer',
      tenantId: actor.tenantId,
      ownerId: actor.id,
      deptId: actor.deptId,
      status: 'active',
      name: '有权限的真实客户',
      notes: 'PRIVATE_SECRET',
    });
    const send = async () =>
      fetch(`${base}/assistant/message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.data.accessToken}`,
        },
        body: JSON.stringify({ message: '查我的客户' }),
      });
    let response = await send();
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.action, 'data');
    assert.equal(requests.length, 2);
    mutate = true;
    response = await send();
    assert.equal(response.status, 409);
    assert.equal(
      store.load().resources.filter((r) => r.id === 'read-customer').length,
      1,
    );
  });
