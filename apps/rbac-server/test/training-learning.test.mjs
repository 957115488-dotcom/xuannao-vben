import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash, randomBytes } from 'node:crypto';
import { createApp } from '../server.mjs';
import { removeMaterialFile } from '../material-files.mjs';
import { deliverTrainingExamNotices } from '../notifications.mjs';

test('text questions, equivalent answers, manual review permissions and final scores', async (t) => {
  const { call, training, employee, staff } = await fixture(t);
  const trainingId = await training();
  const questions = [
    {
      id: 'blank',
      kind: 'blank',
      title: '填写协议缩写',
      points: 40,
      options: [],
      answers: ['HTTPS', '安全超文本传输协议'],
    },
    {
      id: 'short',
      kind: 'short',
      title: '说明安全响应措施',
      points: 60,
      options: [],
      answers: ['隔离、报告、保留证据，按完整性评分'],
    },
  ];
  await call(
    '/oa/learning/papers',
    'POST',
    {
      name: '无标准答案',
      questions: questions.map((q) => ({ ...q, answers: [] })),
    },
    'root',
    400,
  );
  const { id: paperId } = await call('/oa/learning/papers', 'POST', {
    name: '主观题测试',
    questions,
  });
  await call(`/oa/learning/papers/${paperId}`, 'PUT', {
    operation: 'publish',
    revision: 1,
  });
  const { id: examId } = await call('/oa/learning/exams', 'POST', {
    name: '主观题考试',
    trainingId,
    paperId,
    startAt: new Date(Date.now() - 1000).toISOString(),
    endAt: new Date(Date.now() + 3600000).toISOString(),
    durationMinutes: 30,
    passScore: 60,
    employeeIds: [employee(staff).id],
  });
  await call(`/oa/learning/exams/${examId}`, 'PUT', {
    operation: 'publish',
    revision: 1,
  });
  const a = await call(`/oa/learning/take/${examId}`, 'POST', {}, 'staff');
  assert(a.questions.every((q) => !q.answers && !q.correctAnswers));
  await call(`/oa/learning/results/${a.id}`, 'GET', undefined, 'root', 409);
  await call(
    `/oa/learning/attempts/${a.id}`,
    'PUT',
    { revision: a.revision, answers: { blank: ['a', 'b'] } },
    'staff',
    400,
  );
  const submitted = await call(
    `/oa/learning/attempts/${a.id}`,
    'PUT',
    {
      revision: a.revision,
      operation: 'submit',
      answers: {
        blank: ['  ｈｔｔｐｓ  '],
        short: ['先隔离设备并报告安全负责人。'],
      },
    },
    'staff',
  );
  assert.equal(submitted.gradingStatus, 'pending');
  assert.equal(submitted.score, null);
  assert.equal(submitted.passed, null);
  assert.equal(submitted.autoScore, 40);
  assert.equal(
    (await call('/oa/learning/my-exams', 'GET', undefined, 'staff')).items[0]
      .status,
    'pending_review',
  );
  await call(`/oa/learning/results/${a.id}`, 'GET', undefined, 'staff', 404);
  await call(
    `/oa/learning/results/${a.id}`,
    'PUT',
    {
      revision: submitted.revision,
      reviews: [{ questionId: 'short', score: 60 }],
    },
    'staff',
    404,
  );
  const detail = await call(`/oa/learning/results/${a.id}`);
  assert.equal(detail.questions[1].answers[0], questions[1].answers[0]);
  const body = {
    revision: detail.revision,
    reviews: [
      {
        questionId: 'short',
        score: 45,
        comment: '已包含隔离与报告，缺少证据保留。',
      },
    ],
  };
  await call(
    `/oa/learning/results/${a.id}`,
    'PUT',
    { ...body, revision: 0 },
    'root',
    409,
  );
  await call(
    `/oa/learning/results/${a.id}`,
    'PUT',
    { ...body, reviews: [] },
    'root',
    400,
  );
  await call(
    `/oa/learning/results/${a.id}`,
    'PUT',
    { ...body, reviews: [{ questionId: 'short', score: 61 }] },
    'root',
    400,
  );
  await call(
    `/oa/learning/results/${a.id}`,
    'PUT',
    { ...body, reviews: [{ questionId: 'blank', score: 40 }] },
    'root',
    400,
  );
  assert.deepEqual(await call(`/oa/learning/results/${a.id}`, 'PUT', body), {
    score: 85,
    passed: true,
  });
  const final = await call(
    `/oa/learning/attempts/${a.id}`,
    'GET',
    undefined,
    'staff',
  );
  assert.equal(final.score, 85);
  assert.equal(final.gradingStatus, 'complete');
  assert.equal(final.reviews[0].score, 45);
  assert(final.questions.every((q) => !q.correctAnswers));
  await call(
    `/oa/learning/results/${a.id}`,
    'PUT',
    { ...body, revision: final.revision },
    'root',
    409,
  );
});

