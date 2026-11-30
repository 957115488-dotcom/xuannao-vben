<script setup lang="ts">
import { bt, sourceLabel } from '#/locales/business';

import { computed, inject, onBeforeUnmount, useAttrs } from 'vue';
import { ElTableColumn } from 'element-plus';
import { denseTableKey, type ColumnDefinition, type TableRow } from './context';
defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<{
    prop?: string;
    label?: string;
    sortKeys?: string[];
    sortLabels?: Record<string, string>;
    sortValue?: (row: TableRow) => unknown;
    sortable?: boolean | 'custom';
    headerExtraWidth?: number;
    filterable?: boolean;
    filterKeys?: string[];
    filterKind?: string;
    filterDepartments?: import('#/components/department-filter/model').Department[];
    filterScale?: number;
    filterLabels?: Record<string, string>;
    filterOptions?: (string | {value: string; label: string})[];
  }>(),
  { sortable: true, filterable: true },
);
defineSlots<{ default?: (scope: any) => any; header?: (scope: any) => any }>();
const attrs = useAttrs(),
  context = inject(denseTableKey);
const order: number =
  context?.register((): ColumnDefinition => definition.value) ?? 0;
const id = computed<string>(() =>
  String(props.prop || attrs.columnKey || attrs['column-key'] || (props.label && sourceLabel(props.label)) || attrs.type || 'column:' + order),
);
const definition = computed<ColumnDefinition>(() => ({
  id: id.value,
  keys: props.sortKeys || (props.prop ? [props.prop] : []),
  labels: props.sortLabels,
  value: props.sortValue,
  label: props.label,
  filterable: props.filterable !== false && sourceLabel(props.label || '') !== '操作',
  filterKeys: props.filterKeys,
  filterKind: props.filterKind,
  filterDepartments: props.filterDepartments,
  filterScale: props.filterScale,
  filterLabels: props.filterLabels,
  filterOptions: props.filterOptions,
}));
const filterEnabled = computed(() => context?.filtersEnabled?.() && definition.value.filterable && (definition.value.keys.length || definition.value.value || definition.value.filterKeys?.length));
const width = computed(
  () => {
    const requested = context?.widths[id.value] || attrs.width;
    return requested === undefined ? undefined : Math.max(Number.parseFloat(String(requested)) || 0, minimumWidth.value);
  },
);
const enabled = computed(
  () =>
    props.sortable !== false &&
    !!props.label &&
    sourceLabel(props.label || '') !== '操作' &&
    !['selection', 'index', 'expand'].includes(String(attrs.type)) &&
    (definition.value.keys.length > 0 || !!props.sortValue),
);
// Reserve space for the full label, sort arrows and optional header controls.
// The shared table uses a 13px font; allow a little extra for bold Latin text.
const headerMinimumWidth = computed(() => Math.ceil(
  [...(props.label || '')].reduce((sum, char) => sum + (char.charCodeAt(0) > 255 ? 13 : 8), 0)
  + 20 + (enabled.value ? 24 : 0) + (props.headerExtraWidth || 0) + (filterEnabled.value ? 24 : 0),
));
const minimumWidth = computed(() => Math.max(
  80,
  Number.parseFloat(String(attrs.minWidth ?? attrs['min-width'] ?? 0)) || 0,
  headerMinimumWidth.value,
));
onBeforeUnmount(() => context?.unregister(id.value));
</script>
<template>
  <ElTableColumn
    v-bind="attrs"
    :prop="prop || id"
    :label="label"
    :column-key="id"
    :width="width"
    :min-width="minimumWidth"
    :resizable="true"
    :sortable="enabled ? 'custom' : false"
    :sort-orders="['ascending', 'descending', null]"
  >
    <template v-if="$slots.default" #default="scope"
      ><slot v-bind="scope"
    /></template>
    <template #header="scope">
      <slot v-if="$slots.header" name="header" v-bind="scope" />
      <span v-else class="list-column-heading">{{ label }}<button v-if="filterEnabled" type="button" class="list-column-filter" :aria-label="bt('筛选{field}', {field: label || ''})" @click.stop="context?.openFilter?.(id)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 4h16l-6 7v7l-4 2v-9z" /></svg></button></span>
    </template>
  </ElTableColumn>
</template>
