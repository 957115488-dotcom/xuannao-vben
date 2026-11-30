<script setup lang="ts">
import { computed, defineComponent, Fragment, nextTick, ref, useSlots, watch, type VNode } from 'vue';
import { ElButton, ElCheckbox, ElDatePicker, ElInput, ElInputNumber, ElMessage, ElOption, ElSelect, ElTreeSelect } from 'element-plus';
import { bt } from '#/locales/business';
import { actionIcons } from '#/components/people-office/icons';
import type { ColumnFilter, FilterColumn } from './filters';
import { departmentScope, departmentTree } from '#/components/department-filter/model';

const props = defineProps<{ columns: FilterColumn[]; modelValue: ColumnFilter[]; loading?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [ColumnFilter[]]; apply: []; reset: [] }>();
const slots = useSlots();
const expanded = ref(false);
const root = ref<HTMLElement>();
const drafts = ref<Record<string, { keyword: string; values: string[]; min?: number; max?: number; dates?: string[]; includeChildren?: boolean }>>({});
const RenderNode = defineComponent({ props: ['node'], setup: props => () => props.node });
function flatten(nodes: VNode[]): VNode[] {
  return nodes.flatMap(node => {
    if ((node.type === Fragment || node.type === 'div' && /\bfilters\b/.test(String(node.props?.class || ''))) && Array.isArray(node.children)) return flatten(node.children as VNode[]);
    return typeof node.type === 'string' || typeof node.type === 'object' || typeof node.type === 'function' ? [node] : [];
  });
}
const prefix = computed(() => flatten(slots.prefix?.() || []));
const columns = computed(() => {
  const represented = prefix.value.map(node => String(node.props?.['data-filter-key'] || ''));
  return props.columns.filter(column => !column.keys.some(key => represented.includes(key)));
});
const count = computed(() => prefix.value.length + columns.value.length);
const visibleColumns = computed(() => expanded.value ? columns.value : columns.value.slice(0, Math.max(0, 3 - prefix.value.length)));
const visiblePrefix = computed(() => expanded.value ? prefix.value : prefix.value.slice(0, 3));
const activeCount = computed(() => {
  const active = (node: VNode): boolean => {
    const value = node.props?.modelValue;
    return value != null && value !== '' && value !== 'all' && (!Array.isArray(value) || value.length > 0) ||
      Array.isArray(node.children) && (node.children as VNode[]).some(active);
  };
  return props.modelValue.length + prefix.value.slice(3).filter(active).length;
});
function syncDrafts() {
  for (const column of props.columns) {
    const value = props.modelValue.find(value => value.keys.join('|') === column.keys.join('|'));
    drafts.value[column.id] = { includeChildren: value?.includeChildren ?? true, keyword: value?.keyword || '', values: [...(value?.selection || value?.values || [])],
      ...(column.kind === 'date' ? { dates: value?.min && value?.max ? [value.min, value.max] : undefined } :
        { min: value?.min === undefined ? undefined : Number(value.min) / (column.scale || 1), max: value?.max === undefined ? undefined : Number(value.max) / (column.scale || 1) }) };
  }
}
watch(() => props.modelValue, syncDrafts, { immediate: true, deep: true });
watch(() => props.columns.map(column => column.id).join('|'), () => {
  for (const column of props.columns) drafts.value[column.id] ||= { keyword: '', values: [], includeChildren: true };
}, { immediate: true });
function apply() {
  const filters: ColumnFilter[] = [];
  for (const column of columns.value) {
    const draft = drafts.value[column.id];
    if (!draft) continue;
    const filter: ColumnFilter = { keys: column.keys, keyword: draft.keyword.trim(), values: [...draft.values] };
    if (column.kind === 'department') {
      filter.selection = [...draft.values];
      filter.includeChildren = draft.includeChildren !== false;
      const ids = new Set(draft.values.flatMap(id => [...departmentScope(column.departments || [], id, filter.includeChildren!)]));
      filter.values = [...new Set([...ids, ...(column.departments || []).filter(dept => ids.has(dept.id)).map(dept => dept.name)])];
    }
    if (column.kind === 'number') {
      if (draft.min != null) filter.min = String(Number((draft.min * (column.scale || 1)).toFixed(8)));
      if (draft.max != null) filter.max = String(Number((draft.max * (column.scale || 1)).toFixed(8)));
      filter.rangeType = 'number';
      if (draft.min != null && draft.max != null && draft.min > draft.max) { ElMessage.warning(bt('最小值不能大于最大值')); return; }
    }
    if (column.kind === 'date' && draft.dates?.length === 2) { [filter.min, filter.max] = draft.dates; filter.rangeType = 'date'; }
    if (filter.keyword || filter.values.length || filter.min !== undefined || filter.max !== undefined) filters.push(filter);
  }
  emit('update:modelValue', filters);
  emit('apply');
}
function reset() {
  drafts.value = {};
  for (const column of props.columns) drafts.value[column.id] = { keyword: '', values: [], includeChildren: true };
  emit('update:modelValue', []);
  emit('reset');
}
function enter(event: KeyboardEvent) {
  const target = event.target as HTMLElement;
  if (target.tagName === 'INPUT' && !target.closest('.el-select, .el-date-editor')) { event.stopPropagation(); apply(); }
}
async function focus(id: string) {
  expanded.value = true;
  await nextTick();
  const column = props.columns.find(column => column.id === id);
  const prefixIndex = prefix.value.findIndex(node => column?.keys.includes(String(node.props?.['data-filter-key'])));
  const field = prefixIndex >= 0 ? root.value?.querySelectorAll('.column-filter-prefix')[prefixIndex] :
    root.value?.querySelector(`[data-column-filter="${CSS.escape(id)}"]`);
  field?.querySelector('input')?.focus();
}
defineExpose({ focus });
</script>

