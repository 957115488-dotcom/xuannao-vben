import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../store.mjs';
import { migrateOa } from '../oa-model.mjs';
import { handleOa } from '../oa.mjs';
import { trainingStatus, validateTraining } from '../training.mjs';

test('planned training can be cancelled with linked exams and becomes immutable', t => {
  const store=openStore(':memory:');t.after(()=>store.close());migrateOa(store);
  const root=store.load().users.find(u=>u.username==='vben'),staff=store.load().users.find(u=>u.username==='jack');
  const call=(id,body,actor=root)=>{let result;const path='/api/oa/hr/training'+(id?'/'+id:'');handleOa({path,url:new URL('http://test'+path),method:id?'PUT':'POST',body,actor,store,state:store.load(),send:data=>result=data});return result;};
  const row=call('',{name:'待取消培训',trainer:'讲师',startAt:new Date(Date.now()+86400000).toISOString(),endAt:new Date(Date.now()+90000000).toISOString()});
  const revision=store.load().hr_records.find(r=>r.id===row.id).revision;
  store.put('hr_records',{id:'cancel-linked-exam',type:'training_exam',tenantId:root.tenantId,ownerId:root.id,trainingId:row.id,status:'published',source:'training-plan',revision:1});
  assert.throws(()=>call(row.id,{operation:'cancel',revision},staff));
  assert.throws(()=>call(row.id,{operation:'cancel',revision:revision+1}),e=>e.status===409);
  call(row.id,{operation:'cancel',revision});
  const cancelled=store.load().hr_records.find(r=>r.id===row.id);
  assert.equal(trainingStatus(cancelled,Date.now()+100000000),'cancelled');
  assert.equal(store.load().hr_records.find(r=>r.id==='cancel-linked-exam').status,'cancelled');
  assert.throws(()=>call(row.id,{revision:cancelled.revision,name:'重新启用'}),e=>e.status===409);
});

test('training persists roster and enforces lifecycle, dates, scores and tenant boundaries', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  migrateOa(store);
  const root = store.load().users.find((u) => u.username === 'vben');
  const employee = store.load().employees.find((e) => e.ownerId === root.id);
  function invoke(method, path, body, actor = root) {
    let payload;
    const url = new URL(`http://localhost/api/oa/hr/training${path}`);
    if (method === 'PUT')
      body = {
        revision:
          store.load().hr_records.find((r) => r.id === path.slice(1))
            ?.revision || 0,
        ...body,
      };
    handleOa({
      method,
      path: url.pathname,
      url,
      body,
      actor,
      store,
      state: store.load(),
      send: (data) => {
        payload = data;
      },
    });
    return payload;
  }
  const base = {
    name: '安全培训',
    trainer: '讲师',
    startAt: new Date(Date.now() - 7200_000).toISOString(),
    endAt: new Date(Date.now() - 3600_000).toISOString(),
  };
  assert.throws(
    () => invoke('POST', '', { ...base, endAt: base.startAt }),
    /结束时间/,
  );
  assert.throws(
    () => invoke('POST', '', { ...base, status: 'completed' }),
    /已计划/,
  );
  const { id } = invoke('POST', '', base);
  const path = `/${id}`;
  assert(invoke('GET', '?status=ended').items.some((r) => r.id === id));
  assert(invoke('GET', '?status=unarchived').items.some((r) => r.id === id));
  assert(!invoke('GET', '?status=archived').items.some((r) => r.id === id));
  assert.throws(() => invoke('PUT', path, { status: 'ongoing' }), /参训人员/);
  assert.throws(() => invoke('PUT', path, { status: 'completed' }), /出勤/);
  assert.throws(
    () => invoke('PUT', path, { endAt: '2000-01-01T09:00:00+08:00' }),
    /结束时间/,
  );
  const person = {
    id: 'person-1',
    employeeId: employee.id,
    name: '员工甲',
    department: '研发',
    attendance: 'pending',
    score: null,
  };
  assert.throws(
    () =>
      invoke('PUT', path, {
        participants: JSON.stringify([{ ...person, score: 101 }]),
      }),
    /成绩/,
  );
  assert.throws(
    () =>
      invoke('PUT', path, { participants: JSON.stringify([person, person]) }),
    /重复/,
  );
  invoke('PUT', path, {
    participants: JSON.stringify([person]),
    objective: '掌握安全规范',
    location: '会议室',
  });
  invoke('PUT', path, { status: 'ongoing' });
  assert.throws(
    () => invoke('PUT', path, { status: 'completed', summary: '完成' }),
    /出勤/,
  );
  invoke('PUT', path, {
    participants: JSON.stringify([
      { ...person, attendance: 'present', score: 90 },
    ]),
  });
  assert.throws(() => invoke('PUT', path, { status: 'completed' }), /总结/);
  invoke('PUT', path, { summary: '目标达成', status: 'completed' });
  assert.throws(() => invoke('PUT', path, { status: 'planned' }), /归档/);
  const saved = invoke('GET', '', undefined).items.find((row) => row.id === id);
  assert.equal(JSON.parse(saved.participants)[0].score, 90);
  assert.equal(saved.summary, '目标达成');
  assert.equal(saved._archived, true);
  assert(invoke('GET', '?status=ended').items.some((r) => r.id === id));
  assert(invoke('GET', '?status=archived').items.some((r) => r.id === id));
  assert(!invoke('GET', '?status=unarchived').items.some((r) => r.id === id));
  assert(invoke('GET', '/export?status=archived').some((r) => r.id === id));
  assert(!invoke('GET', '/export?status=unarchived').some((r) => r.id === id));
  assert.equal(
    invoke('GET', '/export').find((row) => row.id === id).status,
    'ended',
  );
  assert.throws(
    () =>
      invoke(
        'PUT',
        path,
        { summary: '越权' },
        { ...root, tenantId: 'another' },
      ),
    /不存在/,
  );
});

