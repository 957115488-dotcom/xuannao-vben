import { test, expect } from 'vitest';
import { sortTableRows } from './context';
test('sort numeric values, displayed names and dates, put missing values last, and restore original order', () => {
  const rows = [
    { id: 1, score: 10, dept: 'a' },
    { id: 2, score: 2, dept: 'z' },
    { id: 3, score: null },
  ];
  const field = { id: 'score', keys: ['score'] };
  expect(sortTableRows(rows, field, 'asc').map((r) => r.id)).toEqual([2, 1, 3]);
  expect(sortTableRows(rows, field, 'desc').map((r) => r.id)).toEqual([
    1, 2, 3,
  ]);
  expect(sortTableRows(rows, field, null)).toBe(rows);
  expect(
    sortTableRows(
      rows,
      { id: 'dept', keys: ['dept'], labels: { a: '研发中心', z: '财务中心' } },
      'asc',
    ).map((r) => r.id),
  ).toEqual([2, 1, 3]);
  expect(
    sortTableRows(
      [{ at: '2026-01-01T02:00:00+08:00' }, { at: '2025-12-31T19:00:00Z' }],
      { id: 'at', keys: ['at'] },
      'asc',
    )[0]?.at,
  ).toBe('2026-01-01T02:00:00+08:00');
  expect(
    sortTableRows(
      rows,
      { id: 'score', keys: [], value: (r) => r.score },
      'asc',
    ).map((r) => r.id),
  ).toEqual([2, 1, 3]);
});
