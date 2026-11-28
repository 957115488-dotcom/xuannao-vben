import type {
  OaAttendanceDay,
  OaAttendanceEmployee,
  OaAttendanceOverview,
  OaRow,
} from '#/api/oa';

interface DayAccumulator {
  day: OaAttendanceDay;
  employeeIds: Set<string>;
  checkIns: Map<string, string>;
}

const LATE_THRESHOLD_SECONDS = 9 * 3600 + 30 * 60;

function secondsInShanghai(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: string) =>
    Number(parts.find((item) => item.type === type)?.value);
  const hour = part('hour');
  const minute = part('minute');
  const second = part('second');
  if (![hour, minute, second].every((value) => Number.isFinite(value)))
    return null;
  return hour * 3600 + minute * 60 + second;
}

export function isLateCheckIn(value: string) {
  const seconds = secondsInShanghai(value);
  return seconds !== null && seconds > LATE_THRESHOLD_SECONDS;
}

function isEarlierTimestamp(value: string, previous?: string) {
  const current = Date.parse(value);
  if (!Number.isFinite(current)) return false;
  if (!previous) return true;
  const prior = Date.parse(previous);
  return !Number.isFinite(prior) || current < prior;
}

function isLaterTimestamp(value: string, previous?: string) {
  const current = Date.parse(value);
  if (!Number.isFinite(current)) return false;
  if (!previous) return true;
  const prior = Date.parse(previous);
  return !Number.isFinite(prior) || current > prior;
}

export function attendanceWorkedMs(row: OaRow): number {
  const checkIn = typeof row.checkIn === 'string' ? row.checkIn : '';
  const checkOut = typeof row.checkOut === 'string' ? row.checkOut : '';
  if (!checkIn || !checkOut) return 0;
  const duration = Date.parse(checkOut) - Date.parse(checkIn);
  return Number.isFinite(duration) ? Math.max(0, duration) : 0;
}

export function withAttendanceWorkedMs(row: OaRow): OaRow {
  if (!Object.hasOwn(row, 'checkIn') || !Object.hasOwn(row, 'checkOut'))
    return row;
  return { ...row, workedMs: attendanceWorkedMs(row) };
}

export function buildAttendanceOverview(
  rows: OaRow[],
  startDate: string,
  endDate: string,
  ownerId = '',
): OaAttendanceOverview {
  const employeeMap = new Map<string, OaAttendanceEmployee>();
  for (const row of rows) {
    const rowOwnerId = typeof row.ownerId === 'string' ? row.ownerId : '';
    if (!rowOwnerId || employeeMap.has(rowOwnerId)) continue;
    employeeMap.set(rowOwnerId, {
      ownerId: rowOwnerId,
      name: typeof row.name === 'string' && row.name ? row.name : '员工',
      deptId: typeof row.deptId === 'string' ? row.deptId : '',
    });
  }

  const days = new Map<string, DayAccumulator>();
  const employeeIds = new Set<string>();
  let totalWorkedMs = 0;
  let openCount = 0;
  let recordCount = 0;
  const scopedRows = ownerId
    ? rows.filter((row) => row.ownerId === ownerId)
    : rows;

  for (const row of scopedRows) {
    const workDate = typeof row.workDate === 'string' ? row.workDate : '';
    if (!workDate) continue;
    const checkInVisible = Object.hasOwn(row, 'checkIn');
    const checkOutVisible = Object.hasOwn(row, 'checkOut');
    const checkIn =
      checkInVisible && typeof row.checkIn === 'string' ? row.checkIn : '';
    const checkOut =
      checkOutVisible && typeof row.checkOut === 'string' ? row.checkOut : '';
    const open = checkInVisible && checkOutVisible && !!checkIn && !checkOut;
    const workedMs =
      typeof row.workedMs === 'number' && Number.isFinite(row.workedMs)
        ? row.workedMs
        : attendanceWorkedMs(row);
    const rowOwnerId = typeof row.ownerId === 'string' ? row.ownerId : '';
    const employeeKey = rowOwnerId || row.id;
    let entry = days.get(workDate);
    if (!entry) {
      entry = {
        day: {
          workDate,
          employeeCount: 0,
          checkedInCount: 0,
          lateCount: 0,
          recordCount: 0,
          workedMs: 0,
          openCount: 0,
          firstCheckIn: '',
          lastCheckOut: '',
        },
        employeeIds: new Set(),
        checkIns: new Map(),
      };
      days.set(workDate, entry);
    }
    entry.employeeIds.add(employeeKey);
    if (checkIn) {
      const previousCheckIn = entry.checkIns.get(employeeKey);
      if (isEarlierTimestamp(checkIn, previousCheckIn))
        entry.checkIns.set(employeeKey, checkIn);
    }
    entry.day.recordCount += 1;
    entry.day.workedMs += workedMs;
    if (open) entry.day.openCount += 1;
    if (
      checkIn &&
      isEarlierTimestamp(checkIn, entry.day.firstCheckIn)
    )
      entry.day.firstCheckIn = checkIn;
    if (
      checkOut &&
      isLaterTimestamp(checkOut, entry.day.lastCheckOut)
    )
      entry.day.lastCheckOut = checkOut;
    employeeIds.add(employeeKey);
    recordCount += 1;
    totalWorkedMs += workedMs;
    if (open) openCount += 1;
  }

  return {
    startDate,
    endDate,
    employees: [...employeeMap.values()].toSorted((a, b) =>
      a.name.localeCompare(b.name, 'zh-CN'),
    ),
    days: [...days.values()]
      .map(({ checkIns, day, employeeIds: ids }) => ({
        ...day,
        employeeCount: ids.size,
        checkedInCount: checkIns.size,
        lateCount: [...checkIns.values()].filter((value) =>
          isLateCheckIn(value),
        ).length,
      }))
      .toSorted((a, b) => a.workDate.localeCompare(b.workDate)),
    summary: {
      attendedDays: days.size,
      employeeCount: employeeIds.size,
      recordCount,
      totalWorkedMs,
      openCount,
    },
  };
}
