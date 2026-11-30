<script setup lang="ts">
import { actionIcons } from '#/components/people-office/icons';
import { computed, ref } from 'vue';
import { ElCheckbox, ElInput, ElPopover, ElTag, ElTree } from 'element-plus';
import { departmentSelection, departmentValues, toggleDepartment, type NoticeDepartmentNode } from './notice-department-selection';

const props = defineProps<{ modelValue: string[]; data: NoticeDepartmentNode[] }>();
const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();
const visible = ref(false);
const query = ref('');
const tree = ref<InstanceType<typeof ElTree>>();
const selection = (node: NoticeDepartmentNode) => departmentSelection(node, props.modelValue);
const groups = computed(() => props.data
  .map(node => ({ node, ...selection(node) }))
  .filter(group => group.count > 0));
const unknown = computed(() => {
  const known = new Set(props.data.flatMap(departmentValues));
  return props.modelValue.filter(value => !known.has(value));
});
function toggle(node: NoticeDepartmentNode, checked: boolean) {
  emit('update:modelValue', toggleDepartment(node, props.modelValue, checked));
}
function filterNode(value: string, node: Record<string, unknown>) {
  return String(node.label || '').toLocaleLowerCase().includes(value.toLocaleLowerCase());
}
</script>

<template>
  <ElPopover v-model:visible="visible" trigger="click" placement="bottom-start" :popper-style="{ width: 'min(700px, 90vw)' }">
    <template #reference>
      <div class="department-select" role="combobox" tabindex="0" aria-label="接收部门" aria-haspopup="tree" :aria-expanded="visible"
        @keydown.enter.prevent="visible = !visible" @keydown.space.prevent="visible = !visible" @keydown.esc="visible = false">
        <div class="department-tags">
          <ElTag v-for="group in groups" :key="group.node.value" closable
            :title="`已选 ${group.count} / ${group.total} 个可接收部门`"
            @click.stop @close="toggle(group.node, false)">
            {{ group.node.label }}{{ group.count }}/{{ group.total }}
          </ElTag>
          <ElTag v-for="value in unknown" :key="value" closable type="warning" @click.stop
            @close="emit('update:modelValue', modelValue.filter(item => item !== value))">{{ value }}（已失效）</ElTag>
          <span v-if="!modelValue.length" class="department-placeholder">搜索或勾选接收部门</span>
        </div>
        <span class="department-caret" aria-hidden="true">⌄</span>
      </div>
    </template>
    <ElInput :prefix-icon="actionIcons.search" v-model="query" placeholder="搜索部门" clearable aria-label="搜索接收部门" @input="tree?.filter(query)" />
    <ElTree ref="tree" :data="data" node-key="value" :props="{ label: 'label', children: 'children' }"
      default-expand-all :expand-on-click-node="false" :filter-node-method="filterNode" class="department-tree">
      <template #default="{ data: node }">
        <ElCheckbox :model-value="selection(node).checked" :indeterminate="selection(node).indeterminate"
          :disabled="selection(node).total === 0" @click.stop @change="toggle(node, Boolean($event))">
          {{ node.label }}
          <span class="department-count">{{ selection(node).count }}/{{ selection(node).total }}</span>
        </ElCheckbox>
      </template>
    </ElTree>
    <p class="department-help">勾选父级会同时选择下级。数字为已选部门数 / 可接收部门总数（含本级）。</p>
  </ElPopover>
</template>

<style scoped>
.department-select { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 4px 12px; border-radius: 4px; box-shadow: 0 0 0 1px var(--el-border-color) inset; cursor: pointer; }
.department-select:focus, .department-select[aria-expanded="true"] { outline: none; box-shadow: 0 0 0 1px var(--el-color-primary) inset; }
.department-tags { display: flex; flex: 1; flex-wrap: wrap; gap: 4px; max-height: 64px; overflow: auto; }
.department-placeholder, .department-caret { color: var(--el-text-color-placeholder); }
.department-tree { max-height: min(300px, 38vh); margin-top: 8px; overflow: auto; }
.department-tree :deep(.el-tree-node__content) { height: 32px; }
.department-count { margin-left: 8px; color: var(--el-text-color-secondary); font-size: 12px; }
.department-help { margin: 8px 0 0; font-size: 12px; color: var(--el-text-color-secondary); }
</style>
