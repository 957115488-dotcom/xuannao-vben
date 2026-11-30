<script setup lang="ts">
import { bt } from '#/locales/business';
import {
  computed,
  onBeforeUnmount,
  onMounted,
  provide,
  reactive,
  ref,
  shallowRef,
  onUpdated,
  useAttrs,
  watch,
} from 'vue';
import { useRoute } from 'vue-router';
import { ElTable, ElTableColumn } from 'element-plus';
import {
  denseTableKey,
  sortTableRows,
  type ColumnDefinition,
  type ColumnSort,
  type TableRow,
} from './context';
import './dense-table.css';
import './list-table.css';
import ColumnFilters from './ColumnFilters.vue';
import { filterLocalRows, inferFilterKind, type ColumnFilter, type FilterColumn } from './filters';
defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<{
    data?: TableRow[];
    tableKey?: string;
    remoteSort?: boolean;
    page?: number;
    pageSize?: number;
    indexOffset?: number;
    filterable?: boolean;
  }>(),
  { data: () => [], tableKey: 'table', remoteSort: false, filterable: true },
);
const emit = defineEmits<{
  columnSort: [sort: ColumnSort | null];
  filteredTotal: [total: number];
  filtersApply: [];
  filtersReset: [];
}>();
defineSlots<{ default?: () => any; empty?: () => any; append?: () => any; 'filter-prefix'?: () => any }>();
const route = useRoute(),
  attrs = useAttrs(),
  table = ref<{
    clearSelection: () => void;
    doLayout: () => void;
    toggleRowSelection: (...args: any[]) => void;
  }>();
const tableRoute = route.path;
const widths = reactive<Record<string, number>>({});
const columns = new Map<number, () => ColumnDefinition>();
const root = ref<HTMLElement>();
const filterBar = ref<InstanceType<typeof ColumnFilters>>();
const filters = ref<ColumnFilter[]>([]);
const embedded = ref(true);
const filtersEnabled = computed(() => props.filterable && !props.remoteSort && !embedded.value);
onMounted(() => { embedded.value = !!root.value?.closest('.el-dialog, .el-drawer, form'); });
const filterColumns = shallowRef<FilterColumn[]>([]);
let filterSignature = '';
function refreshFilters() {
  const next: FilterColumn[] = [...columns.values()].flatMap((get, index) => {
  const column = get();
  if (column.filterable === false || !column.label || column.label === '操作') return [];
  const keys = column.filterKeys || (column.keys.length ? column.keys : column.value ? [`computedColumn${index}`] : []);
  if (!keys.length) return [];
  const labels = column.filterOptions ? Object.fromEntries(column.filterOptions.map(option => typeof option === 'string' ? [option, option] : [option.value, option.label])) : column.filterLabels || column.labels;
  return [{id:column.id,label:column.label,keys,labels,departments:column.filterDepartments,value:column.value,scale:column.filterScale,kind:inferFilterKind(keys,column.label,labels,column.filterDepartments ? 'department' : column.filterKind)}];
});
  // Column slots may create new formatter functions on each render. Only publish
  // changed filter metadata, otherwise child prop updates cause a render loop.
  const signature = JSON.stringify(next);
  if (signature !== filterSignature) { filterSignature = signature; filterColumns.value = next; }
}
onMounted(refreshFilters);
onUpdated(refreshFilters);
const sortDefinition = shallowRef<ColumnDefinition>();
const sortOrder = ref<ColumnSort['order'] | null>(null);
let sequence = 0;
const storageKey = computed(
  () => `dense-table-widths:v1:${tableRoute}:${props.tableKey}`,
);
function resetWidths() {
  for (const key of Object.keys(widths)) delete widths[key];
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey.value) || '{}');
    for (const [key, value] of Object.entries(saved))
      if (typeof value === 'number' && value >= 48 && value <= 3000)
        widths[key] = value;
  } catch {
    /* Storage is optional. */
  }
}
watch(
  storageKey,
  () => {
    resetWidths();
    filters.value = [];
    sortDefinition.value = undefined;
    sortOrder.value = null;
  },
  { immediate: true },
);
const filtered = computed(() =>
  props.remoteSort
    ? props.data
    : sortTableRows(filtersEnabled.value ? filterLocalRows(props.data, filters.value, filterColumns.value) : props.data, sortDefinition.value, sortOrder.value),
);
function sortChanged({ column, order }: { column: any; order: string | null }) {
  const definition = [...columns.values()]
    .map((get) => get())
    .find((c) => c.id === column?.columnKey);
  sortDefinition.value = definition ? { ...definition } : undefined;
  sortOrder.value =
    order === 'ascending' ? 'asc' : order === 'descending' ? 'desc' : null;
  emit(
    'columnSort',
    definition && sortOrder.value
      ? {
          keys: definition.keys,
          labels: definition.labels,
          order: sortOrder.value,
        }
      : null,
  );
}
const visible = computed(() =>
  props.pageSize
    ? filtered.value.slice(
        ((props.page || 1) - 1) * props.pageSize,
        (props.page || 1) * props.pageSize,
      )
    : filtered.value,
);
watch(
  () => filtered.value.length,
  (total) => emit('filteredTotal', total),
  { immediate: true },
);
provide(denseTableKey, {
  widths,
  filtersEnabled: () => filtersEnabled.value,
  openFilter: id => { void filterBar.value?.focus(id); },
  register(get) {
    const order = sequence++;
    columns.set(order, get);
    return order;
  },
  unregister(id) {
    for (const [order, get] of columns)
      if (get().id === id) columns.delete(order);
  },
});
function resized(width: number, _old: number, column: any) {
  if (column.columnKey) {
    widths[column.columnKey] = width;
    try {
      localStorage.setItem(storageKey.value, JSON.stringify(widths));
    } catch {
      /* Storage is optional. */
    }
  }
}
defineExpose({
  clearSelection: () => table.value?.clearSelection(),
  doLayout: () => table.value?.doLayout(),
  toggleRowSelection: (...args: any[]) =>
    (table.value?.toggleRowSelection as Function)?.(...args),
});
onBeforeUnmount(() => {
  columns.clear();
});
</script>
<template>
  <div ref="root" class="dense-table-container" :style="attrs.height === '100%' ? {height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column'} : undefined">
  <ColumnFilters v-if="filtersEnabled" ref="filterBar" v-model="filters" :columns="filterColumns" @apply="emit('filtersApply')" @reset="emit('filtersReset')"><template v-if="$slots['filter-prefix']" #prefix><slot name="filter-prefix" /></template></ColumnFilters>
  <ElTable
    ref="table"
    v-bind="attrs"
    :data="visible"
    border
    stripe
    size="small"
    class="dense-table"
    :allow-drag-last-column="true"
    @header-dragend="resized"
    @sort-change="sortChanged"
  >
    <ElTableColumn
      type="index"
      :label="bt('序号')"
      column-key="__row_index"
      width="68"
      fixed="left"
      align="center"
      :index="(index: number) => (indexOffset ?? ((page || 1) - 1) * (pageSize || 0)) + index + 1"
      :resizable="false"
    />
    <slot />
    <template #empty><slot name="empty">{{ bt("暂无数据") }}</slot></template>
    <template v-if="$slots.append" #append><slot name="append" /></template>
  </ElTable>
  </div>
</template>
