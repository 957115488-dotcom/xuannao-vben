import { describe, expect, it } from 'vitest';
import {
  formatTrainingDuration,
  trainingDuration,
  trainingEndAt,
} from './training-time';

describe('training schedule', () => {
  it('calculates same-day and overnight durations without assuming working hours', () => {
    expect(
      trainingDuration(
        '2026-12-05T09:00:00+08:00',
        '2026-12-05T10:30:00+08:00',
      ),
    ).toBe(90 * 60_000);
    expect(formatTrainingDuration(90 * 60_000)).toBe('1 小时 30 分钟');
    expect(
      formatTrainingDuration(
        trainingDuration(
          '2026-12-31T09:00:00+08:00',
          '2027-01-01T11:00:00+08:00',
        )!,
      ),
    ).toBe('26 小时');
  });
  it('rejects missing, invalid, reversed and zero-length schedules', () => {
    for (const [start, end] of [
      ['', ''],
      ['invalid', '2026-12-05'],
      ['2026-12-05', '2026-12-04'],
      ['2026-12-05', '2026-12-05'],
    ])
      expect(trainingDuration(start!, end!)).toBeNull();
    expect(trainingEndAt('', 60_000)).toBe('');
  });
  it('preserves duration when moving a start date and computes exact end instants', () => {
    const start = '2026-12-31T23:30:00+08:00';
    expect(trainingEndAt(start, 90 * 60_000)).toBe('2026-12-31T17:00:00.000Z');
    expect(trainingDuration(start, trainingEndAt(start, 90 * 60_000))).toBe(
      90 * 60_000,
    );
    expect(formatTrainingDuration(90_000)).toBe('1 分钟 30 秒');
  });
});
