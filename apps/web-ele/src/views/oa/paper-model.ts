export type QuestionKind =
  | 'single'
  | 'multiple'
  | 'boolean'
  | 'blank'
  | 'short';
export interface PaperQuestion {
  id: string;
  kind: QuestionKind;
  title: string;
  points: number;
  options: { id: string; text: string }[];
  answers: string[];
}
export const kindNames: Record<QuestionKind, string> = {
  single: '单选题',
  multiple: '多选题',
  boolean: '判断题',
  blank: '填空题',
  short: '简答题',
};
export function newQuestion(
  kind: QuestionKind = 'single',
  points = 10,
): PaperQuestion {
  return {
    id: crypto.randomUUID(),
    kind,
    title: '',
    points,
    answers: [],
    options: ['blank', 'short'].includes(kind)
      ? []
      : kind === 'boolean'
        ? [
            { id: 'true', text: '正确' },
            { id: 'false', text: '错误' },
          ]
        : ['A', 'B', 'C', 'D'].map((id) => ({ id, text: '' })),
  };
}
export function questionErrors(q: PaperQuestion): string[] {
  const errors: string[] = [];
  if (!Object.hasOwn(kindNames, q.kind)) errors.push('请选择有效题型');
  if (!q.title.trim()) errors.push('请填写题干');
  if (q.title.length > 4000) errors.push('题干不能超过 4000 字');
  if (!Number.isInteger(q.points) || q.points < 1 || q.points > 100)
    errors.push('分值需为 1～100 的整数');
  if (q.kind === 'blank' || q.kind === 'short') {
    const max = q.kind === 'blank' ? 200 : 4000;
    if (!q.answers.length || q.answers.some((a) => !a.trim() || a.length > max))
      errors.push(
        `请填写${q.kind === 'blank' ? '标准' : '参考'}答案（每项不超过${max}字）`,
      );
    if (q.answers.length > (q.kind === 'blank' ? 10 : 1))
      errors.push('标准答案数量超出限制');
    return errors;
  }
  if (q.options.length < 2 || q.options.length > 10)
    errors.push('每题需要 2～10 个选项');
  if (q.options.some((o) => !o.text.trim() || o.text.length > 1000))
    errors.push('请填写全部选项，每项不超过 1000 字');
  if (q.kind === 'boolean' && q.options.length !== 2)
    errors.push('判断题只允许正确、错误两个选项');
  if (
    !q.answers.length ||
    q.answers.some((a) => !q.options.some((o) => o.id === a))
  )
    errors.push('请选择有效的正确答案');
  if (new Set(q.answers).size !== q.answers.length)
    errors.push('正确答案不能重复');
  if (q.kind === 'multiple' && q.answers.length < 2)
    errors.push('多选题至少选择两个正确答案');
  if (q.kind !== 'multiple' && q.answers.length > 1)
    errors.push('单选题和判断题只能选择一个正确答案');
  return errors;
}
