import { nextId } from './snowflake.mjs';
import { isAdmin } from './engine.mjs';
import { trainingStatus, parseTrainingParticipants } from './training.mjs';
import {
  uploadedMaterial,
  attachmentData,
  removeMaterialFile,
  TRAINING_MATERIAL_TYPES,
} from './material-files.mjs';
import { trainingMaterialMetadata } from './training-materials.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const type = {
  paper: 'training_paper',
  exam: 'training_exam',
  attempt: 'training_attempt',
  report: 'training_report',
};
const list = (state, kind, actor) =>
  state.hr_records.filter(
    (r) => r.type === type[kind] && r.tenantId === actor.tenantId,
  );
const cleanText = (value, label, max = 200) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    fail(400, `${label}不能为空且不能超过${max}字`);
  return value.trim();
};
const integer = (value, min, max, label) => {
  if (!Number.isInteger(value) || value < min || value > max)
    fail(400, `${label}应为${min}至${max}的整数`);
  return value;
};
const revise = (row, body) => {
  if (body.revision !== row.revision) fail(409, '数据已更新，请刷新后重试');
};
const ownEmployee = (state, actor, employeeId) =>
  state.employees.find(
    (e) =>
      e.id === employeeId &&
      e.tenantId === actor.tenantId &&
      e.ownerId === actor.id,
  );
const member = (state, actor, training) =>
  parseTrainingParticipants(training.participants).find(
    (p) => p.employeeId && ownEmployee(state, actor, p.employeeId),
  );
export function canUploadTrainingReport(state, actor) {
  return state.hr_records.some(
    (r) =>
      r.type === 'oa_training' &&
      r.tenantId === actor.tenantId &&
      (r.assessmentType || 'none') === 'none' &&
      trainingStatus(r) === 'ended' &&
      member(state, actor, r),
  );
}
export function trainingExamScores(state, trainingId) {
  const exams = state.hr_records.filter(
    (r) =>
      r.type === type.exam &&
      r.trainingId === trainingId &&
      r.status === 'published',
  );
  const ids = new Set(exams.map((e) => e.id));
  return Object.fromEntries(
    state.hr_records
      .filter(
        (r) =>
          r.type === type.attempt &&
          ids.has(r.examId) &&
          r.status === 'submitted',
      )
      .map((r) => [
        r.employeeId,
        r.gradingStatus === 'pending' ? '待阅卷' : r.score,
      ]),
  );
}
export function validateAssessmentChange(state, row, previous) {
  const assessment = row.assessmentType || 'none';
  if (!['none', 'exam'].includes(assessment)) fail(400, '请选择是否需要考试');
  if (previous && assessment !== (previous.assessmentType || 'none')) {
    if (trainingStatus(previous) !== 'planned')
      fail(400, '培训开始后不能更改考核方式');
    if (
      state.hr_records.some(
        (r) =>
          r.trainingId === row.id &&
          ((r.type === type.exam && r.source !== 'training-plan') ||
            (r.type === type.report && r.files?.length)),
      )
    )
      fail(409, '已有考试安排或学习报告，不能更改考核方式');
  }
  if (assessment === 'exam') {
    const old = parseTrainingParticipants(previous?.participants || '');
    if (
      parseTrainingParticipants(row.participants).some(
        (p) =>
          p.score !== null && p.score !== old.find((o) => o.id === p.id)?.score,
      )
    )
      fail(400, '考试成绩由在线答卷自动生成，不能手工录入');
  }
}

