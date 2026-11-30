import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.mjs';
import { hashPassword } from '../store.mjs';
import { BUSINESS_MODULES, FLOWS } from '../business-model.mjs';
import { removeMaterialFile } from '../material-files.mjs';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename, resolve } from 'node:path';

test('business modules: durable records, scoped access and complete workflow lifecycles', async (t) => {
  const { server, store } = createApp({ testFixtures: true, dbPath: ':memory:' });
  store.put('users', {
    ...store.load().users.find((user) => user.id === 'u-vben'),
    id: 'u-reviewer',
    username: 'reviewer',
    realName: '复核人',
    passwordHash: hashPassword('Review#2026!'),
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, token, method = 'GET', body) => {
    const response = await fetch(`${base}/api${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, ...(await response.json()) };
  };
  const login = async (username, password = 'Vben#2026!') =>
    (await request('/auth/login', null, 'POST', { username, password })).data
      .accessToken;
  const root = await login('vben');
  const reviewer = await login('reviewer', 'Review#2026!');
  const jack = await login('jack');
  const manager = await login('admin');
  const created = new Map();
  const bodies = new Map();
  function bodyFor(module) {
    return Object.fromEntries(
      module.fields.filter(field=>!field.readonly).map((field) => {
        const value = field.key === 'blockedReason' ? '' :
          field.kind === 'department'
            ? 'sales-east'
            : field.kind === 'relation'
              ? created.get(field.target)?.id || (field.required ? `${field.target}-2` : '')
              : field.kind === 'date'
                ? field.key === 'endDate'
                  ? '2030-12-31'
                  : '2030-01-01'
                : field.kind === 'datetime'
                  ? field.key === 'endAt'
                    ? '2030-01-01T11:00:00+08:00'
                    : '2030-01-01T10:00:00+08:00'
                  : field.kind === 'select'
                    ? field.options[0]
                    : field.kind === 'money'
                      ? 100
                      : ['number', 'hours', 'percent'].includes(field.kind)
                        ? 1
                        : field.kind === 'member'
                          ? 'u-jack'
                        : field.kind === 'members'
                          ? ['u-jack']
                          : field.kind === 'items'
                            ? [{ name: '测试明细', quantity: 2, price: 50 }]
                            : field.kind === 'files'
                              ? [
                                  {
                                    name: '凭证.txt',
                                    data: Buffer.from('测试附件').toString(
                                      'base64',
                                    ),
                                  },
                                ]
                              : `${module.key}-${field.key}`;
        return [field.key, value];
      }),
    );
  }
  await t.test(
    'every module creates, queries and completes its specific lifecycle',
    async () => {
      // Product and sales catalogue/review/handoff lifecycles have dedicated
      // multi-actor integration tests; they do not all terminate as completed.
      // Research and delivery now have branching, cross-record workflows covered in their integration suites.
      for (const module of BUSINESS_MODULES.filter(m => !['office','product','research','delivery'].includes(m.area) && !['salesproducts','priceplans','discountrequests','saleshandoffs','tasks','deliverytasks','testcases','testruns','defects','releases','changes','acceptances','contractamendments','leads','salesactivities','salestargets','customercare'].includes(m.key))) {
        const body = bodyFor(module);
        bodies.set(module.key, body);
        const result = await request(
          `/business/${module.key}`,
          root,
          'POST',
          body,
        );
        assert.equal(result.status, 200, `${module.key}: ${result.message}`);
        let row = result.data;
        created.set(module.key, row);
        assert.equal(row.version, 1);
        assert.equal(row.status, 'draft');
        assert.equal(row.files[0].data, undefined);
        const file = await request(
          `/business/${module.key}/${row.id}/files/${row.files[0].id}`,
          root,
        );
        assert.equal(
          Buffer.from(file.data.data, 'base64').toString(),
          '测试附件',
        );
        assert.equal(
          (await request(`/business/${module.key}?q=${module.key}-name`, root))
            .data.total,
          1,
        );
        const path =
          module.flow === 'asset'
            ? ['submit', 'approve', 'checkout', 'return', 'retire']
            : FLOWS[module.flow]
                .filter((step) => !['reject', 'withdraw', 'terminate', 'lose','revise'].includes(step.key) && !(module.key==='collections' && step.key==='settle'))
                .map((step) => step.key);
        for (const action of path) {
          const definition = FLOWS[module.flow].find(
            (step) => step.key === action,
          );
          const token = definition.permission === 'approve' ? reviewer : root;
          const result = await request(
            `/business/${module.key}/${row.id}/transition`,
            token,
            'POST',
            {
              version: row.version,
              action,
              note: '测试办理依据',
              ...(['settle', 'issue', 'stamp', 'receive'].includes(action)
                ? { reference: `${module.key}-receipt` }
                : {}),
            },
          );
          assert.equal(
            result.status,
            200,
            `${module.key} ${action}: ${result.message}`,
          );
          row = result.data;
        }
        created.set(module.key, row);
        assert.equal(row.status, module.key==='collections'?'approved':'completed', module.key);
        assert.ok(row.history.length > 1);
        assert.equal(
          (
            await request(`/business/${module.key}/${row.id}`, root, 'PUT', {
              version: row.version,
              name: 'tampered',
            })
          ).status,
          409,
        );
      }
    },
  );
  await t.test(
    'scope, ownership, self-approval and stale updates are enforced server-side',
    async () => {
      const body = { ...bodies.get('expenses'), name: '成员报销', files: [] };
      let row = (await request('/business/expenses', jack, 'POST', body)).data;
      assert.ok(row?.id);
      const stale = row.version;
      const updated = await request(
        `/business/expenses/${row.id}`,
        jack,
        'PUT',
        { version: row.version, notes: '修改备注' },
      );
      assert.equal(updated.status, 200);
      row = updated.data;
      assert.ok(row.history.some((entry) => entry.note === '修改备注'));
      assert.equal(
        (
          await request(`/business/expenses/${row.id}`, jack, 'PUT', {
            version: stale,
            notes: '覆盖',
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await request(`/business/expenses/${row.id}`, jack, 'PUT', {
            version: row.version,
            status: 'completed',
          })
        ).status,
        400,
      );
      row = (
        await request(`/business/expenses/${row.id}/transition`, jack, 'POST', {
          version: row.version,
          action: 'submit',
          note: '申请报销',
        })
      ).data;
      assert.equal(
        (
          await request(
            `/business/expenses/${row.id}/transition`,
            jack,
            'POST',
            { version: row.version, action: 'approve', note: '自批' },
          )
        ).status,
        403,
      );
      row = (
        await request(
          `/business/expenses/${row.id}/transition`,
          manager,
          'POST',
          { version: row.version, action: 'approve', note: '批准' },
        )
      ).data;
      assert.equal(row.status, 'approved');
      assert.equal(
        (
          await request(
            `/business/expenses/${row.id}/transition`,
            manager,
            'POST',
            {
              version: row.version,
              action: 'settle',
              reference: 'test',
              note: '付款',
            },
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await request(
            `/business/expenses/${created.get('expenses').id}`,
            jack,
          )
        ).status,
        404,
      );
      const adminOwn = (
        await request('/business/expenses', root, 'POST', {
          ...body,
          name: '管理员自批测试',
        })
      ).data;
      const submitted = (
        await request(
          `/business/expenses/${adminOwn.id}/transition`,
          root,
          'POST',
          { version: adminOwn.version, action: 'submit', note: '提交' },
        )
      ).data;
      assert.equal(
        (
          await request(
            `/business/expenses/${adminOwn.id}/transition`,
            root,
            'POST',
            { version: submitted.version, action: 'approve', note: '自批' },
          )
        ).status,
        403,
      );
    },
  );
  await t.test(
    'invalid dates, amounts, foreign departments and forged files are rejected',
    async () => {
      for (const values of [
        { dueDate: '2030-02-31' },
        { dueDate: '9999-99-99' },
        { items: [{ name: 'x', quantity: 1, price: 1.111 }] },
        { deptId: 'foreign' },
        { files: [{ id: 'forged' }] },
        { ownerId: 'u-vben' },
      ]) {
        assert.equal(
          (
            await request('/business/expenses', root, 'POST', {
              ...bodies.get('expenses'),
              ...values,
            })
          ).status,
          400,
        );
      }
      assert.equal(
        (
          await request('/business/expenses', jack, 'POST', {
            ...bodies.get('expenses'),
            deptId: 'finance',
          })
        ).status,
        403,
      );
    },
  );
  await t.test(
    'create retries are idempotent and mismatched retries fail without another record',
    async () => {
      const body = {
        ...bodies.get('expenses'),
        name: '重试验证',
        requestId: randomUUID(),
      };
      const first = await request('/business/expenses', root, 'POST', body);
      const second = await request('/business/expenses', root, 'POST', body);
      assert.equal(first.status, 200);
      assert.equal(second.data.id, first.data.id);
      assert.equal(
        (
          await request('/business/expenses', root, 'POST', {
            ...body,
            name: 'changed',
          })
        ).status,
        409,
      );
      assert.equal(
        store
          .load()
          .hr_records.filter((row) => row.requestId === body.requestId).length,
        1,
      );
    },
  );
  await t.test(
    'business attachments use streamed storage and reject foreign upload reuse',
    async () => {
      const response = await fetch(`${base}/api/business/material-uploads`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${root}`,
          'Content-Type': 'text/plain',
          'X-File-Name': encodeURIComponent('业务凭证.txt'),
        },
        body: Buffer.alloc(2 * 1024 * 1024, 65),
      });
      assert.equal(response.status, 200);
      const upload = (await response.json()).data;
      t.after(() => removeMaterialFile(upload.uploadId));
      const saved = await request('/business/expenses', root, 'POST', {
        ...bodies.get('expenses'),
        files: [upload],
      });
      assert.equal(saved.status, 200);
      assert.equal(saved.data.files[0].size, 2 * 1024 * 1024);
      assert.ok(
        store
          .load()
          .attachments.some(
            (file) =>
              file.businessId === saved.data.id &&
              file.fileId === upload.uploadId,
          ),
      );
      assert.equal(
        (
          await request('/business/expenses', jack, 'POST', {
            ...bodies.get('expenses'),
            files: [upload],
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request(
            `/business/expenses/${saved.data.id}/files/${saved.data.files[0].id}`,
            jack,
          )
        ).status,
        404,
      );
      const file = await request(
        `/business/expenses/${saved.data.id}/files/${saved.data.files[0].id}`,
        root,
      );
      assert.equal(
        Buffer.from(file.data.data, 'base64').length,
        2 * 1024 * 1024,
      );
    },
  );
  await t.test(
    'settlement caps, duplicate invoice numbers and transaction rollback are enforced',
    async () => {
      assert.equal((await request('/business/collections',root,'POST',bodies.get('collections'))).status,409,'cannot plan more than the contract amount');
      const plan=created.get('collections');
      assert.equal((await request(`/business/collections/${plan.id}/transition`,root,'POST',{version:plan.version,action:'settle',note:'不得绕过财务',reference:'legacy'})).status,403);
      for (const key of ['invoices']) {
        let row = (
          await request(`/business/${key}`, root, 'POST', bodies.get(key))
        ).data;
        row = (
          await request(`/business/${key}/${row.id}/transition`, root, 'POST', {
            version: row.version,
            action: 'submit',
            note: '提交',
          })
        ).data;
        row = (
          await request(
            `/business/${key}/${row.id}/transition`,
            reviewer,
            'POST',
            { version: row.version, action: 'approve', note: '批准' },
          )
        ).data;
        const rejected = await request(
          `/business/${key}/${row.id}/transition`,
          root,
          'POST',
          {
            version: row.version,
            action: key === 'collections' ? 'settle' : 'issue',
            note: '重复结算验证',
            reference: `${key}-receipt`,
          },
        );
        assert.equal(rejected.status, 409);
        const unchanged = (await request(`/business/${key}/${row.id}`, root))
          .data;
        assert.equal(unchanged.status, 'approved');
        assert.equal(unchanged.version, row.version);
      }
    },
  );
  await t.test(
    'masked and hidden fields cannot leak via filtering, totals or downloads',
    async () => {
      const staff = store.load().roles.find((role) => role.id === 'staff');
      staff.policies.biz_expenses.fields.name = {
        read: 'hidden',
        write: false,
      };
      staff.policies.biz_expenses.fields.amount = {
        read: 'hidden',
        write: false,
      };
      staff.policies.biz_expenses.fields.items = {
        read: 'hidden',
        write: false,
      };
      staff.policies.biz_expenses.fields.files = {
        read: 'hidden',
        write: false,
      };
      store.put('roles', staff);
      assert.equal(
        (await request('/business/expenses?q=成员报销', jack)).data.total,
        0,
      );
      assert.equal(
        (await request('/business/expenses', jack)).data.summary.amount,
        0,
      );
      assert.equal(
        (await request('/business/expenses/export', jack)).data[0].amount,
        undefined,
      );
    },
  );
  await t.test(
    'workbench only exposes authorized and actionable records',
    async () => {
      const member = await request('/business-workbench', jack);
      const approvals = await request('/business-workbench', reviewer);
      assert.equal(member.status, 200);
      for (const item of member.data.pending) {
        const module = BUSINESS_MODULES.find(m => item.path.endsWith(`/${m.key}`));
        const detail = await request(`/business/${module.key}/${item.id}`, jack);
        assert.ok(detail.data._access.transitions.some(s => s.permission === 'update'));
        assert.ok(!detail.data._access.transitions.some(s => s.permission === 'approve'));
      }
      assert.ok(approvals.data.counts.pending > 0);
      assert.ok(!JSON.stringify(member.data).includes('管理员自批测试'));
      assert.ok(!JSON.stringify(member.data).includes('成员报销'));
    },
  );
});

test('business data and migrations survive a process restart without resetting permissions', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'vben-business-'));
  const dbPath = join(directory, 'persist.sqlite');
  let app;
  try {
    app = createApp({ testFixtures: true, dbPath });
    app.store.put('hr_records', {
      id: 'durable-task',
      type: 'biz_tasks',
      tenantId: 'demo-company',
      ownerId: 'u-jack',
      deptId: 'sales-east',
      name: '持久化任务',
      version: 4,
      status: 'active',
      history: [],
    });
    const staff = app.store.load().roles.find((role) => role.id === 'staff');
    staff.policies.biz_tasks.actions = ['read'];
    app.store.put('roles', staff);
    app.store.close();
    app = createApp({ testFixtures: true, dbPath });
    assert.equal(
      app.store.load().hr_records.find((row) => row.id === 'durable-task')
        .version,
      4,
    );
    assert.deepEqual(
      app.store.load().roles.find((role) => role.id === 'staff').policies
        .biz_tasks.actions,
      ['read'],
    );
  } finally {
    app?.store.close();
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()));
    assert.ok(basename(directory).startsWith('vben-business-'));
    rmSync(directory, { recursive: true, force: true });
  }
});
