<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElDatePicker, ElOption, ElSelect } from 'element-plus';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    disabled?: boolean;
    clearable?: boolean;
  }>(),
  { disabled: false, clearable: false },
);
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
type PeriodType = 'year' | 'quarter' | 'month';
const periodType = ref<PeriodType>('quarter');
// Keep the existing API format: YYYY, YYYY-Qn, or YYYY-MM.
watch(
  () => props.modelValue,
  (value) => {
    if (value) {
      periodType.value = value.includes('-Q')
        ? 'quarter'
        : value.includes('-')
          ? 'month'
          : 'year';
    }
  },
  { immediate: true },
);
const year = computed(() => props.modelValue.slice(0, 4));
const unit = computed(() => {
  const value = props.modelValue.split('-')[1];
  return value ? Number(value.replace('Q', '')) : 1;
});
const disabledYear = (date: Date) =>
  date.getFullYear() < 2000 || date.getFullYear() > 2099;
function update(selectedYear: string, selectedUnit = unit.value) {
  emit(
    'update:modelValue',
    !selectedYear
      ? ''
      : periodType.value === 'year'
        ? selectedYear
        : periodType.value === 'quarter'
          ? `${selectedYear}-Q${Math.min(selectedUnit, 4)}`
          : `${selectedYear}-${String(selectedUnit).padStart(2, '0')}`,
  );
}
function changeType() {
  // Preserve the year but start at the first quarter/month for the new type.
  if (year.value) update(year.value, 1);
}
</script>

<template>
  <div class="period-select">
    <ElSelect
      v-model="periodType"
      aria-label="周期类型"
      :disabled="disabled"
      @change="changeType"
    >
      <ElOption label="年度" value="year" />
      <ElOption label="季度" value="quarter" />
      <ElOption label="月度" value="month" />
    </ElSelect>
    <ElDatePicker
      :model-value="year"
      type="year"
      format="YYYY 年"
      value-format="YYYY"
      :editable="false"
      :disabled-date="disabledYear"
      aria-label="考核年份"
      placeholder="选择年份"
      :disabled="disabled"
      :clearable="clearable"
      @update:model-value="(value) => update(value || '')"
    />
    <ElSelect
      v-if="periodType !== 'year'"
      :model-value="year ? unit : undefined"
      :aria-label="periodType === 'quarter' ? '考核季度' : '考核月份'"
      :placeholder="periodType === 'quarter' ? '选择季度' : '选择月份'"
      :disabled="disabled || !year"
      @update:model-value="(value) => update(year, value)"
    >
      <ElOption
        v-for="value in periodType === 'quarter' ? 4 : 12"
        :key="value"
        :value="value"
        :label="periodType === 'quarter' ? `第 ${value} 季度` : `${value} 月`"
      />
    </ElSelect>
  </div>
</template>

<style scoped>
.period-select {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
}
.period-select .el-select,
.period-select :deep(.el-date-editor) {
  flex: 1;
  min-width: 100px;
  width: 0;
}
</style>