test('training employee selection validates identity, visibility, duplicates and preserves results', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  migrateOa(store);
  const state = store.load();
  const admin = state.users.find((u) => u.username === 'vben');
  const employee = state.employees.find((e) => e.ownerId === admin.id);
  const second = state.employees.find(
    (e) => e.id !== employee.id && e.tenantId === admin.tenantId,
  );
  store.put('employees', {
    ...employee,
    id: 'foreign-employee',
    tenantId: 'other',
  });
  store.put('employees', {
    ...employee,
    id: 'former-employee',
    status: 'left',
  });
  function invoke(method, suffix = '', body, actor = admin) {
    const url = new URL(`http://localhost/api/oa/hr/training${suffix}`);
    let result;
    handleOa({
      method,
      path: url.pathname,
      url,
      body,
      actor,
      store,
      state: store.load(),
      send: (data) => {
        result = data;
      },
    });
    return result;
  }
  const options = invoke('GET', '/options').employees;
  assert(options.some((e) => e.id === employee.id));
  assert(
    !options.some((e) =>
      ['foreign-employee', 'former-employee'].includes(e.id),
    ),
  );
  assert.deepEqual(Object.keys(options[0]).sort(), [
    'department',
    'employeeNo',
    'id',
    'name',
  ]);
  const maskedRole = {
    id: 'masked-training-selector',
    tenantId: admin.tenantId,
    enabled: true,
    policies: {
      oa_training: {
        scope: 'all',
        actions: ['create'],
        fields: { participants: { read: 'full', write: true } },
      },
      oa_employee: {
        scope: 'all',
        actions: ['read'],
        fields: { name: { read: 'mask' }, deptId: { read: 'full' } },
      },
    },
  };
  store.put('roles', maskedRole);
  const maskedActor = { ...admin, roleIds: [maskedRole.id] };
  assert.equal(
    invoke('GET', '/options', undefined, maskedActor).employees.length,
    0,
  );
  const base = {
    name: '员工选择测试',
    trainer: '讲师',
    startAt: new Date(Date.now() - 7200_000).toISOString(),
    endAt: new Date(Date.now() - 3600_000).toISOString(),
  };
  const person = {
    id: employee.id,
    employeeId: employee.id,
    name: '伪造姓名',
    department: '伪造部门',
    attendance: 'pending',
    score: null,
  };
  const create = (people) =>
    invoke('POST', '', { ...base, participants: JSON.stringify(people) });
  assert.throws(
    () => create([{ ...person, employeeId: 'foreign-employee' }]),
    /在职员工/,
  );
  assert.throws(
    () => create([{ ...person, employeeId: 'former-employee' }]),
    /在职员工/,
  );
  assert.throws(
    () => create([{ ...person, employeeId: undefined }]),
    /员工档案/,
  );
  assert.throws(
    () => create([person, { ...person, id: 'different-row-id' }]),
    /重复/,
  );
  const { id } = create([person]);
  const row = () => store.load().hr_records.find((r) => r.id === id);
  const put = (body) =>
    invoke('PUT', `/${id}`, { revision: row().revision, ...body });
  assert.equal(JSON.parse(row().participants)[0].name, employee.name);
  assert.equal(JSON.parse(row().participants)[0].department, employee.deptId);
  const stale = row().revision;
  put({ status: 'ongoing' });
  assert.throws(
    () => put({ revision: stale, participants: '[]' }),
    (e) => e.status === 409,
  );
  put({
    participants: JSON.stringify([
      { ...person, attendance: 'present', score: 92 },
    ]),
  });
  const scored = JSON.parse(row().participants)[0];
  put({
    participants: JSON.stringify([
      scored,
      { ...person, id: second.id, employeeId: second.id },
    ]),
  });
  assert.equal(JSON.parse(row().participants)[0].score, 92);
  assert.equal(JSON.parse(row().participants)[0].attendance, 'present');
  // Legacy entries are preserved, but cannot be used to inject new free-text people.
  const legacy = {
    id: 'legacy-person',
    name: '历史姓名',
    department: '历史部门',
    attendance: 'pending',
    score: null,
  };
  store.put('hr_records', { ...row(), participants: JSON.stringify([legacy]) });
  put({ participants: JSON.stringify([{ ...legacy, attendance: 'present' }]) });
  assert.throws(
    () =>
      put({
        participants: JSON.stringify([{ ...legacy, name: '任意新姓名' }]),
      }),
    /员工档案/,
  );
  put({ summary: '测试归档', status: 'completed' });
  assert.throws(() => put({ participants: '[]' }), /归档/);
});

