<script setup lang="ts">
import { bt } from '#/locales/business';
import { computed } from 'vue';
import { ElTreeSelect } from 'element-plus';
const props = defineProps<{
  departments: { id: string; name: string; parentId: string }[];
  disabled?: boolean;
  placeholder?: string;
}>();
const model = defineModel<string>();
interface Node {
  value: string;
  label: string;
  children: Node[];
}
const tree = computed(() => {
  const nodes = new Map<string, Node>(
    props.departments.map((dept) => [
      dept.id,
      { value: dept.id, label: dept.name, children: [] },
    ]),
  );
  const roots: Node[] = [];
  for (const dept of props.departments) {
    const node = nodes.get(dept.id)!;
    const parent = nodes.get(dept.parentId);
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
});
</script>
<template>
  <ElTreeSelect
    v-model="model"
    :data="tree"
    :disabled="disabled"
    :placeholder="placeholder || bt('选择部门')"
    node-key="value"
    check-strictly
    filterable
    clearable
    default-expand-all
    style="width: 100%"
  />
</template>