<template>
  <section v-if="count" ref="root" class="column-filter-bar" :aria-label="bt('表格筛选')" @keyup.enter.capture="enter">
    <div class="column-filter-fields">
      <div v-for="(node, index) in visiblePrefix" :key="`prefix-${index}`" class="column-filter-field column-filter-prefix"><RenderNode :node="node" /></div>
      <div v-for="column in visibleColumns" :key="column.id" class="column-filter-field" :data-column-filter="column.id">
        <ElTreeSelect v-if="column.kind === 'department'" v-model="drafts[column.id]!.values" :data="departmentTree(column.departments || [])" node-key="value" multiple show-checkbox check-strictly filterable clearable collapse-tags collapse-tags-tooltip :render-after-expand="false" :aria-label="bt('筛选{field}', {field:column.label})" :placeholder="bt('全部{field}', {field:column.label})" :filter-node-method="(query: string, node: any) => node.path.toLowerCase().includes(query.toLowerCase())"><template #default="{ data }"><span :title="data.path">{{ data.label }}</span></template><template #footer><ElCheckbox v-model="drafts[column.id]!.includeChildren">{{ bt('包含下级部门') }}</ElCheckbox></template></ElTreeSelect>
        <ElSelect v-else-if="column.kind === 'select'" v-model="drafts[column.id]!.values" multiple collapse-tags collapse-tags-tooltip clearable filterable :aria-label="bt('筛选{field}', {field:column.label})" :placeholder="bt('全部{field}', {field:column.label})">
          <ElOption v-for="(label, value) in column.labels" :key="value" :value="String(value)" :label="label" />
        </ElSelect>
        <ElDatePicker v-else-if="column.kind === 'date'" v-model="drafts[column.id]!.dates" type="daterange" value-format="YYYY-MM-DD" :aria-label="bt('筛选{field}', {field:column.label})" :start-placeholder="column.label + ' · ' + bt('开始')" :end-placeholder="bt('结束')" />
        <div v-else-if="column.kind === 'number'" class="column-filter-range" :aria-label="column.label">
          <ElInputNumber v-model="drafts[column.id]!.min" :controls="false" :aria-label="column.label + ' · ' + bt('最小值')" :placeholder="column.label + ' · ' + bt('最小值')" />
          <span>—</span>
          <ElInputNumber v-model="drafts[column.id]!.max" :controls="false" :aria-label="column.label + ' · ' + bt('最大值')" :placeholder="bt('最大值')" />
        </div>
        <ElInput v-else v-model="drafts[column.id]!.keyword" clearable :aria-label="bt('筛选{field}', {field:column.label})" :placeholder="bt('输入{field}', {field:column.label})" />
      </div>
    </div>
    <div class="column-filter-actions">
      <ElButton type="primary" plain :icon="actionIcons.search" :loading="loading" @click="apply">{{ bt('查询') }}</ElButton>
      <ElButton :icon="actionIcons.refresh" :disabled="loading" @click="reset">{{ bt('重置') }}</ElButton>
      <ElButton v-if="count > 3" link type="primary" :aria-expanded="expanded" @click="expanded = !expanded">{{ bt(expanded ? '收起筛选' : '更多筛选') }}<span v-if="activeCount">（{{ activeCount }}）</span><span aria-hidden="true">{{ expanded ? '⌃' : '⌄' }}</span></ElButton>
    </div>
  </section>
</template>

<style scoped>
.column-filter-bar { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:10px 12px; align-items:start; margin-bottom:12px; }
.column-filter-fields { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; min-width:0; }
.column-filter-field { min-width:0; }
.column-filter-field :deep(.el-input),.column-filter-field :deep(.el-select),.column-filter-field :deep(.el-date-editor),.column-filter-field :deep(.el-input-number) { width:100% !important; max-width:100%; }
.column-filter-prefix > :deep(div) { width:100% !important; }
.column-filter-actions { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.column-filter-actions :deep(.el-button) { margin:0; }
.column-filter-range { display:flex; align-items:center; gap:6px; }
.column-filter-range :deep(.el-input-number) { min-width:0; flex:1; }
.column-filter-range :deep(input) { text-align:left; }
@media(max-width:1100px) { .column-filter-bar { grid-template-columns:minmax(0,1fr); } .column-filter-actions { justify-content:flex-end; } }
@media(max-width:650px) { .column-filter-fields { grid-template-columns:minmax(0,1fr); } }
</style>
