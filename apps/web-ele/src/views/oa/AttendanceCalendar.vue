<script setup lang="ts">
import { computed } from 'vue';
import { ElButton } from 'element-plus';

import type { OaAttendanceDay } from '#/api/oa';

const props = withDefaults(
  defineProps<{
    month: string;
    days: OaAttendanceDay[];
    today: string;
    selectedDate?: string;
    rangeStart?: string;
    rangeEnd?: string;
    hasEmployee?: boolean;
    expectedCount?: number;
    loading?: boolean;
  }>(),
  {
    selectedDate: '',
    rangeStart: '',
    rangeEnd: '',
    hasEmployee: false,
    expectedCount: 0,
    loading: false,
  },
);
const emit = defineEmits<{
  select: [workDate: string];
  'update:month': [month: string];
}>();

const weekDays = ['一', '二', '三', '四', '五', '六', '日'];
const dayMap = computed(
  () => new Map(props.days.map((day) => [day.workDate, day])),
);
const monthParts = computed(() => {
  const [year, month] = props.month.split('-').map(Number);
  return { year: year || 0, month: month || 1 };
});
const monthLabel = computed(() =>
  props.month
    ? `${monthParts.value.year} 年 ${monthParts.value.month} 月`
    : '考勤日历',
);

interface CalendarCell {
  key: string;
  workDate: string;
  day: number;
  currentMonth: boolean;
  weekend: boolean;
}

