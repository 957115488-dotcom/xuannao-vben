<script setup lang="ts">
import { bt } from '#/locales/business';
import { ElButton } from 'element-plus';
import { actionIcons } from './icons';
defineProps<{ loading?: boolean }>();
defineEmits<{ search: []; reset: [] }>();
</script>
<template>
  <div class="people-office-query-actions" role="group" :aria-label="bt('查询操作')">
    <ElButton type="primary" plain :icon="actionIcons.search" :loading="loading" @click="$emit('search')">{{ bt("查询") }}</ElButton>
    <ElButton :icon="actionIcons.refresh" :disabled="loading" @click="$emit('reset')">{{ bt("重置") }}</ElButton>
  </div>
</template>
<style scoped>
.people-office-query-actions { display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; white-space: nowrap; }
.people-office-query-actions .el-button + .el-button { margin-left: 0; }
</style>