function questions(input) {
  if (!Array.isArray(input) || !input.length || input.length > 200)
    fail(400, '试卷需要1至200道题');
  const ids = new Set();
  const result = input.map((q) => {
    if (
      !q ||
      !['single', 'multiple', 'boolean', 'blank', 'short'].includes(q.kind)
    )
      fail(400, '题型仅支持单选、多选、判断、填空和简答');
    const id = cleanText(q.id, '题目标识', 100);
    if (ids.has(id)) fail(400, '题目标识重复');
    ids.add(id);
    if (['blank', 'short'].includes(q.kind)) {
      if (
        !Array.isArray(q.answers) ||
        !q.answers.length ||
        q.answers.length > (q.kind === 'blank' ? 10 : 1) ||
        (q.options && (!Array.isArray(q.options) || q.options.length))
      )
        fail(400, '填空、简答题需设置标准或参考答案，且不能包含选项');
      const answers = q.answers.map((a) =>
        cleanText(
          a,
          q.kind === 'blank' ? '标准答案' : '参考答案',
          q.kind === 'blank' ? 200 : 4000,
        ),
      );
      return {
        id,
        kind: q.kind,
        title: cleanText(q.title, '题干', 4000),
        points: integer(q.points, 1, 100, '题目分值'),
        options: [],
        answers,
      };
    }
    if (
      !Array.isArray(q.options) ||
      q.options.length < 2 ||
      q.options.length > 10
    )
      fail(400, '每题需要2至10个选项');
    const optionIds = new Set();
    const options = q.options.map((o) => {
      const oid = cleanText(o.id, '选项标识', 50);
      if (optionIds.has(oid)) fail(400, '选项标识重复');
      optionIds.add(oid);
      return { id: oid, text: cleanText(o.text, '选项内容', 1000) };
    });
    if (
      !Array.isArray(q.answers) ||
      !q.answers.length ||
      new Set(q.answers).size !== q.answers.length ||
      q.answers.some((a) => !optionIds.has(a))
    )
      fail(400, '请设置有效的正确答案');
    if (q.kind !== 'multiple' && q.answers.length !== 1)
      fail(400, '单选和判断题只能有一个正确答案');
    if (q.kind === 'multiple' && q.answers.length < 2)
      fail(400, '多选题至少需要两个正确答案');
    if (q.kind === 'boolean' && options.length !== 2)
      fail(400, '判断题需要两个选项');
    return {
      id,
      kind: q.kind,
      title: cleanText(q.title, '题干', 4000),
      options,
      answers: [...q.answers],
      points: integer(q.points, 1, 100, '题目分值'),
    };
  });
  if (result.reduce((sum, q) => sum + q.points, 0) !== 100)
    fail(400, '试卷总分必须为100分');
  return result;
}
function checkedAnswers(exam, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    fail(400, '答卷格式无效');
  const out = Object.create(null);
  for (const [id, value] of Object.entries(input)) {
    const q = exam.questions.find((item) => item.id === id);
    if (q && ['blank', 'short'].includes(q.kind)) {
      if (
        !Array.isArray(value) ||
        value.length > 1 ||
        value.some(
          (v) =>
            typeof v !== 'string' ||
            v.length > (q.kind === 'blank' ? 200 : 4000),
        )
      )
        fail(400, '文本答案格式或长度无效');
      out[id] = value.map((v) => v.trim());
      continue;
    }
    if (
      !q ||
      !Array.isArray(value) ||
      value.some((v) => !q.options.some((o) => o.id === v)) ||
      new Set(value).size !== value.length ||
      (q.kind !== 'multiple' && value.length > 1)
    )
      fail(400, '答卷包含无效答案');
    out[id] = [...value];
  }
  return out;
}
function scored(attempt, exam) {
  const details = exam.questions.map((q) => {
    const answer = attempt.answers[q.id] || [];
    if (q.kind === 'short')
      return { questionId: q.id, score: null, needsReview: true };
    const normalize = (text) =>
      String(text || '')
        .normalize('NFKC')
        .trim()
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase();
    const correct =
      q.kind === 'blank'
        ? !!normalize(answer[0]) &&
          q.answers.some((a) => normalize(a) === normalize(answer[0]))
        : answer.length === q.answers.length &&
          q.answers.every((a) => answer.includes(a));
    return { questionId: q.id, score: correct ? q.points : 0 };
  });
  const autoScore = details.reduce((n, d) => n + (d.score ?? 0), 0);
  const pending = details.some((d) => d.needsReview);
  const score = pending ? null : autoScore;
  return {
    ...attempt,
    status: 'submitted',
    score,
    passed: pending ? null : score >= exam.passScore,
    autoScore,
    gradingStatus: pending ? 'pending' : 'complete',
    details,
    submittedAt: new Date().toISOString(),
    revision: attempt.revision + 1,
  };
}