function formatDate(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
function shiftMonth(year: number, month: number, offset: number, day: number) {
  const date = new Date(year, month - 1 + offset, day);
  return formatDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}
function isWeekend(workDate: string) {
  const [year = 0, month = 1, day = 1] = workDate.split('-').map(Number);
  const weekday = new Date(year, month - 1, day).getDay();
  return weekday === 0 || weekday === 6;
}
function cell(
  workDate: string,
  day: number,
  currentMonth: boolean,
): CalendarCell {
  return {
    key: workDate,
    workDate,
    day,
    currentMonth,
    weekend: isWeekend(workDate),
  };
}
const cells = computed<CalendarCell[]>(() => {
  const { year, month } = monthParts.value;
  if (!year || !month) return [];
  const startOffset = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const previousMonthDays = new Date(year, month - 1, 0).getDate();
  const result: CalendarCell[] = [];
  for (let index = 0; index < startOffset; index++) {
    const day = previousMonthDays - startOffset + index + 1;
    result.push(cell(shiftMonth(year, month, -1, day), day, false));
  }
  for (let day = 1; day <= daysInMonth; day++) {
    result.push(cell(formatDate(year, month, day), day, true));
  }
  let nextDay = 1;
  while (result.length % 7 !== 0) {
    result.push(cell(shiftMonth(year, month, 1, nextDay), nextDay, false));
    nextDay += 1;
  }
  return result;
});

function summaryFor(workDate: string) {
  return dayMap.value.get(workDate);
}
function inRange(workDate: string) {
  return (
    (!props.rangeStart || workDate >= props.rangeStart) &&
    (!props.rangeEnd || workDate <= props.rangeEnd)
  );
}
function formatDuration(ms: number) {
  const minutes = Math.round(ms / 60_000);
  if (!minutes) return '0 分钟';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
}
function formatTime(value: string) {
  if (!value) return '';
  return new Date(value).toLocaleTimeString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
function singleStatus(day: OaAttendanceDay) {
  if (!day.checkedInCount) return day.openCount ? '未签退' : '已打卡';
  return day.lateCount > 0 ? '迟到' : '准时签到';
}
function expectedFor(day: OaAttendanceDay) {
  return Math.max(props.expectedCount, day.employeeCount);
}
function cellPrimary(workDate: string) {
  const day = summaryFor(workDate);
  if (!day) return '';
  if (props.hasEmployee) return singleStatus(day);
  return `应签 ${expectedFor(day)}`;
}
function cellSecondary(workDate: string) {
  const day = summaryFor(workDate);
  if (!day) return '';
  if (props.hasEmployee) return `工时 ${Number((day.workedMs / 3_600_000).toFixed(1))}h`;
  return `实签 ${day.checkedInCount}`;
}
function cellTertiary(workDate: string) {
  const day = summaryFor(workDate);
  if (!day) return '';
  if (props.hasEmployee) return day.openCount ? '未签退' : '';
  return `迟到 ${day.lateCount}`;
}
function cellPrimaryWarning(workDate: string) {
  const day = summaryFor(workDate);
  return !!props.hasEmployee && !!day && day.lateCount > 0;
}
function cellTitle(workDate: string) {
  const day = summaryFor(workDate);
  if (!day) return `${workDate} 无考勤记录`;
  const details = [];
  if (props.hasEmployee) {
    if (day.firstCheckIn) details.push(`签到 ${formatTime(day.firstCheckIn)}`);
    if (day.lastCheckOut) details.push(`签退 ${formatTime(day.lastCheckOut)}`);
    details.push(singleStatus(day));
  } else {
    details.push(
      `应签到 ${expectedFor(day)} 人`,
      `实签到 ${day.checkedInCount} 人`,
      `迟到 ${day.lateCount} 人`,
      `${day.recordCount} 次打卡`,
    );
  }
  details.push(`工时 ${formatDuration(day.workedMs)}`);
  if (day.openCount) details.push(`${day.openCount} 条未签退`);
  return `${workDate} ${details.join('，')}`;
}
function moveMonth(offset: number) {
  const date = new Date(
    monthParts.value.year,
    monthParts.value.month - 1 + offset,
    1,
  );
  emit(
    'update:month',
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
  );
}
function goToday() {
  if (props.today) emit('update:month', props.today.slice(0, 7));
}
</script>

<template>
  <div class="attendance-calendar" :class="{ 'is-loading': loading }">
    <div class="calendar-head">
      <div class="calendar-title">
        <strong>{{ monthLabel }}</strong>
        <span v-if="days.some(day => day.openCount)" class="calendar-legend"><i class="calendar-dot is-open" />未签退</span>
      </div>
      <div class="calendar-nav">
        <ElButton size="small" class="month-arrow" aria-label="上月" title="上月" :disabled="!month" @click="moveMonth(-1)"
          >‹</ElButton
        >
        <ElButton size="small" :disabled="!month" @click="goToday"
          >今天</ElButton
        >
        <ElButton size="small" class="month-arrow" aria-label="下月" title="下月" :disabled="!month" @click="moveMonth(1)"
          >›</ElButton
        >
      </div>
    </div>
    <div class="calendar-weekdays">
      <span
        v-for="day in weekDays"
        :key="day"
        :class="{ weekend: day === '六' || day === '日' }"
        >{{ day }}</span
      >
    </div>
    <div class="calendar-grid" role="group" aria-label="选择考勤日期">
      <button
        v-for="item in cells"
        :key="item.key"
        type="button"
        class="calendar-cell"
        :class="{
          outside: !item.currentMonth,
          weekend: item.weekend,
          today: item.workDate === today,
          selected: item.workDate === selectedDate,
          'has-record': summaryFor(item.workDate),
          'has-open': summaryFor(item.workDate)?.openCount,
          'out-of-range': !inRange(item.workDate),
        }"
        :disabled="!item.currentMonth || !inRange(item.workDate)"
        :title="cellTitle(item.workDate)"
        :aria-label="cellTitle(item.workDate)"
        :aria-pressed="item.workDate === selectedDate"
        :aria-current="item.workDate === today ? 'date' : undefined"
        @click="emit('select', item.workDate)"
      >
        <span class="calendar-day-line">
          <span class="calendar-day">{{ item.day }}</span>
          <span class="calendar-markers" aria-hidden="true">
            <i v-if="summaryFor(item.workDate)?.openCount" class="calendar-dot is-open" />
          </span>
        </span>
        <template v-if="item.currentMonth && summaryFor(item.workDate)">
          <div v-if="!hasEmployee" class="calendar-metrics">
            <span class="calendar-metric"><span>应签</span><strong>{{ expectedFor(summaryFor(item.workDate)!) }}</strong></span>
            <span class="calendar-metric"><span>实签</span><strong>{{ summaryFor(item.workDate)!.checkedInCount }}</strong></span>
            <span class="calendar-metric" :class="{ 'is-late': summaryFor(item.workDate)!.lateCount > 0 }"><span>迟到</span><strong>{{ summaryFor(item.workDate)!.lateCount }}</strong></span>
          </div>
          <template v-else>
          <span
            class="calendar-primary"
            :class="{ warning: cellPrimaryWarning(item.workDate) }"
            >{{ cellPrimary(item.workDate) }}</span
          >
          <span class="calendar-secondary">{{ cellSecondary(item.workDate) }}</span>
          <span v-if="cellTertiary(item.workDate)" class="calendar-tertiary" :class="{ warning: summaryFor(item.workDate)?.lateCount }">{{ cellTertiary(item.workDate) }}</span>
          </template>
        </template>
      </button>
    </div>
  </div>
</template>

<style scoped>
.attendance-calendar {
  padding: 8px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  transition: opacity 0.2s;
}

.attendance-calendar.is-loading {
  pointer-events: none;
  opacity: 0.55;
}

.calendar-head {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.calendar-head strong {
  font-size: 14px;
}
.calendar-title { display: flex; align-items: center; gap: 8px; }

.calendar-nav {
  display: flex;
  gap: 4px;
}
.calendar-nav .el-button + .el-button { margin-left: 0; }
.calendar-nav .month-arrow { width: 24px; padding: 0; font-size: 20px; }

.calendar-weekdays,
.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.calendar-weekdays span {
  padding: 3px 0;
  color: var(--el-text-color-secondary);
  font-size: 11px;
  text-align: center;
}

.calendar-weekdays .weekend {
  color: var(--el-text-color-secondary);
}

.calendar-grid {
  grid-auto-rows: minmax(56px, 1fr);
  border-top: 1px solid var(--el-border-color-extra-light);
  border-left: 1px solid var(--el-border-color-extra-light);
  border-radius: 6px;
  overflow: hidden;
}

.calendar-cell {
  display: flex;
  flex-direction: column;
  gap: 0;
  min-height: 56px;
  min-width: 0;
  padding: 2px 5px;
  overflow: hidden;
  color: var(--el-text-color-primary);
  font: inherit;
  line-height: 14px;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-right: 1px solid var(--el-border-color-extra-light);
  border-bottom: 1px solid var(--el-border-color-extra-light);
  border-radius: 0;
  transition:
    background-color 0.2s,
    border-color 0.2s;
}

.calendar-cell:hover:not(:disabled) {
  background: var(--el-fill-color-light);
}

.calendar-cell.outside {
  cursor: default;
  opacity: 0.35;
}

.calendar-cell.out-of-range {
  cursor: default;
  opacity: 0.45;
}

.calendar-cell.weekend .calendar-day {
  color: var(--el-text-color-secondary);
}

.calendar-cell.today .calendar-day {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-8);
  border-radius: 4px;
}

.calendar-cell.selected {
  background: var(--el-color-primary-light-9);
  box-shadow: inset 0 0 0 1px var(--el-color-primary-light-5);
}
.calendar-cell.selected .calendar-day {
  color: var(--el-color-white);
  background: var(--el-color-primary);
  border-radius: 4px;
}

.calendar-day {
  display: inline-flex;
  justify-content: center;
  min-width: 18px;
  line-height: 14px;
  font-size: 12px;
  font-weight: 600;
}
.calendar-day-line { display: flex; align-items: center; justify-content: space-between; width: 100%; }
.calendar-markers { display: flex; gap: 3px; }
.calendar-dot { display: inline-block; width: 5px; height: 5px; border-radius: 50%; flex-shrink: 0; }
.calendar-dot.is-open { background: var(--el-color-warning); }
.calendar-legend { display: inline-flex; align-items: center; gap: 4px; color: var(--el-text-color-secondary); font-size: 10px; white-space: nowrap; }
.calendar-metrics { display: grid; width: 100%; }
.calendar-metric { display: flex; align-items: baseline; justify-content: space-between; gap: 2px; line-height: 12px; }
.calendar-metric > span { flex-shrink: 0; font-size: 10px; color: var(--el-text-color-secondary); }
.calendar-metric > strong { font-size: 11px; font-weight: 500; color: var(--el-text-color-primary); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.calendar-metric.is-late > strong { color: var(--el-color-danger); font-weight: 600; }

.calendar-primary,
.calendar-secondary,
.calendar-tertiary {
  overflow-wrap: anywhere;
  line-height: 14px;
}

.calendar-primary {
  color: var(--el-text-color-primary);
  font-size: 11px;
  font-weight: 600;
}

.calendar-cell.has-open .calendar-primary {
  color: var(--el-color-warning);
}

.calendar-primary.warning {
  color: var(--el-color-danger);
}

.calendar-secondary {
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.calendar-tertiary {
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.calendar-tertiary.warning {
  color: var(--el-color-danger);
}

@media (max-width: 720px) {
  .attendance-calendar {
    padding: 8px;
  }

}
</style>
