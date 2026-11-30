export type ResultStatus =
  | 'waiting'
  | 'not_started'
  | 'answering'
  | 'pending_review'
  | 'submitted'
  | 'missed';
export interface ExamResult {
  id: string;
  examId: string;
  examName: string;
  trainingId: string;
  trainingName: string;
  startAt: string;
  endAt: string;
  passScore: number;
  employeeId: string;
  employeeName: string;
  department: string;
  attemptId: string;
  status: ResultStatus;
  score: number | null;
  autoScore: number | null;
  passed: boolean | null;
  submittedAt: string;
}
export const resultLabels: Record<ResultStatus, string> = {
  waiting: '未开始',
  not_started: '待答卷',
  answering: '答题中',
  pending_review: '待阅卷',
  submitted: '已评分',
  missed: '缺考',
};
export const phaseLabels = {
  waiting: '未开始',
  ongoing: '考试中',
  ended: '已结束',
};
export function examPhase(
  row: Pick<ExamResult, 'startAt' | 'endAt'>,
  now = Date.now(),
): keyof typeof phaseLabels {
  return now < Date.parse(row.startAt)
    ? 'waiting'
    : now >= Date.parse(row.endAt)
      ? 'ended'
      : 'ongoing';
}
export function resultStatus(row: ExamResult, now = Date.now()): ResultStatus {
  if (row.status !== 'not_started') return row.status;
  const phase = examPhase(row, now);
  return phase === 'waiting'
    ? 'waiting'
    : phase === 'ended'
      ? 'missed'
      : 'not_started';
}
export function summarizeExams(rows: ExamResult[], now = Date.now()) {
  const groups = new Map<string, ExamResult[]>();
  for (const row of rows) {
    const group = groups.get(row.examId) || [];
    group.push(row);
    groups.set(row.examId, group);
  }
  return [...groups.values()]
    .map((members) => {
      const first = members[0]!;
      const graded = members.filter(
        (r) => r.status === 'submitted' && r.score !== null,
      );
      const submitted = members.filter((r) =>
        ['submitted', 'pending_review'].includes(r.status),
      ).length;
      const passed = graded.filter((r) => r.passed === true).length;
      return {
        id: first.examId,
        examName: first.examName,
        trainingName: first.trainingName,
        startAt: first.startAt,
        endAt: first.endAt,
        passScore: first.passScore,
        phase: examPhase(first, now),
        total: members.length,
        submitted,
        graded: graded.length,
        passed,
        pending: members.filter((r) => r.status === 'pending_review').length,
        missed: members.filter((r) => resultStatus(r, now) === 'missed').length,
        answering: members.filter((r) => r.status === 'answering').length,
        waiting: members.filter((r) =>
          ['waiting', 'not_started'].includes(resultStatus(r, now)),
        ).length,
        completion: Math.round((submitted / members.length) * 100),
        average: graded.length
          ? Math.round(
              (graded.reduce((n, r) => n + r.score!, 0) / graded.length) * 10,
            ) / 10
          : null,
        passRate: graded.length
          ? Math.round((passed / graded.length) * 1000) / 10
          : null,
      };
    })
    .sort(
      (a, b) =>
        Date.parse(b.startAt) - Date.parse(a.startAt) ||
        a.examName.localeCompare(b.examName, 'zh-CN'),
    );
}
export type ExamSummary = ReturnType<typeof summarizeExams>[number];
