import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../store.mjs';
import { migrateOa } from '../oa-model.mjs';
import { handleOa } from '../oa.mjs';

test('early start records actual time and supports atomic attendance archive', (t) => {
  const clock = Date.parse('2026-11-28T09:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now: clock });
  const store = openStore(':memory:');
  t.after(() => store.close());
  migrateOa(store);
  const actor = store.load().users.find((u) => u.username === 'vben');
  const employee = store.load().employees.find((e) => e.ownerId === actor.id);
  function invoke(method, suffix = '', body, who = actor) {
    const url = new URL('http://localhost/api/oa/hr/training' + suffix);
    let response;
    handleOa({
      method,
      path: url.pathname,
      url,
      body,
      actor: who,
      store,
      state: store.load(),
      send: (r) => (response = r),
    });
    return response;
  }
  const person = {
    id: 'early-p',
    employeeId: employee.id,
    name: employee.name,
    department: employee.deptId,
    attendance: 'pending',
    score: null,
  };
  const base = {
    name: '提前培训测试',
    trainer: '讲师',
    startAt: new Date(clock + 3600_000).toISOString(),
    endAt: new Date(clock + 7200_000).toISOString(),
    participants: JSON.stringify([person]),
  };
  const { id } = invoke('POST', '', base),
    path = '/' + id;
  const row = () => store.load().hr_records.find((r) => r.id === id);
  const visible = () => invoke('GET').items.find((r) => r.id === id);
  const put = (body) =>
    invoke('PUT', path, { revision: row().revision, ...body });
  assert.equal(visible().status, 'planned');
  assert.throws(
    () =>
      put({
        participants: JSON.stringify([{ ...person, attendance: 'present' }]),
      }),
    /尚未开始/,
  );
  assert.throws(
    () => put({ operation: 'start-early', actualStartedAt: base.startAt }),
    /字段|参数/,
  );
  const empty = invoke('POST', '', { ...base, participants: '[]' });
  assert.throws(
    () =>
      invoke('PUT', '/' + empty.id, { revision: 1, operation: 'start-early' }),
    /参训人员/,
  );
  const role = {
    id: 'training-read-only',
    tenantId: actor.tenantId,
    enabled: true,
    policies: {
      oa_training: {
        scope: 'all',
        actions: ['read'],
        fields: {
          name: { read: 'full' },
          status: { read: 'full' },
          startAt: { read: 'full' },
          endAt: { read: 'full' },
        },
      },
    },
  };
  store.put('roles', role);
  assert.throws(
    () =>
      invoke(
        'PUT',
        path,
        { revision: row().revision, operation: 'start-early' },
        { ...actor, roleIds: [role.id] },
      ),
    (e) => e.status === 403,
  );
  const revision = row().revision;
  put({ operation: 'start-early' });
  assert.equal(row().startAt, base.startAt);
  assert.equal(row().endAt, base.endAt);
  assert.equal(Date.parse(row().actualStartedAt), clock);
  assert.equal(visible().status, 'ongoing');
  assert.equal(visible()._actualStartedAt, row().actualStartedAt);
  assert.throws(
    () => put({ revision, operation: 'start-early' }),
    (e) => e.status === 409,
  );
  assert.throws(() => put({ operation: 'start-early' }), /未开始/);
  put({ participants: JSON.stringify([{ ...person, attendance: 'present' }]) });
  assert.throws(
    () => put({ status: 'completed', summary: '总结' }),
    /尚未结束/,
  );
  t.mock.timers.tick(7200_000);
  assert.equal(visible().status, 'ended');
  assert.equal(visible()._archived, false);
  assert.throws(
    () =>
      put({
        status: 'completed',
        participants: JSON.stringify([person]),
        summary: '总结',
      }),
    /出勤/,
  );
  assert.equal(row().summary, '');
  put({
    participants: JSON.stringify([
      { ...person, attendance: 'present', score: 88 },
    ]),
    summary: '已完成演练及复盘',
    status: 'completed',
  });
  assert.equal(visible()._archived, true);
  assert.equal(JSON.parse(row().participants)[0].score, 88);
  assert.equal(row().summary, '已完成演练及复盘');
  assert.throws(() => put({ participants: '[]' }), /归档/);
});