async function fixture(t) {
  const app = createApp({ dbPath: ':memory:' }),
    { server, store } = app;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`,
    uploads = [];
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
    for (const id of uploads) removeMaterialFile(id);
  });
  const state = store.load(),
    root = state.users.find((u) => u.username === 'vben'),
    staff = state.users.find((u) => u.username === 'jack'),
    other = state.users.find((u) => u.username === 'finance');
  store.put('users', { ...staff, roleIds: [] });
  const token = (user) => {
    const value = randomBytes(32).toString('hex'),
      hash = (v) => createHash('sha256').update(v).digest('hex');
    store.db
      .prepare('INSERT INTO sessions VALUES (?,?,?,?,?)')
      .run(
        hash(value),
        hash(randomBytes(32).toString('hex')),
        user.id,
        Date.now() + 86400_000,
        Date.now() + 86400_000,
      );
    return value;
  };
  const auth = { root: token(root), staff: token(staff), other: token(other) };
  async function call(path, method = 'GET', body, as = 'root', expected = 200) {
    const response = await fetch(base + path, {
      method,
      headers: {
        Authorization: `Bearer ${auth[as]}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, expected, JSON.stringify(result));
    return result.data;
  }
  async function upload(name, as = 'staff') {
    const response = await fetch(base + '/oa/training-report-uploads', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth[as]}`,
        'Content-Type': 'text/plain',
        'X-File-Name': encodeURIComponent(name),
      },
      body: '学习报告\n已完成课程学习和案例复盘。',
    });
    const result = await response.json();
    if (result.data?.uploadId) uploads.push(result.data.uploadId);
    return { status: response.status, ...result.data };
  }
  const employee = (who) => state.employees.find((e) => e.ownerId === who.id);
  const person = (who) => ({
    id: `p-${who.id}`,
    employeeId: employee(who).id,
    name: employee(who).name,
    department: employee(who).deptId,
    attendance: 'present',
    score: null,
  });
  async function training(assessmentType = 'exam') {
    const id = (
      await call('/oa/hr/training', 'POST', {
        name: '学习流程测试',
        trainer: '讲师',
        startAt: new Date(Date.now() - 7200_000).toISOString(),
        endAt: new Date(Date.now() - 3600_000).toISOString(),
        assessmentType: 'none',
        participants: JSON.stringify([person(root), person(staff)]),
      })
    ).id;
    // Legacy courses created before inline exam linking still support independent scheduling.
    if (assessmentType === 'exam')
      store.put('hr_records', {
        ...store.load().hr_records.find((r) => r.id === id),
        assessmentType: 'exam',
      });
    return id;
  }
  return {
    store,
    root,
    staff,
    other,
    call,
    upload,
    employee,
    person,
    training,
  };
}

test('training plans link papers atomically, keep schedules synchronized and send personal end reminders exactly once', async (t) => {
  const clock = Date.parse('2026-11-28T12:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now: clock });
  const { store, root, staff, other, call, person } = await fixture(t);
  const { id: paperId } = await call('/oa/learning/papers', 'POST', {
    name: '关联考试试卷',
    questions: [
      {
        id: 'q1',
        kind: 'boolean',
        title: '完成培训后按安排参加考试。',
        points: 100,
        options: [
          { id: 'T', text: '正确' },
          { id: 'F', text: '错误' },
        ],
        answers: ['T'],
      },
    ],
  });
  const config = {
    paperId,
    windowHours: 24,
    durationMinutes: 30,
    passScore: 60,
  };
  const body = {
    name: '培训关联闭环',
    trainer: '讲师',
    assessmentType: 'exam',
    startAt: new Date(clock + 60_000).toISOString(),
    endAt: new Date(clock + 120_000).toISOString(),
    participants: JSON.stringify(
      [person(root), person(staff)].map((p) => ({
        ...p,
        attendance: 'pending',
      })),
    ),
  };
  await call('/oa/hr/training', 'POST', body, 'root', 400);
  await call(
    '/oa/hr/training',
    'POST',
    { ...body, examConfig: config },
    'root',
    400,
  );
  await call(`/oa/learning/papers/${paperId}`, 'PUT', {
    operation: 'publish',
    revision: 1,
  });
  const options = await call('/oa/hr/training/exam-options');
  assert(options.items.some((p) => p.id === paperId));
  assert(!JSON.stringify(options).includes('answers'));
  const unlinked = store.load().employees.find((e) => e.ownerId === staff.id);
  store.put('employees', { ...unlinked, ownerId: '' });
  await call(
    '/oa/hr/training',
    'POST',
    { ...body, examConfig: config },
    'root',
    400,
  );
  store.put('employees', unlinked);
  assert.equal(
    store.load().hr_records.filter((r) => r.name === body.name).length,
    0,
  );
  const { id } = await call('/oa/hr/training', 'POST', {
    ...body,
    examConfig: config,
  });
  const raw = () => store.load().hr_records.find((r) => r.id === id);
  const exam = () =>
    store
      .load()
      .hr_records.find(
        (r) => r.type === 'training_exam' && r.trainingId === id,
      );
  assert.equal(exam().paperId, paperId);
  assert.equal(exam().status, 'published');
  assert.equal(exam().targets.length, 2);
  assert.equal(
    (await call('/oa/learning/my-exams', 'GET', undefined, 'staff')).items[0]
      .status,
    'waiting',
  );
  assert.equal(deliverTrainingExamNotices(store), 0);
  const later = new Date(clock + 180_000).toISOString();
  await call(`/oa/hr/training/${id}`, 'PUT', {
    revision: raw().revision,
    assessmentType: 'none',
    examConfig: null,
  });
  assert.equal(exam(), undefined);
  await call(`/oa/hr/training/${id}`, 'PUT', {
    revision: raw().revision,
    assessmentType: 'exam',
    examConfig: config,
  });
  assert.equal(exam().targets.length, 2);
  await call(`/oa/hr/training/${id}`, 'PUT', {
    revision: raw().revision,
    endAt: later,
    examConfig: { ...config, windowHours: 2 },
  });
  assert.equal(exam().startAt, later);
  assert.equal(Date.parse(exam().endAt), clock + 180_000 + 7200_000);
  const projected = (await call('/oa/hr/training')).items.find(
    (r) => r.id === id,
  );
  assert.equal(projected._linkedExam.paperName, '关联考试试卷');
  // Starting early opens attendance, never the exam before the planned end.
  await call(`/oa/hr/training/${id}`, 'PUT', {
    revision: raw().revision,
    operation: 'start-early',
  });
  await call(
    `/oa/hr/training/${id}`,
    'PUT',
    { revision: raw().revision, examConfig: { ...config, passScore: 80 } },
    'root',
    409,
  );
  t.mock.timers.tick(179_999);
  assert.equal(deliverTrainingExamNotices(store), 0);
  t.mock.timers.tick(1);
  assert.equal(deliverTrainingExamNotices(store), 2);
  assert.equal(deliverTrainingExamNotices(store), 0);
  const ended = (await call('/oa/hr/training')).items.find((r) => r.id === id);
  assert.equal(ended.status, 'ended');
  assert.equal(ended._archived, false);
  const notice = (await call('/notifications', 'GET', undefined, 'staff'))
    .items[0];
  assert.equal(notice.query.examId, exam().id);
  assert.equal(notice.isRead, false);
  assert.equal(
    (await call('/notifications', 'GET', undefined, 'other')).items.length,
    0,
  );
  await call(
    '/notifications',
    'PUT',
    { operation: 'read', id: notice.id },
    'other',
    404,
  );
  await call(
    '/notifications',
    'PUT',
    { operation: 'read', id: notice.id },
    'staff',
  );
  assert.equal(
    (await call('/notifications', 'GET', undefined, 'staff')).items[0].isRead,
    true,
  );
  await call('/notifications', 'PUT', { operation: 'clear' }, 'staff');
  assert.equal(deliverTrainingExamNotices(store), 0);
  assert.equal(
    (await call('/notifications', 'GET', undefined, 'staff')).items.length,
    0,
  );
  const attempt = await call(
    `/oa/learning/take/${exam().id}`,
    'POST',
    {},
    'staff',
  );
  assert.equal(attempt.status, 'answering');
  await call(`/oa/hr/training/${id}`, 'PUT', {
    revision: raw().revision,
    participants: JSON.stringify([person(root), person(staff)]),
    summary: '培训已结束',
    status: 'completed',
  });
  assert.equal(raw().status, 'completed');
  assert.equal(exam().paperId, paperId);
  // Disabled recipients receive a catch-up notice once their login account is available.
  const rootNotice = store
    .load()
    .hr_records.find(
      (r) => r.type === 'user_notification' && r.ownerId === root.id,
    );
  store.remove('hr_records', rootNotice.id);
  store.put('users', { ...root, enabled: false });
  assert.equal(deliverTrainingExamNotices(store), 0);
  store.put('users', root);
  assert.equal(deliverTrainingExamNotices(store), 1);
});

test('exam publishing, assignment, answer secrecy, autosave, grading and timeout', async (t) => {
  const clock = Date.parse('2026-11-28T12:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now: clock });
  const { store, root, staff, call, employee, training } = await fixture(t);
  const trainingId = await training();
  const questions = [
    {
      id: 'q1',
      kind: 'single',
      title: '单选题',
      points: 40,
      options: [
        { id: 'A', text: '甲' },
        { id: 'B', text: '乙' },
      ],
      answers: ['A'],
    },
    {
      id: 'q2',
      kind: 'multiple',
      title: '多选题',
      points: 40,
      options: [
        { id: 'A', text: '甲' },
        { id: 'B', text: '乙' },
        { id: 'C', text: '丙' },
      ],
      answers: ['A', 'C'],
    },
    {
      id: 'q3',
      kind: 'boolean',
      title: '判断题',
      points: 20,
      options: [
        { id: 'T', text: '正确' },
        { id: 'F', text: '错误' },
      ],
      answers: ['T'],
    },
  ];
  await call(
    '/oa/learning/papers',
    'POST',
    { name: '错误试卷', questions: [questions[0]] },
    'root',
    400,
  );
  const { id: paperId } = await call('/oa/learning/papers', 'POST', {
    name: '综合测试试卷',
    questions,
  });
  await call('/oa/learning/papers', 'GET', undefined, 'staff', 403);
  await call(`/oa/learning/papers/${paperId}`, 'PUT', {
    operation: 'publish',
    revision: 1,
  });
  await call(
    `/oa/learning/papers/${paperId}`,
    'PUT',
    { name: '篡改', questions, revision: 2 },
    'root',
    409,
  );
  const examBody = {
    name: '综合测试考试',
    trainingId,
    paperId,
    startAt: new Date(clock).toISOString(),
    endAt: new Date(clock + 3600_000).toISOString(),
    durationMinutes: 10,
    passScore: 60,
    employeeIds: [employee(root).id, employee(staff).id],
  };
  const { id: examId } = await call('/oa/learning/exams', 'POST', examBody);
  await call(`/oa/learning/exams/${examId}`, 'PUT', {
    operation: 'publish',
    revision: 1,
  });
  await call(
    `/oa/learning/exams/${examId}`,
    'PUT',
    { ...examBody, revision: 2 },
    'root',
    409,
  );
  const { id: duplicate } = await call('/oa/learning/exams', 'POST', examBody);
  await call(
    `/oa/learning/exams/${duplicate}`,
    'PUT',
    { operation: 'publish', revision: 1 },
    'root',
    409,
  );
  assert.equal(
    (await call('/oa/learning/my-exams', 'GET', undefined, 'staff')).items
      .length,
    1,
  );
  assert.equal(
    (await call('/oa/learning/my-exams', 'GET', undefined, 'other')).items
      .length,
    0,
  );
  await call(`/oa/learning/take/${examId}`, 'POST', {}, 'other', 404);
  const a = await call(`/oa/learning/take/${examId}`, 'POST', {}, 'root');
  assert(
    a.questions.every(
      (q) =>
        !Object.hasOwn(q, 'answers') && !Object.hasOwn(q, 'correctAnswers'),
    ),
  );
  await call(`/oa/learning/attempts/${a.id}`, 'GET', undefined, 'staff', 404);
  const saved = await call(`/oa/learning/attempts/${a.id}`, 'PUT', {
    revision: a.revision,
    answers: { q1: ['A'], q2: ['A', 'C'], q3: ['T'] },
  });
  await call(
    `/oa/learning/attempts/${a.id}`,
    'PUT',
    { revision: a.revision, answers: {} },
    'root',
    409,
  );
  const done = await call(`/oa/learning/attempts/${a.id}`, 'PUT', {
    revision: saved.revision,
    operation: 'submit',
    answers: saved.answers,
    score: 0,
  });
  assert.equal(done.score, 100);
  assert.equal(done.passed, true);
  assert(done.questions.every((q) => !q.correctAnswers));
  const replay = await call(`/oa/learning/attempts/${a.id}`, 'PUT', {
    revision: done.revision,
    operation: 'submit',
    answers: {},
  });
  assert.equal(replay.score, 100);
  const b = await call(`/oa/learning/take/${examId}`, 'POST', {}, 'staff');
  await call(
    `/oa/learning/attempts/${b.id}`,
    'PUT',
    { revision: b.revision, answers: { q1: ['A'], q2: ['A'] } },
    'staff',
  );
  t.mock.timers.tick(600_001);
  const timedOutTraining = (await call('/oa/hr/training')).items.find(
    (r) => r.id === trainingId,
  );
  assert.equal(timedOutTraining._examScores[employee(staff).id], 40);
  const late = await call(
    `/oa/learning/attempts/${b.id}`,
    'PUT',
    {
      revision: b.revision,
      operation: 'submit',
      answers: { q1: ['A'], q2: ['A', 'C'], q3: ['T'] },
      score: 100,
    },
    'staff',
  );
  assert.equal(late.score, 40);
  assert.equal(late.passed, false);
  const results = await call('/oa/learning/results');
  assert.deepEqual(results.items.map((r) => r.score).sort(), [100, 40]);
  assert(results.items.every(r => r.examId === examId && r.trainingId === trainingId && r.startAt === examBody.startAt && r.endAt === examBody.endAt && r.passScore === 60 && r.employeeId && r.attemptId));
  assert.deepEqual(results.items.map(r => r.autoScore).sort(), [100, 40]);
  const projected = (await call('/oa/hr/training')).items.find(
    (r) => r.id === trainingId,
  );
  assert.equal(projected._examScores[employee(staff).id], 40);
  const raw = store.load().hr_records.find((r) => r.id === trainingId);
  const roster = JSON.parse(raw.participants);
  roster[0].score = 99;
  await call(
    `/oa/hr/training/${trainingId}`,
    'PUT',
    { revision: raw.revision, participants: JSON.stringify(roster) },
    'root',
    400,
  );
  t.mock.timers.tick(3000_000);
  const reviewed = await call(`/oa/learning/attempts/${a.id}`);
  assert(reviewed.questions.every((q) => q.correctAnswers));
});

test('optional personal report attachments remain editable after archive without changing training', async (t) => {
  const { store, root, staff, other, call, upload, employee, training } =
    await fixture(t);
  const trainingId = await training('none');
  const raw = () => store.load().hr_records.find((r) => r.id === trainingId);
  await call(`/oa/hr/training/${trainingId}`, 'PUT', {
    revision: raw().revision,
    status: 'completed',
    summary: '培训完成，无需考试',
  });
  const original = structuredClone(raw()),
    staffId = employee(staff).id,
    rootId = employee(root).id;
  assert(
    (await call('/oa/learning/reports', 'GET', undefined, 'staff')).items.some(
      (r) => r.trainingId === trainingId && r.canEdit && r.files.length === 0,
    ),
  );
  assert(
    !(await call('/oa/learning/reports', 'GET', undefined, 'other')).items.some(
      (r) => r.trainingId === trainingId,
    ),
  );
  const uploads = [];
  for (let i = 0; i < 21; i++) {
    const result = await upload(`学习报告-${i}.txt`);
    assert.equal(result.status, 200);
    uploads.push({ uploadId: result.uploadId });
  }
  const path = `/oa/learning/reports/${trainingId}/${staffId}`;
  await call(path, 'PUT', { revision: 0, materials: uploads }, 'staff');
  let row = (
    await call('/oa/learning/reports', 'GET', undefined, 'staff')
  ).items.find((r) => r.trainingId === trainingId);
  assert.equal(row.files.length, 21);
  const download = `${path}/files/${row.files[0].id}`;
  assert(
    Buffer.from(
      (await call(download, 'GET', undefined, 'staff')).data,
      'base64',
    )
      .toString()
      .includes('学习报告'),
  );
  await call(download, 'GET', undefined, 'other', 404);
  await call(download, 'GET', undefined, 'root');
  await call(
    path,
    'PUT',
    { revision: row.revision, materials: [] },
    'root',
    403,
  );
  await call(
    `/oa/learning/reports/${trainingId}/${rootId}`,
    'PUT',
    { revision: 0, materials: uploads },
    'staff',
    404,
  );
  await call(path, 'PUT', { revision: 0, materials: [] }, 'staff', 409);
  await call(
    `/oa/training-report-uploads/${uploads[0].uploadId}`,
    'DELETE',
    undefined,
    'staff',
    409,
  );
  await call(path, 'PUT', { revision: row.revision, materials: [] }, 'staff');
  row = (
    await call('/oa/learning/reports', 'GET', undefined, 'staff')
  ).items.find((r) => r.trainingId === trainingId);
  assert.equal(row.files.length, 0);
  await call(download, 'GET', undefined, 'staff', 404);
  const replacement = await upload('更新后的报告.txt');
  assert.equal(replacement.status, 200);
  await call(
    path,
    'PUT',
    { revision: row.revision, materials: [{ uploadId: replacement.uploadId }] },
    'staff',
  );
  assert.deepEqual(raw(), original);
  assert(
    (await call('/oa/learning/reports?scope=all')).items.some(
      (r) =>
        r.trainingId === trainingId &&
        r.employeeId === staffId &&
        r.files.length === 1,
    ),
  );
});

test('paper and exam draft void respects ownership, revision and immutable status', async (t) => {
 const {call,training,employee,staff}=await fixture(t);
 const questions=[{id:'q',kind:'blank',title:'验证题',points:100,options:[],answers:['答案']}];
 const paper=await call('/oa/learning/papers','POST',{name:'作废试卷',questions});
 await call('/oa/learning/papers/'+paper.id,'PUT',{operation:'cancel',revision:1},'staff',403);
 await call('/oa/learning/papers/'+paper.id,'PUT',{operation:'cancel',revision:2},'root',409);
 await call('/oa/learning/papers/'+paper.id,'PUT',{operation:'cancel',revision:1});
 await call('/oa/learning/papers/'+paper.id,'PUT',{operation:'publish',revision:2},'root',409);
 const replacement=await call('/oa/learning/papers/'+paper.id+'/copy','POST',{});
 await call('/oa/learning/papers/'+replacement.id,'PUT',{operation:'publish',revision:1});
 const trainingId=await training();
 const exam=await call('/oa/learning/exams','POST',{name:'作废考试',trainingId,paperId:replacement.id,startAt:new Date(Date.now()+10000).toISOString(),endAt:new Date(Date.now()+3600000).toISOString(),durationMinutes:30,passScore:60,employeeIds:[employee(staff).id]});
 await call('/oa/learning/exams/'+exam.id,'PUT',{operation:'cancel',revision:1},'staff',403);
 await call('/oa/learning/exams/'+exam.id,'PUT',{operation:'cancel',revision:1});
 await call('/oa/learning/exams/'+exam.id,'PUT',{operation:'publish',revision:2},'root',409);
});
