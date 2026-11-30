import { computed, effectScope, nextTick, ref } from 'vue';
import { expect, test } from 'vitest';
import { useFilterDraft } from './useFilterDraft';
import { createLatestRequest } from './latest-request';
import { peopleOfficeStatusType } from './status';

test('draft filters do not alter results until query, and reset discards unsent edits', async () => {
  const scope = effectScope();
  const query = ref(''), status = ref(''), range = ref(['2026-11-01', '2026-11-30']);
  const result = scope.run(() => {
    const filters = useFilterDraft({ query, status, range });
    const visible = computed(() => ['张伟', '李强'].filter(n => n.includes(query.value)));
    return { ...filters, visible };
  })!;
  try {
    result.draft.query = '张'; result.draft.status = 'active';
    result.draft.range[0] = '2026-10-01';
    expect(result.visible.value).toHaveLength(2);
    expect(range.value[0]).toBe('2026-11-01');
    result.apply(); await nextTick();
    expect(result.visible.value).toEqual(['张伟']);
    expect(status.value).toBe('active');
    query.value = ''; status.value = ''; result.reset(); await nextTick();
    expect(result.visible.value).toHaveLength(2);
    result.draft.query = '未提交'; result.reset();
    expect(result.draft.query).toBe('');
    query.value = '李'; await nextTick();
    expect(result.draft.query).toBe('李');
  } finally { scope.stop(); }
});

test('non-office consumers retain immediate filter bindings without recursive object updates', async () => {
  const scope = effectScope(), query = ref(''), fields = ref({ stage: '' });
  const filters = scope.run(() => useFilterDraft({ query, fields }, false))!;
  filters.draft.query = '客户';
  filters.draft.fields.stage = 'active';
  await nextTick();
  expect(query.value).toBe('客户');
  expect(fields.value.stage).toBe('active');
  const original = fields.value;
  filters.apply(); filters.reset(); await nextTick();
  expect(fields.value).toBe(original);
  scope.stop();
});

test('a slower old request cannot overwrite newer data or clear its loading state', async () => {
  const requests = createLatestRequest();
  let value = '', loading = false;
  const pending: (() => void)[] = [];
  const run = async (name: string) => {
    const isCurrent = requests.begin(); loading = true;
    await new Promise<void>(resolve => pending.push(resolve));
    if (isCurrent()) { value = name; loading = false; }
  };
  const first = run('旧日期'), second = run('新日期');
  pending[0]!(); await first;
  expect(loading).toBe(true); expect(value).toBe('');
  pending[1]!(); await second;
  expect(value).toBe('新日期'); expect(loading).toBe(false);
  const old = run('旧筛选'), newest = run('新筛选');
  pending[3]!(); await newest; pending[2]!(); await old;
  expect(value).toBe('新筛选');
  const current = requests.begin(); requests.invalidate();
  expect(current()).toBe(false);
});

test('shared status colors distinguish pending, processing, success and failure', () => {
  expect(peopleOfficeStatusType('reviewing')).toBe('warning');
  expect(peopleOfficeStatusType('pending')).toBe('warning');
  expect(peopleOfficeStatusType('processing')).toBe('primary');
  expect(peopleOfficeStatusType('completed')).toBe('success');
  expect(peopleOfficeStatusType('failed')).toBe('danger');
  expect(peopleOfficeStatusType('draft')).toBe('info');
});
