export function trainingDuration(start: string, end: string): number | null {
  if (!start || !end) return null;
  const duration = Date.parse(end) - Date.parse(start);
  return Number.isFinite(duration) && duration > 0 ? duration : null;
}

export function formatTrainingDuration(duration: number): string {
  const seconds = Math.max(1, Math.round(duration / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [
    hours && `${hours} 小时`,
    minutes && `${minutes} 分钟`,
    remainder && `${remainder} 秒`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function trainingEndAt(start: string, duration: number): string {
  const timestamp = Date.parse(start);
  return Number.isFinite(timestamp) && Number.isFinite(duration) && duration > 0
    ? new Date(timestamp + duration).toISOString()
    : '';
}
