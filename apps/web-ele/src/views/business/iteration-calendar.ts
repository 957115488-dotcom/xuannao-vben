const DAY = 86_400_000;

/** Date-only arithmetic in UTC avoids DST and browser timezone shifts. */
export function calendarDay(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) return;
  return timestamp / DAY;
}
export const calendarDate = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
export const monday = (day: number) => day - (new Date(day * DAY).getUTCDay() + 6) % 7;
export function isoWeek(day: number) {
  const thursday = monday(day) + 3;
  const year = new Date(thursday * DAY).getUTCFullYear();
  const first = monday(calendarDay(`${year}-01-04`)!);
  return {year, week: Math.floor((monday(day) - first) / 7) + 1};
}
export function iterationPeriod(row: {startDate?: unknown; dueDate?: unknown; [key:string]:unknown}) {
  const start = calendarDay(row.startDate), end = calendarDay(row.dueDate);
  return start === undefined || end === undefined || end < start ? undefined : {start, end};
}
export function calendarSpan(row: {startDate?: unknown; dueDate?: unknown; [key:string]:unknown}, windowStart: number, days: number) {
  const period = iterationPeriod(row);
  if (!period || days <= 0 || period.end < windowStart || period.start >= windowStart + days) return;
  const start = Math.max(period.start, windowStart), end = Math.min(period.end + 1, windowStart + days);
  return {
    left: (start - windowStart) / days * 100,
    width: (end - start) / days * 100,
    before: period.start < windowStart,
    after: period.end >= windowStart + days,
    days: period.end - period.start + 1,
  };
}

/** Reuse the first available lane so consecutive iterations share calendar space. */
export function calendarLayout<T extends {id: string; startDate?: unknown; dueDate?: unknown; [key:string]:unknown}>(rows: T[], windowStart: number, days: number) {
  const periods = rows.flatMap(row => {
    const period = iterationPeriod(row), span = calendarSpan(row, windowStart, days);
    return period && span ? [{row, period, span}] : [];
  }).sort((a,b) => a.period.start-b.period.start || a.period.end-b.period.end || a.row.id.localeCompare(b.row.id));
  const laneEnds: number[] = [];
  return periods.map(item => {
    let lane = laneEnds.findIndex(end => end < item.period.start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = item.period.end;
    return {...item, lane};
  });
}
