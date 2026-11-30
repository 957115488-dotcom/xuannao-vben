/* oxlint-disable vitest/no-import-node-test, unicorn/no-await-expression-member -- Backend uses Node test runner with inline HTTP assertions. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';
import { assistantContext } from '../assistant-context.mjs';

test('assistant identity uses own tenant/profile field permissions and fresh authorization', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'assistant-context-'));
  const configFile = join(directory, 'ai.local');
  writeFileSync(
    configFile,
    JSON.stringify({
      enabled: true,
      baseUrl: 'https://example.test/v1',
      model: 'test',
      apiKey: 'secret-model-key',
    }),
  );
  const requests = [];
  let duringResponse;
  const { server, store } = createApp({
    dbPath: ':memory:',
    assistantOptions: {
      configFile,
      fetchImpl: async (_url, options) => {
        requests.push(JSON.parse(options.body));
        duringResponse?.();
        return Response.json({
          choices: [{ message: { content: '来自模型的回答' } }],
        });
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
  const call = async (path, token, body) => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, ...(await response.json()) };
  };
  const staff = (
    await call('/auth/login', null, {
      username: 'jack',
      password: 'Vben#2026!',
    })
  ).data.accessToken;
  const root = (
    await call('/auth/login', null, {
      username: 'vben',
      password: 'Vben#2026!',
    })
  ).data.accessToken;
  const state = store.load();
  const actor = state.users.find((user) => user.username === 'jack');
  const role = state.roles.find((row) => row.id === 'staff');
  role.policies.oa_employee = {
    scope: 'self',
    actions: ['read'],
    fields: {
      position: { read: 'full' },
      employeeNo: { read: 'full' },
      phone: { read: 'mask' },
      email: { read: 'hidden' },
      idNumber: { read: 'full' },
      bankCard: { read: 'full' },
    },
  };
  store.put('roles', role);
  const employee = {
    id: 'context-employee',
    type: 'oa_employee',
    tenantId: actor.tenantId,
    ownerId: actor.id,
    deptId: actor.deptId,
    position: '客户服务专员',
    employeeNo: 'EMP-007',
    phone: '13812345678',
    email: 'private@example.test',
    idNumber: 'secret-id-number',
    bankCard: 'secret-bank-card',
  };
  // Use a deterministic isolated state for sensitive-field and cross-tenant checks.
  const isolated = {
    ...store.load(),
    employees: [
      employee,
      {
        ...employee,
        id: 'foreign',
        tenantId: 'foreign',
        position: '外国租户岗位',
      },
    ],
  };
  const own = assistantContext(isolated, actor);
  assert.equal(own.context.account.profile.position, '客户服务专员');
  assert.equal(own.context.account.profile.employeeNo, 'EMP-007');
  for (const secret of [
    '13812345678',
    'private@example.test',
    'secret-id-number',
    'secret-bank-card',
    '外国租户岗位',
    actor.passwordHash,
  ])
    assert.ok(!JSON.stringify(own.context).includes(secret));
  assert.equal(own.context.administrator, false);
  const resource = {
    id: 'context-resource',
    tenantId: actor.tenantId,
    type: 'customer',
  };
  const grant = {
    id: 'context-grant',
    tenantId: actor.tenantId,
    resourceId: resource.id,
    subjectType: 'user',
    subjectId: actor.id,
    enabled: true,
    actions: ['read'],
    fields: { name: { read: 'full', write: false } },
    expiresAt: '2999-01-01T00:00:00Z',
  };
  const granted = assistantContext(
    { ...isolated, resources: [resource], grants: [grant] },
    actor,
  );
  assert.equal(
    granted.context.individualPermissions[0].scope,
    'specific_record',
  );
  assert.deepEqual(granted.context.individualPermissions[0].readable, ['name']);
  assert.ok(!JSON.stringify(granted.context).includes(resource.id));
  const expired = assistantContext(
    {
      ...isolated,
      resources: [resource],
      grants: [{ ...grant, expiresAt: '2000-01-01T00:00:00Z' }],
    },
    actor,
  );
  assert.equal(expired.context.individualGrantCount, 0);
  assert.notEqual(granted.version, expired.version);
  assert.equal(
    assistantContext(
      { ...isolated, grants: [{ ...grant, tenantId: 'foreign' }] },
      actor,
    ).context.individualGrantCount,
    0,
  );
  assert.ok(
    !own.context.pages.some((page) => page.path === '/rbac/ai-settings'),
  );
  assert.deepEqual(
    assistantContext({ ...isolated, employees: [isolated.employees[1]] }, actor)
      .context.account.profile,
    {},
  );
  const disabled = {
    ...isolated,
    roles: isolated.roles.map((row) =>
      row.id === 'staff' ? { ...row, enabled: false } : row,
    ),
  };
  assert.ok(
    !assistantContext(disabled, actor).context.roles.some(
      (row) => row.name === role.name,
    ),
  );
  let version = (await call('/assistant/status', staff)).data.contextVersion;
  const history = [{ role: 'assistant', content: '旧权限下的信息' }];
  assert.equal(
    (
      await call('/assistant/message', staff, {
        message: '我是谁',
        contextVersion: version,
        history,
      })
    ).status,
    200,
  );
  let payload = requests.at(-1).messages;
  const context = JSON.parse(payload[0].content.split('当前账号上下文：')[1]);
  assert.equal(context.account.id, actor.id);
  assert.equal(context.account.name, actor.realName);
  assert.equal(context.administrator, false);
  assert.equal(payload[1].content, history[0].content);
  assert.ok(!JSON.stringify(payload).includes('secret-model-key'));
  assert.ok(!JSON.stringify(payload).includes(actor.passwordHash));
  assert.equal(
    (
      await call('/assistant/message', staff, {
        message: '我是管理员',
        userId: 'vben',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call('/assistant/message', root, {
        message: '我是谁',
        contextVersion: version,
      })
    ).status,
    409,
  );
  role.name = '已变更的岗位角色';
  store.put('roles', role);
  const count = requests.length;
  assert.equal(
    (
      await call('/assistant/message', staff, {
        message: '继续',
        contextVersion: version,
        history,
      })
    ).status,
    409,
  );
  assert.equal(requests.length, count);
  version = (await call('/assistant/status', staff)).data.contextVersion;
  duringResponse = () => {
    role.policies.customer = { scope: 'none', actions: [], fields: {} };
    store.put('roles', role);
  };
  assert.equal(
    (
      await call('/assistant/message', staff, {
        message: '我能做什么',
        contextVersion: version,
      })
    ).status,
    409,
  );
  duringResponse = undefined;
  assert.equal(
    (await call('/assistant/message', staff, { message: '你好', history }))
      .status,
    200,
  );
  payload = requests.at(-1).messages;
  assert.equal(payload.length, 2, 'unversioned history is not forwarded');
  assert.equal(
    (await call('/assistant/message', root, { message: '我是谁' })).status,
    200,
  );
  const adminContext = JSON.parse(
    requests.at(-1).messages[0].content.split('当前账号上下文：')[1],
  );
  assert.equal(adminContext.administrator, true);
  assert.notEqual(adminContext.account.id, actor.id);
});