test('time boundaries and archiving are independent', () => {
  const startAt = '2026-11-28T09:00:00+08:00',
    endAt = '2026-11-28T10:00:00+08:00';
  const start = Date.parse(startAt),
    end = Date.parse(endAt);
  const row = {
    status: 'planned',
    startAt,
    endAt,
    participants: JSON.stringify([
      {
        id: 'p',
        name: '员工',
        department: '研发',
        attendance: 'present',
        score: 90,
      },
    ]),
    summary: '总结',
  };
  assert.equal(trainingStatus(row, start - 1), 'planned');
  assert.equal(trainingStatus(row, start), 'ongoing');
  assert.equal(trainingStatus(row, end - 1), 'ongoing');
  assert.equal(trainingStatus(row, end), 'ended');
  assert.equal(trainingStatus({ ...row, status: 'ongoing' }, end), 'ended');
  assert.equal(trainingStatus({ ...row, status: 'completed' }, start), 'ended');
  assert.throws(
    () => validateTraining({ ...row, status: 'completed' }, row, end - 1),
    /尚未结束/,
  );
  assert.doesNotThrow(() =>
    validateTraining({ ...row, status: 'completed' }, row, end),
  );
  assert.doesNotThrow(() =>
    validateTraining({ ...row, summary: '补录总结' }, row, end + 1),
  );
});
