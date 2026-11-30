<script setup lang="ts">
import { bt } from '#/locales/business';
import { computed } from 'vue';
import { ElCheckbox, ElTreeSelect } from 'element-plus';
import { departmentTree, type Department } from './model';
const props = defineProps<{ departments: Department[] }>();
const model = defineModel<string>({ default: '' });
const includeChildren = defineModel<boolean>('includeChildren', {
  default: true,
});
const emit = defineEmits<{ change: [] }>();
const tree = computed(() => departmentTree(props.departments));
</script>
<template>
  <ElTreeSelect
    v-model="model"
    :data="tree"
    node-key="value"
    check-strictly
    filterable
    clearable
    :placeholder="bt('全部部门')"
    :aria-label="bt('筛选部门')"
    class="department-filter"
    :render-after-expand="false"
    :filter-node-method="
      (query: string, node: any) => node.path.includes(query)
    "
    @change="emit('change')"
  >
    <template #default="{ data }"
      ><span :title="data.path">{{ data.label }}</span></template
    >
    <template #footer
      ><ElCheckbox v-model="includeChildren" @change="emit('change')"
        >{{ bt("包含下级部门") }}</ElCheckbox
      ></template
    >
  </ElTreeSelect>
</template>
<style scoped>
.department-filter {
  width: 190px;
  max-width: 100%;
}
</style>
