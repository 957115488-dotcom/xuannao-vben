<script setup lang="ts">
import { computed } from 'vue';
import { ElButton, ElDatePicker, ElFormItem } from 'element-plus';
import {
  formatTrainingDuration,
  trainingDuration,
  trainingEndAt,
} from './training-time';

const props = defineProps<{
  startAt: string;
  endAt: string;
  canEditStart: boolean;
  canEditEnd: boolean;
  showStart: boolean;
  showEnd: boolean;
}>();
const emit = defineEmits<{
  'update:startAt': [value: string];
  'update:endAt': [value: string];
}>();
const duration = computed(() => trainingDuration(props.startAt, props.endAt));
const invalid = computed(
  () => !!props.startAt && !!props.endAt && duration.value === null,
);
const startValid = computed(() => Number.isFinite(Date.parse(props.startAt)));
const crossesDay = computed(
  () =>
    duration.value !== null &&
    new Date(props.startAt).toDateString() !==
      new Date(props.endAt).toDateString(),
);
const startDefault = new Date(2000, 0, 1, 9, 0, 0);
const endDefault = new Date(2000, 0, 1, 10, 0, 0);
const defaultEndDate = computed(() =>
  startValid.value ? new Date(props.startAt) : undefined,
);
const presets = [30, 60, 90, 120, 180, 240];
const shortcuts = [
  { text: '今天 09:00', value: () => dayAtNine(0) },
  { text: '明天 09:00', value: () => dayAtNine(1) },
];
function dayAtNine(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  date.setHours(9, 0, 0, 0);
  return date;
}
function updateStart(value: string | null) {
  const next = value || '';
  // Preserve the chosen duration when moving an existing schedule.
  if (next && props.canEditEnd && props.showEnd) {
    const end = trainingEndAt(next, duration.value ?? 60 * 60_000);
    if (end) emit('update:endAt', end);
  }
  emit('update:startAt', next);
}
function chooseDuration(minutes: number) {
  if (!props.canEditEnd || !startValid.value) return;
  emit('update:endAt', trainingEndAt(props.startAt, minutes * 60_000));
}
function disabledEndDate(date: Date) {
  if (!startValid.value) return false;
  const start = new Date(props.startAt);
  start.setHours(0, 0, 0, 0);
  return date.getTime() < start.getTime();
}
</script>

<template>
  <section class="schedule-card">
    <div class="schedule-heading">
      <strong>培训时间</strong><span>选择开始时间，再按时长安排结束时间</span>
    </div>
    <div class="schedule-inputs">
      <ElFormItem v-if="showStart" label="开始时间" required>
        <ElDatePicker
          :model-value="startAt"
          type="datetime"
          format="YYYY-MM-DD HH:mm"
          time-format="HH:mm"
          value-format="YYYY-MM-DDTHH:mm:ssZ"
          placeholder="选择开始日期和时间"
          aria-label="培训开始时间"
          :disabled="!canEditStart"
          :default-time="startDefault"
          :shortcuts="shortcuts"
          @update:model-value="updateStart"
        />
      </ElFormItem>
      <ElFormItem
        v-if="showEnd"
        label="结束时间"
        required
        :error="invalid ? '结束时间必须晚于开始时间' : ''"
      >
        <ElDatePicker
          :model-value="endAt"
          type="datetime"
          format="YYYY-MM-DD HH:mm"
          time-format="HH:mm"
          value-format="YYYY-MM-DDTHH:mm:ssZ"
          placeholder="自动计算，也可单独调整"
          aria-label="培训结束时间"
          :disabled="!canEditEnd"
          :default-time="endDefault"
          :default-value="defaultEndDate"
          :disabled-date="disabledEndDate"
          @update:model-value="(value) => emit('update:endAt', value || '')"
        />
      </ElFormItem>
    </div>
    <div v-if="showStart && showEnd" class="duration-area">
      <div v-if="canEditEnd" class="duration-presets">
        <span>快捷时长</span
        ><ElButton
          v-for="minutes in presets"
          :key="minutes"
          size="small"
          :type="duration === minutes * 60_000 ? 'primary' : 'default'"
          :plain="duration !== minutes * 60_000"
          :disabled="!startValid"
          :aria-pressed="duration === minutes * 60_000"
          @click="chooseDuration(minutes)"
          >{{ formatTrainingDuration(minutes * 60_000) }}</ElButton
        >
      </div>
      <div class="duration-summary" :class="{ invalid }" aria-live="polite">
        <span>预计时长</span
        ><strong>{{
          duration !== null
            ? formatTrainingDuration(duration)
            : invalid
              ? '时间设置有误'
              : '待设置'
        }}</strong
        ><span v-if="crossesDay" class="cross-day">跨天培训</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.schedule-card {
  padding: 16px 18px;
  margin: 0 0 18px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  background: var(--el-fill-color-extra-light);
}
.schedule-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.schedule-heading strong {
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.schedule-heading span {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.schedule-inputs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
.schedule-inputs :deep(.el-date-editor) {
  width: 100%;
}
.schedule-inputs :deep(.el-form-item) {
  min-width: 0;
  margin-bottom: 20px;
}
.duration-presets {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.duration-presets > span {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-right: 4px;
}
.duration-presets :deep(.el-button + .el-button) {
  margin-left: 0;
}
.duration-summary {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px 14px;
  border-radius: 7px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.duration-summary > span {
  font-size: 13px;
}
.duration-summary strong {
  font-size: 18px;
}
.duration-summary.invalid {
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
}
.cross-day {
  padding: 1px 7px;
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: 4px;
}
@media (max-width: 640px) {
  .schedule-inputs {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
