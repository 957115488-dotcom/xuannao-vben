import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rbacMenus } from '../menus.mjs';
/* oxlint-disable vitest/no-import-node-test, unicorn/no-await-expression-member -- Backend integration tests use node:test. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.mjs';
import { createOperationService } from '../assistant-operations.mjs';
import { OPERATION_CATALOG } from '../assistant-operation-catalog.mjs';
import { fullFields } from '../engine.mjs';

test('platform operations reuse native validation, permissions, batching and receipts', async (t) => {
  const { server, store } = createApp({
    dbPath: ':memory:',
    testFixtures: true,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (username) =>
    (
      await (
        await fetch(`${base}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password: 'Vben#2026!' }),
        })
      ).json()
    ).data.accessToken;
  const tokens = { vben: await login('vben'), jack: await login('jack') };
  let username = 'vben';
  const service = createOperationService();
  const env = {
    store,
    authorize: () => store.load().users.find((u) => u.username === username),
    callNative: async (path, method = 'GET', body, precondition) => {
      const res = await fetch(base + path, {
        method,
        headers: {
          Authorization: `Bearer ${tokens[username]}`,
          'Content-Type': 'application/json',
          ...(precondition
            ? { 'X-AI-Precondition': JSON.stringify(precondition) }
            : {}),
        },
        ...(method === 'GET' ? {} : { body: JSON.stringify(body || {}) }),
      });
      const data = await res.json();
      if (!res.ok)
        throw Object.assign(new Error(data.message), { status: res.status });
      return data.data;
    },
  };
  const prepare = async (ops) => {
    const inspected = new Map();
    for (const op of ops) {
      const i = await service.inspect(env, op.dataset, op.recordId || '');
      inspected.set(`${op.dataset}:${op.recordId || ''}`, i.version);
    }
    return service.prepare(
      env,
      {
        summary: '验收',
        expectedCount: ops.length,
        execution: 'execute',
        operations: ops.map((op) => ({
          ...op,
          recordId: op.recordId || '',
          valuesJson: JSON.stringify(op.values || {}),
          label: op.label || op.values?.name || op.dataset,
        })),
      },
      inspected,
    );
  };
  const run = async (ops) => {
    const plan = await prepare(ops);
    return service.execute(env, { planId: plan.planId, confirm: true });
  };
  const succeeded = (r) => {
    assert.ok(
      r.receipts.every((x) => x.status === 'success'),
      JSON.stringify(r),
    );
    return r.receipts;
  };
  await t.test(
    'all catalog schemas are readable for administrator',
    async () => {
      assert.equal(OPERATION_CATALOG.length, 113);
      const allRoutes = (routes) =>
        routes.flatMap((r) => [r.path, ...allRoutes(r.children || [])]);
      const pages = new Set(allRoutes(rbacMenus(true)));
      for (const d of OPERATION_CATALOG)
        assert.ok(pages.has(d.page), `${d.key}结果页面必须存在`);
      for (const d of OPERATION_CATALOG) {
        try {
          const i = await service.inspect(env, d.key);
          assert.equal(i.dataset, d.key);
        } catch (error) {
          assert.fail(`${d.key}: ${error.message}`);
        }
      }
    },
  );
  await t.test(
    'salary amounts stay in yuan across read and partial update',
    async () => {
      const [created] = succeeded(
        await run([
          {
            dataset: 'payroll.profiles',
            operation: 'create',
            values: {
              employeeId: 'oa-employee-u-jack',
              effectiveMonth: '2030-01',
              baseSalary: 8000,
              allowance: 500,
              performanceBase: 1000,
              socialInsurance: 500,
              housingFund: 300,
              tax: 100,
              note: '年度调整',
            },
          },
        ]),
      );
      assert.equal(
        store.load().hr_records.find((r) => r.id === created.id).baseSalary,
        800_000,
      );
      const info = await service.inspect(env, 'payroll.profiles', created.id);
      assert.equal(info.record.baseSalary, 8000);
      succeeded(
        await run([
          {
            dataset: 'payroll.profiles',
            operation: 'update',
            recordId: created.id,
            values: { allowance: 600, note: '津贴调整' },
          },
        ]),
      );
      const saved = store.load().hr_records.find((r) => r.id === created.id);
      assert.equal(saved.baseSalary, 800_000);
      assert.equal(saved.allowance, 60_000);
    },
  );
  await t.test(
    'large role edits preserve unrelated policies and file permissions',
    async () => {
      const before = structuredClone(
        store.load().roles.find((r) => r.id === 'staff'),
      );
      const inspected = await service.inspect(env, 'system.roles', 'staff');
      assert.ok(JSON.stringify(inspected).length < 24_000);
      succeeded(
        await run([
          {
            dataset: 'system.roles',
            operation: 'update',
            recordId: 'staff',
            values: { name: '临时名称' },
          },
        ]),
      );
      assert.deepEqual(
        store.load().roles.find((r) => r.id === 'staff').policies.biz_leads,
        before.policies.biz_leads,
      );
      const info = await service.inspect(
        env,
        'system.roles',
        'staff',
        'customer',
      );
      const plan = await service.prepare(
        env,
        {
          summary: '收紧备注权限',
          expectedCount: 1,
          execution: 'preview',
          operations: [
            {
              dataset: 'system.roles',
              operation: 'update',
              recordId: 'staff',
              label: '客户备注权限',
              valuesJson: JSON.stringify({
                policies: {
                  customer: {
                    fields: { notes: { read: 'hidden', write: false } },
                  },
                },
              }),
            },
          ],
        },
        new Map([
          ['system.roles:staff', info.version],
          ['system.roles:staff:customer', info.version],
        ]),
      );
      succeeded(
        await service.execute(env, { planId: plan.planId, confirm: true }),
      );
      const after = store.load().roles.find((r) => r.id === 'staff');
      assert.equal(after.policies.customer.fields.notes.read, 'hidden');
      assert.deepEqual(after.policies.biz_leads, before.policies.biz_leads);
      assert.deepEqual(
        after.policies.customer.fields.name,
        before.policies.customer.fields.name,
      );
      store.put('roles', before);
    },
  );
  await t.test('journal lines are writable and remain balanced', async () => {
    const [created] = succeeded(
      await run([
        {
          dataset: 'finance.journals',
          operation: 'create',
          values: {
            name: 'AI凭证',
            date: '2030-01-01',
            opening: '普通',
            notes: '手工凭证验收',
            lines: [
              { subject: '1122', debit: 500, credit: 0 },
              { subject: '6001', debit: 0, credit: 500 },
            ],
          },
        },
      ]),
    );
    succeeded(
      await run([
        {
          dataset: 'finance.journals',
          operation: 'update',
          recordId: created.id,
          values: { notes: '保留分录' },
        },
      ]),
    );
    assert.equal(
      store.load().hr_records.find((r) => r.id === created.id).lines[0].debit,
      500,
    );
  });
  await t.test(
    'leave creation, approval and real-time attendance use native workflows',
    async (sub) => {
      sub.after(() => {
        username = 'vben';
      });
      username = 'jack';
      await assert.rejects(
        () =>
          prepare([
            {
              dataset: 'oa.leaves',
              operation: 'create',
              values: {
                leaveType: '病假',
                startAt: '2030-01-07T09:00:00+08:00',
                endAt: '2030-01-07T18:00:00+08:00',
                reason: '复查',
              },
            },
          ]),
        /选项/,
      );
      const [leave] = succeeded(
        await run([
          {
            dataset: 'oa.leaves',
            operation: 'create',
            values: {
              leaveType: 'sick',
              startAt: '2030-01-07T09:00:00+08:00',
              endAt: '2030-01-07T18:00:00+08:00',
              reason: '复查',
            },
          },
        ]),
      );
      succeeded(
        await run([
          {
            dataset: 'oa.attendance',
            operation: 'create',
            values: { action: 'in' },
          },
        ]),
      );
      username = 'vben';
      succeeded(
        await run([
          {
            dataset: 'oa.approvals',
            operation: 'transition',
            recordId: leave.id,
            values: {
              action: 'review',
              decision: 'approved',
              reviewNote: '同意',
            },
          },
        ]),
      );
      assert.equal(
        store.load().leaves.find((r) => r.id === leave.id).status,
        'approved',
      );
    },
  );
  let customerId;
  await t.test(
    'batch customers, full contacts, clear field, delete contact and idempotent replay',
    async () => {
      const plan = await prepare(
        ['甲', '乙'].map((n) => ({
          dataset: 'resource.customer',
          operation: 'create',
          values: {
            name: `AI批量${n}`,
            destination: 'mine',
            email: 'company@example.com',
            customerTags: '重点',
            nextReviewDate: '2030-01-01',
            contacts: [
              { name: '王经理', phone: '13800138000' },
              { name: '李经理', phone: '13800138001' },
            ],
          },
        })),
      );
      const result = await service.execute(env, {
        planId: plan.planId,
        confirm: true,
      });
      const rows = succeeded(result);
      assert.equal(rows.length, 2);
      customerId = rows[0].id;
      assert.deepEqual(
        await service.execute(env, { planId: plan.planId, confirm: true }),
        result,
      );
      const row = store.load().resources.find((r) => r.id === customerId);
      assert.equal(row.customerPool, '专属');
      assert.equal(row.contacts.length, 2);
      succeeded(
        await run([
          {
            dataset: 'resource.customer',
            operation: 'update',
            recordId: customerId,
            values: {
              email: '',
              contacts: [{ name: '李经理', phone: '13800138002' }],
            },
          },
        ]),
      );
      const changed = store.load().resources.find((r) => r.id === customerId);
      assert.equal(changed.email, '');
      assert.equal(changed.contacts.length, 1);
      assert.equal(changed.contacts[0].phone, '13800138002');
    },
  );
  await t.test(
    'business create and update use real form validation',
    async () => {
      const [created] = succeeded(
        await run([
          {
            dataset: 'business.leads',
            operation: 'create',
            values: {
              name: 'AI线索',
              deptId: 'sales-east',
              assigneeId: 'u-jack',
              companyName: 'AI批量甲',
              contactName: '王经理',
              source: '主动开发',
              need: '采购软件',
              amount: 50_000,
              dueDate: '2030-01-01',
              priority: '普通',
            },
          },
        ]),
      );
      succeeded(
        await run([
          {
            dataset: 'business.leads',
            operation: 'update',
            recordId: created.id,
            values: { need: '采购CRM' },
          },
        ]),
      );
      assert.equal(
        store.load().hr_records.find((r) => r.id === created.id).need,
        '采购CRM',
      );
    },
  );
  await t.test('office purchase supports line items', async () => {
    succeeded(
      await run([
        {
          dataset: 'business.purchases',
          operation: 'create',
          values: {
            name: 'AI办公采购',
            deptId: 'sales-east',
            dueDate: '2030-01-01',
            items: [{ name: '办公电脑', quantity: 1, price: 5000 }],
            stage: '需求申请',
          },
        },
      ]),
    );
  });
  await t.test('HR recruitment create and update', async () => {
    const [created] = succeeded(
      await run([
        {
          dataset: 'hr.recruitment',
          operation: 'create',
          values: {
            name: 'AI候选人',
            position: '开发工程师',
            phone: '13800138003',
            stage: 'open',
          },
        },
      ]),
    );
    succeeded(
      await run([
        {
          dataset: 'hr.recruitment',
          operation: 'update',
          recordId: created.id,
          values: { feedback: '已安排面试' },
        },
      ]),
    );
  });
  await t.test(
    'finance partner and transition, immutable audit protected',
    async () => {
      const [created] = succeeded(
        await run([
          {
            dataset: 'finance.partners',
            operation: 'create',
            values: { name: 'AI往来单位', category: '客户' },
          },
        ]),
      );
      succeeded(
        await run([
          {
            dataset: 'finance.partners',
            operation: 'update',
            recordId: created.id,
            values: { contact: '王经理' },
          },
        ]),
      );
      const plan = await prepare([
        {
          dataset: 'finance.partners',
          operation: 'transition',
          recordId: created.id,
          values: { action: 'disable' },
        },
      ]);
      assert.equal(plan.autoExecute, false);
      succeeded(
        await service.execute(env, { planId: plan.planId, confirm: true }),
      );
      await assert.rejects(() =>
        prepare([
          {
            dataset: 'system.audit',
            operation: 'delete',
            recordId: '1',
            values: {},
          },
        ]),
      );
    },
  );
  await t.test(
    'system department CRUD and password excluded from model plans',
    async () => {
      const plan = await prepare([
        {
          dataset: 'system.depts',
          operation: 'create',
          values: { name: 'AI部门', parentId: 'company' },
        },
      ]);
      assert.equal(plan.autoExecute, false);
      const [created] = succeeded(
        await service.execute(env, { planId: plan.planId, confirm: true }),
      );
      succeeded(
        await run([
          {
            dataset: 'system.depts',
            operation: 'update',
            recordId: created.id,
            values: { name: 'AI改名部门' },
          },
        ]),
      );
      succeeded(
        await run([
          {
            dataset: 'system.depts',
            operation: 'delete',
            recordId: created.id,
            values: {},
          },
        ]),
      );
      await assert.rejects(
        () =>
          prepare([
            {
              dataset: 'system.users',
              operation: 'create',
              values: {
                username: 'ai_user',
                password: 'NeverSend#2026',
                realName: 'AI账号',
                deptId: 'company',
                roleIds: ['staff'],
                enabled: true,
              },
            },
          ]),
        /密码/,
      );
    },
  );
  await t.test(
    'changed record refuses stale plan and failure stops batch',
    async () => {
      const plan = await prepare([
        {
          dataset: 'resource.customer',
          operation: 'update',
          recordId: customerId,
          values: { notes: '旧计划' },
        },
      ]);
      const row = store.load().resources.find((r) => r.id === customerId);
      store.put('resources', { ...row, notes: '同事的新内容' });
      const result = await service.execute(env, {
        planId: plan.planId,
        confirm: true,
      });
      assert.equal(result.receipts[0].status, 'failed');
      assert.equal(
        store.load().resources.find((r) => r.id === customerId).notes,
        '同事的新内容',
      );
      const batch = await run([
        {
          dataset: 'resource.customer',
          operation: 'create',
          values: { name: 'AI批量甲', destination: 'mine' },
        },
        {
          dataset: 'resource.customer',
          operation: 'create',
          values: { name: '不得执行的第二家', destination: 'mine' },
        },
      ]);
      assert.deepEqual(
        batch.receipts.map((r) => r.status),
        ['failed', 'skipped'],
      );
    },
  );
  await t.test(
    'field permissions, foreign actor and revocation are enforced',
    async () => {
      const pending = await prepare([
        {
          dataset: 'resource.customer',
          operation: 'update',
          recordId: customerId,
          values: { notes: '不应写入' },
        },
      ]);
      username = 'jack';
      await assert.rejects(
        () => service.execute(env, { planId: pending.planId, confirm: true }),
        /失效/,
      );
      await assert.rejects(() =>
        prepare([
          {
            dataset: 'system.depts',
            operation: 'create',
            values: { name: '越权', parentId: 'company' },
          },
        ]),
      );
      const role = store.load().roles.find((r) => r.id === 'staff');
      role.policies.customer = {
        scope: 'self',
        actions: ['read', 'create', 'update'],
        fields: fullFields(),
      };
      store.put('roles', role);
      const [own] = succeeded(
        await run([
          {
            dataset: 'resource.customer',
            operation: 'create',
            values: { name: 'Jack本人客户', destination: 'mine' },
          },
        ]),
      );
      const ownPlan = await prepare([
        {
          dataset: 'resource.customer',
          operation: 'update',
          recordId: own.id,
          values: { phone: '13800138004' },
        },
      ]);
      role.policies.customer.actions = ['read'];
      store.put('roles', role);
      await assert.rejects(
        () => service.execute(env, { planId: ownPlan.planId, confirm: true }),
        /权限/,
      );
      await assert.rejects(
        () =>
          prepare([
            {
              dataset: 'resource.customer',
              operation: 'update',
              recordId: own.id,
              values: { contacts: [] },
            },
          ]),
        /权限/,
      );
      username = 'vben';
    },
  );
});

for (const responses of [false, true])
  test(`conversation prepares native writes and repairs parameters: ${
    responses ? 'Responses' : 'Chat Completions'
  }`, async (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'assistant-operations-'));
    const configFile = join(directory, 'ai.local');
    writeFileSync(
      configFile,
      JSON.stringify({
        enabled: true,
        baseUrl: responses
          ? 'https://api.openai.com/v1'
          : 'https://compat.example/v1',
        model: 'test-model',
        apiKey: 'fixture-key',
      }),
    );
    let step = 0;
    const requests = [];
    const { server, store } = createApp({
      dbPath: ':memory:',
      assistantOptions: {
        configFile,
        fetchImpl: async (_url, options) => {
          requests.push(JSON.parse(options.body));
          const name =
            step === 0
              ? 'inspect_platform_operation'
              : 'prepare_platform_operations';
          const args =
            step === 0
              ? { dataset: 'business.purchases', recordId: '' }
              : {
                  summary: '采购',
                  expectedCount: 1,
                  execution: 'execute',
                  operations: [
                    {
                      dataset: 'business.purchases',
                      recordId: '',
                      operation: 'create',
                      label: '会话采购',
                      valuesJson: JSON.stringify({
                        name: '会话采购',
                        deptId: 'sales-east',
                        dueDate: '2030-01-01',
                        stage: '需求申请',
                        items: [
                          {
                            name: '电脑',
                            quantity: 1,
                            ...(step === 1
                              ? { unitPrice: 5000 }
                              : { price: 5000 }),
                          },
                        ],
                      }),
                    },
                  ],
                };
          step++;
          return Response.json(
            responses
              ? {
                  status: 'completed',
                  output: [
                    {
                      type: 'function_call',
                      call_id: `call-${step}`,
                      name,
                      arguments: JSON.stringify(args),
                    },
                  ],
                }
              : {
                  choices: [
                    {
                      message: {
                        role: 'assistant',
                        content: null,
                        tool_calls: [
                          {
                            id: `call-${step}`,
                            type: 'function',
                            function: {
                              name,
                              arguments: JSON.stringify(args),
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
      await new Promise((r) => server.close(r));
      store.close();
      unlinkSync(configFile);
      rmdirSync(directory);
    });
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const auth = await (
      await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'vben', password: 'Vben#2026!' }),
      })
    ).json();
    const post = async (path, body) => {
      const response = await fetch(base + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.data.accessToken}`,
        },
        body: JSON.stringify(body),
      });
      return { status: response.status, ...(await response.json()) };
    };
    const prepared = await post('/assistant/message', {
      message: '请保存采购草稿，电脑一台5000元，华东销售组，2030年1月1日到货',
    });
    assert.equal(prepared.status, 200, prepared.message);
    assert.equal(prepared.data.action, 'operations');
    assert.equal(step, 3);
    assert.equal(
      store.load().hr_records.some((r) => r.name === '会话采购'),
      false,
    );
    assert.ok(JSON.stringify(requests[2]).includes('明细字段必须为'));
    const saved = await post('/assistant/operations', {
      planId: prepared.data.planId,
      confirm: true,
    });
    assert.equal(saved.data.receipts[0].status, 'success');
    assert.equal(
      store.load().hr_records.find((r) => r.name === '会话采购').items[0].price,
      5000,
    );
    assert.deepEqual(
      (
        await post('/assistant/operations', {
          planId: prepared.data.planId,
          confirm: true,
        })
      ).data,
      saved.data,
    );
  });
