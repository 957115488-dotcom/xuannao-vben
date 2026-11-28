<script setup lang="ts">
import { ElAlert, ElButton, ElCard } from 'element-plus';
defineProps<{
  title: string;
  description: string;
  loading?: boolean;
  error?: string;
}>();
defineEmits<{ refresh: [] }>();
</script>
<template>
  <section class="rbac-page">
    <header class="page-heading">
      <div>
        <h1>{{ title }}</h1>
        <p>{{ description }}</p>
      </div>
      <div class="page-actions">
        <ElButton :loading="loading" @click="$emit('refresh')">刷新</ElButton
        ><slot name="actions" />
      </div>
    </header>
    <ElAlert
      v-if="error"
      :title="error"
      type="error"
      :closable="false"
      show-icon
      class="mb-4"
    />
    <ElCard shadow="never" class="main-card"><slot /></ElCard>
    <slot name="dialogs" />
  </section>
</template>
<style>
.rbac-page {
  padding: 14px 18px;
  max-width: 1800px;
  margin: auto;
}
.rbac-page .page-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  margin-bottom: 12px;
}
.rbac-page h1 {
  font-size: 21px;
  font-weight: 650;
  margin-bottom: 4px;
}
.rbac-page .page-heading p,
.rbac-page .muted,
.rbac-page .table-footer {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.rbac-page .page-actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}
.rbac-page .main-card {
  border-radius: 10px;
}
.rbac-page .main-card .el-card__body {
  padding: 12px;
}
.rbac-page .toolbar {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: center;
  margin: 0 0 20px;
  flex-wrap: wrap;
}
.rbac-page .filters {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}
.rbac-page .table-footer {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  margin-top: 20px;
  flex-wrap: wrap;
  align-items: center;
}
.rbac-page .audit-note {
  margin: 0 0 18px;
}
.section-title {
  margin: 24px 0 12px;
  font-weight: 600;
}
@media (max-width: 800px) {
  .rbac-page {
    padding: 10px;
  }
  .rbac-page .main-card .el-card__body {
    padding: 10px;
  }
  .rbac-page .page-heading {
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .rbac-page h1 {
    font-size: 22px;
  }
  .rbac-page .filters {
    width: 100%;
  }
}
</style>
