type TrainingTiming = {
  [key: string]: unknown;
  status?: string;
  startAt?: string;
  endAt?: string;
  _archived?: boolean;
  _actualStartedAt?: string;
};

export function isTrainingArchived(row: TrainingTiming): boolean {
  return (
    row._archived === true ||
    row.status === 'completed' ||
    row.status === 'archived'
  );
}

export function trainingStatus(row: TrainingTiming, now = Date.now()): string {
  if (row.status === 'cancelled') return 'cancelled';
  if (isTrainingArchived(row)) return 'ended';
  if (!row.status) return '';
  const start = Date.parse(row._actualStartedAt || row.startAt || ''),
    end = Date.parse(row.endAt || '');
  // Preserve the server status when date fields are hidden by permissions.
  if (!Number.isFinite(start) || !Number.isFinite(end)) return row.status;
  return now >= end ? 'ended' : now >= start ? 'ongoing' : 'planned';
}

export function matchesTrainingStatus(
  actual: string,
  filter: string,
  archived = false,
): boolean {
  return (
    !filter ||
    (filter === 'unarchived' || filter === 'archived'
      ? actual === 'ended' && archived === (filter === 'archived')
      : actual === filter)
  );
}
