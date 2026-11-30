<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElSelect, ElOption } from 'element-plus';
import { requestClient } from '#/api/request';
import type { OaContext } from '#/api/oa';
import { money, type SalaryAmounts } from './payroll-model';
const props = defineProps<{
  modelValue?: string;
  grades: OaContext['employeeGrades'];
  deptId?: string;
  position?: string;
  joinDate?: string;
  disabled?: boolean;
  canPreview?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [string] }>();
const options = computed(() =>
  props.grades.filter(
    (g) =>
      g.deptId === props.deptId &&
      g.name === props.position &&
      (g.active !== false || g.id === props.modelValue),
  ),
);
const preview = ref<(SalaryAmounts & { effectiveMonth: string }) | null>(),
  loading = ref(false),
  failure = ref('');
let sequence = 0;
watch(
  () => [props.deptId, props.position],
  () => {
    if (props.modelValue && !options.value.some((g) => g.id === props.modelValue))
      emit('update:modelValue', '');
  },
);
watch(
  () => [props.modelValue, props.joinDate, props.canPreview],
  async () => {
    const current = ++sequence;
    preview.value = undefined;
    failure.value = '';
    loading.value = false;
    if (!props.modelValue || !props.joinDate || !props.canPreview) return;
    if (props.grades.find((g) => g.id === props.modelValue)?.active === false) {
      failure.value = '原关联职级已停用，历史薪资不受影响';
      return;
    }
    loading.value = true;
    try {
      const data = await requestClient.get<{
        standard: (SalaryAmounts & { effectiveMonth: string }) | null;
      }>('/oa/payroll/grade-default', {
        params: { gradeId: props.modelValue, month: props.joinDate.slice(0, 7) },
      });
      if (current === sequence) preview.value = data.standard;
    } catch {
      if (current === sequence) failure.value = '无法读取薪资标准，请核对职级或权限';
    } finally {
      if (current === sequence) loading.value = false;
    }
  },
  { immediate: true },
);
</script>
<template>
  <div class="employee-grade-control">
    <ElSelect
      :model-value="modelValue"
      :disabled="disabled || !deptId || !position"
      filterable
      clearable
      placeholder="请选择岗位对应职级"
      no-data-text="请先在岗位职级中维护该岗位的职级"
      @update:model-value="emit('update:modelValue', $event || '')"
      ><ElOption
        v-for="g in options"
        :key="g.id"
        :value="g.id"
        :disabled="g.active === false"
        :label="`${g.code} · ${g.category}`"
    /></ElSelect>
    <p v-if="loading" class="grade-hint">正在匹配入职月份薪资标准…</p>
    <div v-else-if="preview" class="grade-salary">
      <span>{{ preview.effectiveMonth }} 生效标准</span
      ><strong>基本薪资 ¥ {{ money(preview.baseSalary) }}</strong
      ><span
        >津贴 {{ money(preview.allowance) }} · 绩效基数 {{ money(preview.performanceBase) }}</span
      ><small>首次关联时自动建立薪资档案；已有薪资不会被覆盖，调薪请到薪资档案。</small>
    </div>
    <p v-else-if="preview === null" class="grade-warning">
      该职级缺少入职月份生效的薪资标准，请先维护后再办理入职。
    </p>
    <p v-else-if="failure" class="grade-warning">{{ failure }}</p>
    <p v-else-if="modelValue && !joinDate" class="grade-hint">选择入职日期后匹配默认薪资。</p>
  </div>
</template>
<style scoped>
.employee-grade-control,
.employee-grade-control :deep(.el-select) {
  width: 100%;
}
.grade-salary {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  background: var(--el-fill-color-light);
  border-radius: 6px;
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.6;
}
.grade-salary span,
.grade-salary small,
.grade-hint {
  color: var(--el-text-color-secondary);
}
.grade-warning {
  color: var(--el-color-warning);
  font-size: 12px;
  line-height: 1.6;
  margin-top: 6px;
}
.grade-hint {
  font-size: 12px;
  line-height: 1.6;
}
</style>
