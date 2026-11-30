import { describe, expect, test } from 'vitest';
import {
  resultStatus,
  summarizeExams,
  type ExamResult,
} from './exam-results-model';
const now = Date.parse('2026-11-28T12:00:00+08:00');
const base: ExamResult = {
  id: 'person',
  examId: 'exam',
  examName: '同名考试',
  trainingId: 'training',
  trainingName: '培训',
  startAt: '2026-11-28T09:00:00+08:00',
  endAt: '2026-11-28T11:00:00+08:00',
  passScore: 60,
  employeeId: 'employee',
  employeeName: '员工',
  department: '部门',
  attemptId: '',
  status: 'not_started',
  score: null,
  autoScore: null,
  passed: null,
  submittedAt: '',
};
describe('exam results summaries', () => {
  test('counts submitted and pending separately; excludes ungraded and absent people from averages and pass rates', () => {
    const rows: ExamResult[] = [
      { ...base, id: '1', status: 'submitted', score: 80, passed: true },
      { ...base, id: '2', status: 'submitted', score: 0, passed: false },
      { ...base, id: '3', status: 'pending_review', autoScore: 50 },
      { ...base, id: '4', status: 'missed' },
      base,
    ];
    expect(summarizeExams(rows, now)[0]).toMatchObject({
      total: 5,
      submitted: 3,
      graded: 2,
      pending: 1,
      missed: 2,
      passed: 1,
      average: 40,
      passRate: 50,
      completion: 60,
    });
  });
  test('uses stable exam ids instead of names; no graded answers has no score or pass rate', () => {
    const groups = summarizeExams(
      [base, { ...base, id: '2', examId: 'another' }],
      now,
    );
    expect(groups).toHaveLength(2);
    expect(groups.every((g) => g.average === null && g.passRate === null)).toBe(
      true,
    );
    expect(summarizeExams([], now)).toEqual([]);
  });
  test('distinguishes future exams, available exams and missed exams at their boundaries', () => {
    expect(resultStatus(base, Date.parse(base.startAt) - 1)).toBe('waiting');
    expect(resultStatus(base, Date.parse(base.startAt))).toBe('not_started');
    expect(resultStatus(base, Date.parse(base.endAt))).toBe('missed');
    expect(resultStatus({ ...base, status: 'pending_review' }, now)).toBe(
      'pending_review',
    );
  });
});
