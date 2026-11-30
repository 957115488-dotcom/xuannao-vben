<script setup lang="ts">
import { ElButton, ElDropdown, ElDropdownMenu, ElDropdownItem } from 'element-plus';
import type { BusinessRow, BusinessStep } from '#/api/business';
import { actionIcons } from '#/components/people-office/icons';
defineProps<{ row: BusinessRow }>();
defineEmits<{ open: [row: BusinessRow]; edit: [row: BusinessRow]; action: [row: BusinessRow, step: BusinessStep] }>();
</script>
<template>
  <div class="product-record-actions">
    <ElButton link type="primary" :icon="actionIcons.view" @click="$emit('open', row)">查看详情</ElButton>
    <ElButton v-if="row._access.writable.length" link :icon="actionIcons.edit" @click="$emit('edit', row)">编辑</ElButton>
    <template v-for="step in row._access.transitions.filter(s => s.key === 'rework' || s.key.startsWith('resume_'))" :key="step.key">
      <ElButton link type="primary" @click="$emit('action', row, step)">{{ step.label }}</ElButton>
    </template>
    <ElDropdown v-if="row._access.transitions.some(s => s.key !== 'rework' && !s.key.startsWith('resume_'))" trigger="click" @command="(key: string) => { const step = row._access.transitions.find(s => s.key === key); if (step) $emit('action', row, step); }">
      <ElButton link :aria-label="`${row.name || '记录'}的更多操作`">更多</ElButton>
      <template #dropdown><ElDropdownMenu><ElDropdownItem v-for="step in row._access.transitions.filter(s => s.key !== 'rework' && !s.key.startsWith('resume_'))" :key="step.key" :command="step.key" :class="{'danger-action':step.key==='cancel'}">{{ step.label }}</ElDropdownItem></ElDropdownMenu></template>
    </ElDropdown>
  </div>
</template>
<style scoped>
.product-record-actions { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.product-record-actions :deep(.el-button + .el-button) { margin-left:0; }
.danger-action { color:var(--el-color-danger); }
</style>
