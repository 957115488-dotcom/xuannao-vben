<script setup lang="ts">
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import {
  ElAlert,
  ElButton,
  ElSelect,
  ElOption,
  ElSwitch,
  } from 'element-plus';
import { fieldLabels } from '#/api/rbac';
import type { FieldRules } from '#/api/rbac';
import { computed } from 'vue';
const props = defineProps<{
  disabled?: boolean;
  completeRead?: boolean;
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
  <ElAlert v-if="completeRead" title="财务按完整单据授权，不支持单独隐藏或脱敏字段。请通过数据范围和操作权限控制访问。" type="info" :closable="false" />
  <ElButton v-if="completeRead && !disabled" @click="Object.values(fields).forEach(field => field.read = 'full')">设置财务完整查看</ElButton>
  <ElTable table-key="FieldPolicyEditor-1" :data="rows" size="small" border>
    <ElTableColumn prop="label" label="业务字段" min-width="125" />
    <ElTableColumn :sort-keys="['key']" :sort-value="row => ({hidden:'隐藏',mask:'脱敏显示',full:'完全可见'})[fields[row.key]!.read]" label="查看方式" min-width="140">
      <template #default="{ row }">
        <ElSelect
          v-model="fields[row.key]!.read"
          :disabled="disabled || completeRead"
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
    <ElTableColumn v-if="!completeRead" :sort-keys="['key']" :sort-value="row => fields[row.key]!.write ? '允许' : '不允许'" label="允许编辑" width="110">
      <template #default="{ row }"
        ><ElSwitch
          v-model="fields[row.key]!.write"
          :disabled="disabled || fields[row.key]!.read !== 'full'"
      /></template>
    </ElTableColumn>
  </ElTable>
  <p v-if="!completeRead" class="field-note">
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