export function settleTrainingAttempts(state, actor, store) {
  for (const attempt of list(state, 'attempt', actor).filter(
    (a) => a.status === 'answering' && Date.now() >= Date.parse(a.deadline),
  )) {
    const exam = list(state, 'exam', actor).find(
      (e) => e.id === attempt.examId,
    );
    if (!exam) continue;
    const done = scored(attempt, exam);
    store.transaction(() => {
      store.put('hr_records', done);
      store.audit(actor, '考试超时交卷', done.id, exam.name);
    });
    Object.assign(attempt, done);
  }
}

export function handleTrainingLearning({
  path,
  url,
  method,
  body,
  state,
  actor,
  store,
  send,
  project,
}) {
  if (!path.startsWith('/api/oa/learning/')) return false;
  const route = path.slice('/api/oa/learning/'.length).split('/');
  const [section, id, operation] = route;
  const trainingById = (id) =>
    state.hr_records.find(
      (r) =>
        r.id === id &&
        r.type === 'oa_training' &&
        r.tenantId === actor.tenantId,
    );
  const canManage = (training) => {
    const visible = training && project(training);
    return (
      !!visible &&
      (isAdmin(state, actor) ||
        (visible._access.fields.participants === 'full' &&
          visible._access.writable.includes('status')))
    );
  };
  const managePapers =
    isAdmin(state, actor) ||
    state.hr_records.some((r) => r.type === 'oa_training' && canManage(r));
  const paperOwned = (paper) =>
    paper && (isAdmin(state, actor) || paper.ownerId === actor.id);
  const save = (row, action) => {
    store.transaction(() => {
      store.put('hr_records', row);
      store.audit(actor, action, row.id, row.name || row.trainingId || '');
    });
    return row;
  };
  const find = (kind) => {
    const row = list(state, kind, actor).find((r) => r.id === id);
    if (!row) fail(404, '记录不存在');
    return row;
  };
  const targets = (training) =>
    parseTrainingParticipants(training.participants)
      .filter((p) => p.employeeId)
      .map((p) => {
        const e = state.employees.find(
          (e) => e.id === p.employeeId && e.tenantId === actor.tenantId,
        );
        const user =
          e &&
          state.users.find(
            (u) =>
              u.id === e.ownerId && u.enabled && u.tenantId === actor.tenantId,
          );
        return {
          employeeId: p.employeeId,
          name: p.name,
          department: p.department,
          userId: user?.id || '',
          canLogin: !!user,
        };
      });
  if (section === 'context' && method === 'GET') {
    send({
      canManage: managePapers,
      trainings: state.hr_records
        .filter(
          (r) =>
            r.type === 'oa_training' &&
            r.status !== 'cancelled' &&
            (r.assessmentType || 'none') === 'exam' &&
            canManage(r),
        )
        .map((r) => ({
          id: r.id,
          name: r.name,
          endAt: r.endAt,
          participants: targets(r),
        })),
    });
    return true;
  }
  if (section === 'papers') {
    if (!managePapers) fail(403, '没有试卷管理权限');
    if (method === 'GET' && !id) {
      send({ items: list(state, 'paper', actor).filter(paperOwned) });
      return true;
    }
    if (method === 'POST' && !id) {
      const row = {
        id: nextId(),
        type: type.paper,
        tenantId: actor.tenantId,
        ownerId: actor.id,
        name: cleanText(body.name, '试卷名称'),
        questions: questions(body.questions),
        status: 'draft',
        revision: 1,
      };
      save(row, '创建培训试卷');
      send({ id: row.id });
      return true;
    }
    const row = find('paper');
    if (!paperOwned(row)) fail(403, '无权管理此试卷');
    if (method === 'POST' && operation === 'copy') {
      const copy = {
        ...row,
        id: nextId(),
        ownerId: actor.id,
        name: `${row.name}（副本）`.slice(0, 200),
        status: 'draft',
        revision: 1,
      };
      save(copy, '复制培训试卷');
      send({ id: copy.id });
      return true;
    }
    if (method === 'PUT' && !operation) {
      revise(row, body);
      if (row.status !== 'draft') fail(409, '已发布试卷不可修改，请复制后编辑');
      if (body.operation === 'cancel') {
        save({ ...row, status: 'cancelled', revision: row.revision + 1 }, '作废培训试卷');
        send(true);
        return true;
      }
      if (body.operation === 'publish') {
        questions(row.questions);
        save(
          { ...row, status: 'published', revision: row.revision + 1 },
          '发布培训试卷',
        );
      } else
        save(
          {
            ...row,
            name: cleanText(body.name, '试卷名称'),
            questions: questions(body.questions),
            revision: row.revision + 1,
          },
          '编辑培训试卷',
        );
      send(true);
      return true;
    }
  }
  if (section === 'exams') {
    if (method === 'GET' && !id) {
      send({
        items: list(state, 'exam', actor)
          .filter((e) => canManage(trainingById(e.trainingId)))
          .map(({ questions: _q, ...e }) => ({
            ...e,
            trainingName: trainingById(e.trainingId)?.name,
            submitted: list(state, 'attempt', actor).filter(
              (a) => a.examId === e.id && a.status === 'submitted',
            ).length,
          })),
      });
      return true;
    }
    if ((method === 'POST' && !id) || (method === 'PUT' && id)) {
      const old = id ? find('exam') : null;
      if (old) {
        if (!canManage(trainingById(old.trainingId)))
          fail(403, '没有考试管理权限');
        revise(old, body);
        if (old.status !== 'draft') fail(409, '已发布考试不可修改');
        if (body.operation === 'cancel') {
          save({ ...old, status: 'cancelled', revision: old.revision + 1 }, '取消考试草稿');
          send(true);
          return true;
        }
      }
      const data = body.operation === 'publish' ? old : body;
      if (!data) fail(400, '考试参数无效');
      const training = trainingById(data.trainingId);
      if (!canManage(training)) fail(403, '没有该培训的考试管理权限');
      if (training.status === 'cancelled') fail(409, '已取消培训不能安排考试');
      if (training.assessmentType !== 'exam') fail(400, '该培训无需考试');
      const paper = list(state, 'paper', actor).find(
        (p) => p.id === data.paperId,
      );
      if (!paperOwned(paper) || paper.status !== 'published')
        fail(400, '请选择有权使用的已发布试卷');
      const start = Date.parse(data.startAt),
        end = Date.parse(data.endAt);
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        end <= start ||
        start < Date.parse(training.endAt)
      )
        fail(400, '考试时间应在培训结束后，且结束时间晚于开始时间');
      const available = targets(training);
      if (
        !Array.isArray(data.employeeIds) ||
        !data.employeeIds.length ||
        new Set(data.employeeIds).size !== data.employeeIds.length ||
        data.employeeIds.some(
          (e) => !available.some((p) => p.employeeId === e && p.canLogin),
        )
      )
        fail(400, '请选择已关联登录账号的参训员工');
      const row = {
        ...(old || {}),
        id: old?.id || nextId(),
        type: type.exam,
        tenantId: actor.tenantId,
        ownerId: actor.id,
        name: cleanText(data.name, '考试名称'),
        trainingId: training.id,
        paperId: paper.id,
        paperName: paper.name,
        startAt: new Date(start).toISOString(),
        endAt: new Date(end).toISOString(),
        durationMinutes: integer(data.durationMinutes, 1, 480, '答题时长'),
        passScore: integer(data.passScore, 0, 100, '及格分数'),
        employeeIds: [...data.employeeIds],
        status: 'draft',
        revision: (old?.revision || 0) + 1,
      };
      if (body.operation === 'publish') {
        if (end <= Date.now()) fail(400, '考试时间已过，请调整时间后发布');
        if (
          list(state, 'exam', actor).some(
            (e) => e.trainingId === training.id && e.status === 'published',
          )
        )
          fail(409, '该培训已有已发布考试');
        row.status = 'published';
        row.questions = structuredClone(paper.questions);
        row.targets = available.filter((p) =>
          row.employeeIds.includes(p.employeeId),
        );
      }
      save(row, row.status === 'published' ? '发布培训考试' : '保存考试安排');
      send({ id: row.id });
      return true;
    }
  }
  const assigned = (exam) =>
    exam.status === 'published' &&
    exam.targets?.some(
      (t) => t.userId === actor.id && ownEmployee(state, actor, t.employeeId),
    );
  const mine = (exam) =>
    list(state, 'attempt', actor).find(
      (a) => a.examId === exam.id && a.ownerId === actor.id,
    );
  const publicAttempt = (attempt, exam) => ({
    id: attempt.id,
    revision: attempt.revision,
    status: attempt.status,
    answers: attempt.answers,
    deadline: attempt.deadline,
    serverNow: Date.now(),
    score: attempt.score ?? null,
    passed: attempt.passed ?? null,
    submittedAt: attempt.submittedAt || '',
    gradingStatus: attempt.gradingStatus || '',
    autoScore: attempt.autoScore ?? null,
    reviews: attempt.gradingStatus === 'complete' ? attempt.reviews || [] : [],
    name: exam.name,
    passScore: exam.passScore,
    questions: exam.questions.map(({ answers, ...q }) =>
      Date.now() >= Date.parse(exam.endAt) && attempt.status === 'submitted'
        ? { ...q, correctAnswers: answers }
        : q,
    ),
  });
  if (section === 'my-exams' && method === 'GET') {
    send({
      items: list(state, 'exam', actor)
        .filter(assigned)
        .map((e) => {
          const a = mine(e);
          return {
            id: e.id,
            name: e.name,
            trainingName: trainingById(e.trainingId)?.name,
            startAt: e.startAt,
            endAt: e.endAt,
            durationMinutes: e.durationMinutes,
            passScore: e.passScore,
            status:
              a?.status === 'submitted'
                ? a.gradingStatus === 'pending'
                  ? 'pending_review'
                  : 'submitted'
                : Date.now() >= Date.parse(e.endAt)
                  ? 'missed'
                  : a
                    ? 'answering'
                    : Date.now() < Date.parse(e.startAt)
                      ? 'waiting'
                      : 'available',
            attemptId: a?.id,
            score: a?.score ?? null,
            passed: a?.passed ?? null,
          };
        }),
    });
    return true;
  }
  if (section === 'take' && method === 'POST') {
    const exam = list(state, 'exam', actor).find((e) => e.id === id);
    if (!exam || !assigned(exam)) fail(404, '考试不存在');
    let attempt = mine(exam);
    if (!attempt) {
      if (
        Date.now() < Date.parse(exam.startAt) ||
        Date.now() >= Date.parse(exam.endAt)
      )
        fail(400, '不在考试时间内');
      const target = exam.targets.find(
        (t) => t.userId === actor.id && ownEmployee(state, actor, t.employeeId),
      );
      attempt = {
        id: nextId(),
        type: type.attempt,
        tenantId: actor.tenantId,
        ownerId: actor.id,
        employeeId: target.employeeId,
        employeeName: target.name,
        department: target.department,
        examId: exam.id,
        trainingId: exam.trainingId,
        status: 'answering',
        answers: {},
        startedAt: new Date().toISOString(),
        deadline: new Date(
          Math.min(
            Date.parse(exam.endAt),
            Date.now() + exam.durationMinutes * 60_000,
          ),
        ).toISOString(),
        revision: 1,
      };
      save(attempt, '开始培训考试');
    }
    send(publicAttempt(attempt, exam));
    return true;
  }
  if (section === 'attempts') {
    const attempt = find('attempt'),
      exam = list(state, 'exam', actor).find((e) => e.id === attempt.examId);
    if (!exam || attempt.ownerId !== actor.id || !assigned(exam))
      fail(404, '答卷不存在');
    if (method === 'GET') {
      send(publicAttempt(attempt, exam));
      return true;
    }
    if (method === 'PUT') {
      if (attempt.status === 'submitted') {
        send(publicAttempt(attempt, exam));
        return true;
      }
      revise(attempt, body);
      const updated = {
        ...attempt,
        answers: checkedAnswers(exam, body.answers),
        revision: attempt.revision + 1,
      };
      const next =
        body.operation === 'submit' ? scored(updated, exam) : updated;
      save(next, body.operation === 'submit' ? '提交培训答卷' : '保存培训答卷');
      send(publicAttempt(next, exam));
      return true;
    }
  }
  if (section === 'results' && id) {
    const attempt = list(state, 'attempt', actor).find((a) => a.id === id);
    const exam =
      attempt &&
      list(state, 'exam', actor).find((e) => e.id === attempt.examId);
    if (!attempt || !exam || !canManage(trainingById(exam.trainingId)))
      fail(404, '答卷不存在或无阅卷权限');
    if (attempt.status !== 'submitted') fail(409, '交卷后才能查看或评阅答卷');
    if (method === 'GET') {
      send({
        ...attempt,
        examName: exam.name,
        questions: exam.questions,
        passScore: exam.passScore,
      });
      return true;
    }
    if (method !== 'PUT') fail(405, '不支持的操作');
    revise(attempt, body);
    if (attempt.gradingStatus !== 'pending') fail(409, '该答卷已完成评分');
    const subjective = exam.questions.filter((q) => q.kind === 'short');
    if (
      !Array.isArray(body.reviews) ||
      body.reviews.length !== subjective.length ||
      new Set(body.reviews.map((r) => r?.questionId)).size !== subjective.length
    )
      fail(400, '请完成全部简答题的评分');
    const reviews = body.reviews.map((r) => {
      const q = subjective.find((q) => q.id === r?.questionId);
      if (!q) fail(400, '包含非简答题的评分');
      if (
        r.comment !== undefined &&
        (typeof r.comment !== 'string' || r.comment.length > 2000)
      )
        fail(400, '评语不能超过2000字');
      return {
        questionId: q.id,
        score: integer(r.score, 0, q.points, '题目得分'),
        comment: r.comment?.trim() || '',
      };
    });
    const details = attempt.details.map((d) =>
      d.needsReview
        ? {
            questionId: d.questionId,
            score: reviews.find((r) => r.questionId === d.questionId).score,
          }
        : d,
    );
    const score = details.reduce((sum, d) => sum + d.score, 0);
    const updated = {
      ...attempt,
      details,
      reviews,
      score,
      passed: score >= exam.passScore,
      gradingStatus: 'complete',
      reviewerId: actor.id,
      reviewerName: actor.realName,
      reviewedAt: new Date().toISOString(),
      revision: attempt.revision + 1,
    };
    save(updated, '完成培训考试阅卷');
    send({ score, passed: updated.passed });
    return true;
  }
  if (section === 'results' && method === 'GET') {
    const items = list(state, 'exam', actor)
      .filter(
        (e) =>
          e.status === 'published' && canManage(trainingById(e.trainingId)),
      )
      .flatMap((e) =>
        e.targets.map((t) => {
          const a = list(state, 'attempt', actor).find(
            (a) => a.examId === e.id && a.employeeId === t.employeeId,
          );
          return {
            id: `${e.id}:${t.employeeId}`,
            examId: e.id,
            examName: e.name,
            trainingId: e.trainingId,
            trainingName: trainingById(e.trainingId)?.name,
            startAt: e.startAt,
            endAt: e.endAt,
            passScore: e.passScore,
            employeeId: t.employeeId,
            employeeName: t.name,
            department: t.department,
            attemptId: a?.id || '',
            status:
              (a?.gradingStatus === 'pending' ? 'pending_review' : a?.status) ||
              (Date.now() >= Date.parse(e.endAt) ? 'missed' : 'not_started'),
            score: a?.score ?? null,
            autoScore: a?.autoScore ?? null,
            passed: a?.passed ?? null,
            submittedAt: a?.submittedAt || '',
          };
        }),
      );
    send({ items });
    return true;
  }
  if (section === 'reports') {
    const eligible = (training) =>
      training &&
      (training.assessmentType || 'none') === 'none' &&
      trainingStatus(training) === 'ended';
    if (method === 'GET' && !id) {
      const all = url.searchParams.get('scope') === 'all';
      send({
        items: state.hr_records
          .filter(
            (r) =>
              r.type === 'oa_training' &&
              r.tenantId === actor.tenantId &&
              eligible(r),
          )
          .flatMap((training) => {
            const people =
              all && canManage(training)
                ? parseTrainingParticipants(training.participants)
                : [member(state, actor, training)].filter(Boolean);
            return people
              .filter((p) => p.employeeId)
              .map((p) => {
                const report = list(state, 'report', actor).find(
                  (r) =>
                    r.trainingId === training.id &&
                    r.employeeId === p.employeeId,
                );
                return {
                  id: `${training.id}:${p.employeeId}`,
                  trainingId: training.id,
                  trainingName: training.name,
                  employeeId: p.employeeId,
                  employeeName: p.name,
                  department: p.department,
                  archived: training.status === 'completed',
                  revision: report?.revision || 0,
                  files: report?.files || [],
                  canEdit: !!ownEmployee(state, actor, p.employeeId),
                };
              });
          }),
      });
      return true;
    }
    const training = trainingById(id),
      employeeId = operation;
    if (!eligible(training)) fail(404, '培训报告不存在');
    const participant = parseTrainingParticipants(training.participants).find(
      (p) => p.employeeId === employeeId,
    );
    if (!participant) fail(404, '参训人员不存在');
    const self = !!ownEmployee(state, actor, employeeId);
    if (!self && !canManage(training)) fail(404, '培训报告不存在');
    const report = list(state, 'report', actor).find(
      (r) => r.trainingId === id && r.employeeId === employeeId,
    );
    if (method === 'GET' && route[3] === 'files' && route[4]) {
      const file = state.attachments.find(
        (a) =>
          a.trainingReportId === report?.id &&
          a.id === route[4] &&
          a.tenantId === actor.tenantId,
      );
      if (!file) fail(404, '文件不存在');
      send({ ...trainingMaterialMetadata(file), data: attachmentData(file) });
      return true;
    }
    if (method === 'PUT' && !route[3]) {
      if (!self) fail(403, '只能维护自己的培训报告');
      if (body.revision !== (report?.revision || 0))
        fail(409, '报告已更新，请刷新后重试');
      if (!Array.isArray(body.materials)) fail(400, '报告附件格式无效');
      const reportId = report?.id || nextId(),
        existing = state.attachments.filter(
          (a) => a.trainingReportId === reportId,
        ),
        ids = new Set(),
        fileIds = new Set();
      const files = body.materials.map((item) => {
        if (
          !item ||
          typeof item !== 'object' ||
          Object.keys(item).some((k) => !['id', 'uploadId'].includes(k)) ||
          !!item.id === !!item.uploadId
        )
          fail(400, '报告附件参数无效');
        const file = item.id
          ? existing.find((a) => a.id === item.id)
          : {
              ...uploadedMaterial(item.uploadId, actor),
              id: nextId(),
              tenantId: actor.tenantId,
              trainingReportId: reportId,
              uploadedAt: new Date().toISOString(),
            };
        if (!file) fail(404, '报告附件不存在');
        if (
          TRAINING_MATERIAL_TYPES[file.name.split('.').pop().toLowerCase()] !==
          file.mimeType
        )
          fail(400, '报告附件类型不支持');
        if (ids.has(file.id) || fileIds.has(file.fileId))
          fail(400, '报告附件重复');
        ids.add(file.id);
        fileIds.add(file.fileId);
        return file;
      });
      const removed = existing.filter((a) => !ids.has(a.id));
      const row = {
        id: reportId,
        type: type.report,
        tenantId: actor.tenantId,
        ownerId: actor.id,
        trainingId: id,
        employeeId,
        files: files.map(trainingMaterialMetadata),
        revision: (report?.revision || 0) + 1,
        updatedAt: new Date().toISOString(),
      };
      store.transaction(() => {
        store.put('hr_records', row);
        for (const file of files) store.put('attachments', file);
        for (const file of removed) store.remove('attachments', file.id);
        store.audit(actor, '维护培训学习报告', row.id, `${files.length}个附件`);
      });
      const bound = new Set(store.load().attachments.map((a) => a.fileId));
      for (const file of removed)
        if (!bound.has(file.fileId)) {
          try {
            removeMaterialFile(file.fileId);
          } catch {
            /* prune later */
          }
        }
      send({ revision: row.revision });
      return true;
    }
  }
  fail(405, '不支持的操作');
}

export function migrateTrainingAssessment(store) {
  if (
    store.db
      .prepare('SELECT id FROM module_migrations WHERE id=?')
      .get('training-assessment-v1')
  )
    return;
  store.transaction(() => {
    for (const role of store.load().roles) {
      const policy = role.policies?.oa_training;
      if (!policy || policy.fields?.assessmentType) continue;
      store.put('roles', {
        ...role,
        policies: {
          ...role.policies,
          oa_training: {
            ...policy,
            fields: {
              ...policy.fields,
              assessmentType: {
                ...(policy.fields?.objective || {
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
      .run('training-assessment-v1');
  });
}
