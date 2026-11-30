import { nextId } from './snowflake.mjs';
import { isAdmin } from './engine.mjs';
import { parseTrainingParticipants, trainingStatus } from './training.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
export function linkedTrainingExam(state, training) {
  const exam = state.hr_records.find(
    (r) =>
      r.type === 'training_exam' &&
      r.tenantId === training.tenantId &&
      r.trainingId === training.id &&
      r.status === 'published',
  );
  if (!exam) return null;
  return {
    id: exam.id,
    name: exam.name,
    paperName: exam.paperName,
    startAt: exam.startAt,
    endAt: exam.endAt,
    durationMinutes: exam.durationMinutes,
    passScore: exam.passScore,
    source: exam.source || 'manual',
  };
}

// Prepare the exam before writing either record, so a validation failure saves neither.
export function preparePlanExam(state, actor, row, previous) {
  const existing = state.hr_records.find(
    (r) =>
      r.type === 'training_exam' &&
      r.tenantId === row.tenantId &&
      r.trainingId === row.id &&
      r.status === 'published',
  );
  const rosterIds = (r) =>
    parseTrainingParticipants(r?.participants || '')
      .map((p) => p.employeeId)
      .sort();
  const changed =
    !previous ||
    ['assessmentType', 'examConfig', 'name', 'endAt'].some(
      (k) => JSON.stringify(row[k]) !== JSON.stringify(previous[k]),
    ) ||
    JSON.stringify(rosterIds(row)) !== JSON.stringify(rosterIds(previous));
  if (!changed) return null;
  if (previous && trainingStatus(previous) !== 'planned') {
    if (row.examConfig || previous.examConfig)
      fail(409, '培训开始后不能修改关联考试或参试名单');
    return null; // Historical records remain readable and attendance can still be maintained.
  }
  if ((row.assessmentType || 'none') !== 'exam') {
    row.examConfig = null;
    return existing?.source === 'training-plan'
      ? { removeId: existing.id }
      : null;
  }
  if (!row.examConfig && previous && existing) return null;
  const config = row.examConfig;
  if (!config || typeof config !== 'object' || Array.isArray(config))
    fail(400, '需要考核的培训必须关联已发布试卷');
  if (
    Object.keys(config).some(
      (k) =>
        !['paperId', 'durationMinutes', 'passScore', 'windowHours'].includes(k),
    )
  )
    fail(400, '考试配置包含无效字段');
  const paper = state.hr_records.find(
    (r) =>
      r.id === config.paperId &&
      r.type === 'training_paper' &&
      r.tenantId === actor.tenantId &&
      r.status === 'published',
  );
  if (!paper || (!isAdmin(state, actor) && paper.ownerId !== actor.id))
    fail(400, '请选择有权使用的已发布试卷');
  for (const [key, min, max, label] of [
    ['durationMinutes', 1, 480, '答题限时'],
    ['passScore', 0, 100, '及格分数'],
    ['windowHours', 1, 720, '考试完成期限'],
  ]) {
    if (
      !Number.isInteger(config[key]) ||
      config[key] < min ||
      config[key] > max
    )
      fail(400, `${label}应为 ${min} 至 ${max} 的整数`);
  }
  if (config.durationMinutes > config.windowHours * 60)
    fail(400, '答题限时不能超过考试完成期限');
  if (Date.parse(row.endAt) + config.windowHours * 3600_000 <= Date.now())
    fail(400, '考试完成期限已过，请调整培训时间');
  if (existing && existing.source !== 'training-plan')
    fail(409, '该培训已有独立考试安排，请在考试安排中维护');
  if (
    existing &&
    state.hr_records.some(
      (r) => r.type === 'training_attempt' && r.examId === existing.id,
    )
  )
    fail(409, '已有人开始答卷，不能更改考试安排');
  const participants = parseTrainingParticipants(row.participants);
  if (!participants.length) fail(400, '需要考核的培训请先选择参训人员');
  const targets = participants.map((p) => {
    const employee = state.employees.find(
      (e) =>
        e.id === p.employeeId &&
        e.tenantId === actor.tenantId &&
        e.status !== 'left',
    );
    const user =
      employee &&
      state.users.find(
        (u) =>
          u.id === employee.ownerId &&
          u.tenantId === actor.tenantId &&
          u.enabled,
      );
    if (!user)
      fail(400, `${p.name}尚未关联可用登录账号，请先完善员工账号后再安排考试`);
    return {
      employeeId: p.employeeId,
      name: p.name,
      department: p.department,
      userId: user.id,
      canLogin: true,
    };
  });
  if (new Set(targets.map((p) => p.userId)).size !== targets.length)
    fail(400, '参试员工不能共用同一登录账号');
  row.examConfig = {
    paperId: paper.id,
    durationMinutes: config.durationMinutes,
    passScore: config.passScore,
    windowHours: config.windowHours,
  };
  return {
    exam: {
      ...(existing || {}),
      id: existing?.id || nextId(),
      type: 'training_exam',
      tenantId: actor.tenantId,
      ownerId: existing?.ownerId || actor.id,
      name: `${row.name} · 培训考试`,
      trainingId: row.id,
      paperId: paper.id,
      paperName: paper.name,
      questions: structuredClone(paper.questions),
      startAt: new Date(row.endAt).toISOString(),
      endAt: new Date(
        Date.parse(row.endAt) + config.windowHours * 3600_000,
      ).toISOString(),
      durationMinutes: config.durationMinutes,
      passScore: config.passScore,
      employeeIds: targets.map((p) => p.employeeId),
      targets,
      status: 'published',
      source: 'training-plan',
      revision: (existing?.revision || 0) + 1,
    },
  };
}

export function persistPlanExam(store, plan) {
  if (plan?.removeId) store.remove('hr_records', plan.removeId);
  if (plan?.exam) store.put('hr_records', plan.exam);
}

export function migrateTrainingExamConfig(store) {
  if (
    store.db
      .prepare('SELECT id FROM module_migrations WHERE id=?')
      .get('training-exam-config-v1')
  )
    return;
  store.transaction(() => {
    for (const role of store.load().roles) {
      const policy = role.policies?.oa_training;
      if (!policy || policy.fields?.examConfig) continue;
      store.put('roles', {
        ...role,
        policies: {
          ...role.policies,
          oa_training: {
            ...policy,
            fields: {
              ...policy.fields,
              examConfig: {
                ...(policy.fields?.assessmentType || {
                  read: 'hidden',
                  write: false,
                }),
              },
            },
          },
        },
      });
    }
    store.db
      .prepare('INSERT INTO module_migrations(id) VALUES (?)')
      .run('training-exam-config-v1');
  });
}
