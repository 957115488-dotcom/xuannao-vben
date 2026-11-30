<script setup lang="ts">
import { computed } from 'vue';
import { ElSelect, ElOption, ElOptionGroup, ElTreeSelect } from 'element-plus';
import {
  departmentTree,
  type Department,
} from '#/components/department-filter/model';
import { optionLabel } from './finance-ui';
const props = withDefaults(
  defineProps<{
    kind?: string;
    options: Record<string, any>[];
    placeholder?: string;
    disabled?: boolean;
    emptyText?: string;
    label?: string;
  }>(),
  {
    kind: 'select',
    placeholder: '请选择',
    emptyText: '暂无可选记录，请先维护对应基础资料',
  },
);
const model = defineModel<string>();
const emit = defineEmits<{ change: [value: string] }>();
const tree = computed(() => departmentTree(props.options as Department[]));
const groups = computed(() =>
  [...new Set(props.options.map((o) => o.category || '其他'))].map((name) => ({
    name,
    options: props.options.filter((o) => (o.category || '其他') === name),
  })),
);
const id = (o: Record<string, any>) =>
  props.kind === 'subject' ? o.code : o.id;
</script>
<template>
  <ElTreeSelect
    v-if="kind === 'department'"
    v-model="model"
    :data="tree"
    node-key="value"
    check-strictly
    default-expand-all
    filterable
    clearable
    :indent="24"
    :render-after-expand="false"
    :placeholder="placeholder"
    :aria-label="label"
    :disabled="disabled"
    :no-data-text="emptyText"
    :filter-node-method="
      (query: string, node: any) => node.path.includes(query)
    "
    @change="emit('change', $event)"
  >
    <template #default="{ data }"
      ><span :title="data.path">{{ data.label }}</span></template
    >
  </ElTreeSelect>
  <ElSelect
    v-else
    v-model="model"
    filterable
    clearable
    :disabled="disabled"
    :placeholder="placeholder"
    :aria-label="label"
    :no-data-text="emptyText"
    no-match-text="没有匹配项，请尝试名称或编码"
    popper-class="finance-select-popper"
    @change="emit('change', $event)"
  >
    <template v-if="kind === 'subject'">
      <ElOptionGroup
        v-for="group in groups"
        :key="group.name"
        :label="group.name"
      >
        <ElOption
          v-for="o in group.options"
          :key="id(o)"
          :value="id(o)"
          :label="optionLabel(kind, o)"
        >
          <span :title="optionLabel(kind, o)">{{ optionLabel(kind, o) }}</span>
        </ElOption>
      </ElOptionGroup>
    </template>
    <template v-else>
      <ElOption
        v-for="o in options"
        :key="id(o)"
        :value="id(o)"
        :label="optionLabel(kind, o)"
      >
        <span :title="optionLabel(kind, o)">{{ optionLabel(kind, o) }}</span>
      </ElOption>
    </template>
  </ElSelect>
</template>
