<script setup lang="ts">
import {
  ElSelect,
  ElOption,
  ElSwitch,
  ElTable,
  ElTableColumn,
} from 'element-plus';
import { fieldLabels } from '#/api/rbac';
import type { FieldRules } from '#/api/rbac';
import { computed } from 'vue';
const props = defineProps<{
  disabled?: boolean;
  labels?: Record<string, string>;
}>();
const fields = defineModel<FieldRules>({ required: true });
const rows = computed(() =>
  Object.entries(props.labels || fieldLabels).map(([key, label]) => ({
    key,
    label,
  })),
);
</script>
<template>
  <ElTable :data="rows" size="small" border>
    <ElTableColumn prop="label" label="业务字段" min-width="125" />
    <ElTableColumn label="查看方式" min-width="140">
      <template #default="{ row }">
        <ElSelect
          v-model="fields[row.key]!.read"
          :disabled="disabled"
          @change="
            fields[row.key]!.read !== 'full' && (fields[row.key]!.write = false)
          "
        >
          <ElOption label="隐藏（接口不返回）" value="hidden" /><ElOption
            label="脱敏显示"
            value="mask"
          /><ElOption label="完全可见" value="full" />
        </ElSelect>
      </template>
    </ElTableColumn>
    <ElTableColumn label="允许编辑" width="110">
      <template #default="{ row }"
        ><ElSwitch
          v-model="fields[row.key]!.write"
          :disabled="disabled || fields[row.key]!.read !== 'full'"
      /></template>
    </ElTableColumn>
  </ElTable>
  <p class="field-note">
    字段可编辑还需具备该资源的编辑操作权限。脱敏或隐藏字段不能编辑。
  </p>
</template>
<style scoped>
.field-note {
  margin-top: 12px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.7;
}
</style>
