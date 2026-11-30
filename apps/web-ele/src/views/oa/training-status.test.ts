import { describe, expect, it } from 'vitest';
import {
  trainingStatus,
  matchesTrainingStatus,
  isTrainingArchived,
} from './training-status';

describe('training time and archive status', () => {
  it('cancelled training never becomes ongoing or ended as time advances', () => {
    const cancelled = {status:'cancelled',startAt:'2026-01-01T09:00:00+08:00',endAt:'2026-01-01T10:00:00+08:00'};
    expect(trainingStatus(cancelled,Date.parse('2027-01-01'))).toBe('cancelled');
    expect(matchesTrainingStatus('cancelled','planned')).toBe(false);
  });
  const row = {
    status: 'planned',
    startAt: '2026-11-28T09:00:00+08:00',
    endAt: '2026-11-28T10:00:00+08:00',
  };
  const start = Date.parse(row.startAt),
    end = Date.parse(row.endAt);
  it('changes automatically at both time boundaries, independent of legacy ongoing status', () => {
    expect(trainingStatus(row, start - 1)).toBe('planned');
    expect(trainingStatus(row, start)).toBe('ongoing');
    expect(trainingStatus(row, end - 1)).toBe('ongoing');
    expect(trainingStatus(row, end)).toBe('ended');
    expect(trainingStatus({ ...row, status: 'ongoing' }, start - 1)).toBe(
      'planned',
    );
    expect(trainingStatus({ ...row, status: 'ongoing' }, end + 1)).toBe(
      'ended',
    );
  });
  it('keeps archived records locked regardless of date and preserves permission-filtered status', () => {
    expect(trainingStatus({ ...row, status: 'completed' }, start - 1)).toBe(
      'ended',
    );
    expect(
      trainingStatus({ ...row, status: 'ended', _archived: true }, end + 1),
    ).toBe('ended');
    expect(isTrainingArchived({ status: 'ended', _archived: true })).toBe(true);
    expect(isTrainingArchived({ status: 'ended', _archived: false })).toBe(
      false,
    );
    expect(trainingStatus({ status: 'ended' }, start)).toBe('ended');
    expect(trainingStatus({ ...row, status: undefined }, end)).toBe('');
  });
  it('honors an actual early start while keeping the scheduled end', () => {
    const early = {
      ...row,
      _actualStartedAt: new Date(start - 3600_000).toISOString(),
    };
    expect(trainingStatus(early, start - 1800_000)).toBe('ongoing');
    expect(trainingStatus(early, end)).toBe('ended');
  });
  it('archive filters partition only ended training, while time states partition all records', () => {
    for (const state of ['planned', 'ongoing', '']) {
      expect(matchesTrainingStatus(state, 'unarchived')).toBe(false);
      expect(matchesTrainingStatus(state, 'archived', true)).toBe(false);
    }
    expect(matchesTrainingStatus('ended', 'unarchived', false)).toBe(true);
    expect(matchesTrainingStatus('ended', 'unarchived', true)).toBe(false);
    expect(matchesTrainingStatus('ended', 'archived', true)).toBe(true);
    expect(matchesTrainingStatus('ended', 'archived', false)).toBe(false);
    expect(matchesTrainingStatus('ended', 'ended')).toBe(true);
    expect(matchesTrainingStatus('archived', 'ended')).toBe(false);
    const records = [
      { status: 'planned' },
      { status: 'ongoing' },
      { status: 'ended', _archived: false },
      { status: 'ended', _archived: true },
    ];
    const count = (filter: string) =>
      records.filter((r) =>
        matchesTrainingStatus(r.status, filter, isTrainingArchived(r)),
      ).length;
    expect(count('planned') + count('ongoing') + count('ended')).toBe(
      count(''),
    );
    expect(count('archived') + count('unarchived')).toBe(count('ended'));
  });
});
