<script setup lang="ts">
import { bt } from '#/locales/business';
import { preferences } from '@vben/preferences';
import { useRoute } from 'vue-router';
import { ElAlert, ElButton, ElCard, ElTooltip } from 'element-plus';
import { actionIcons } from '#/components/people-office/icons';
import '#/components/people-office/people-office.css';

defineProps<{
  title: string;
  description: string;
  showDescription?: boolean;
  loading?: boolean;
  error?: string;
}>();
defineEmits<{ refresh: [] }>();
const route = useRoute();
const pagePath = route?.path;
</script>
<template>
  <section
    class="rbac-page people-office-page"
    :style="{
      '--rbac-footer-height': `${preferences.footer.enable ? preferences.footer.height : 0}px`,
      '--rbac-content-padding': `${preferences.app.contentPaddingTop + preferences.app.contentPaddingBottom}px`,
    }"
  >
    <header class="page-heading">
      <div>
        <h1>{{ bt(route?.path === pagePath && typeof route.meta.employeeTitle === 'string' ? route.meta.employeeTitle : title) }}</h1>
        <p v-if="showDescription">{{ bt(description) }}</p>
      </div>
      <div class="page-actions">
        <slot name="actions-prefix" />
        <ElTooltip :content="bt('刷新')" placement="bottom">
          <ElButton class="people-office-refresh" :icon="actionIcons.refresh" :loading="loading" :aria-label="bt('刷新')" @click="$emit('refresh')" />
        </ElTooltip>
        <slot name="actions" />
      </div>
    </header>
    <ElAlert
      v-if="error"
      :title="bt(error)"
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
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: calc(var(--vben-viewport-height, 100dvh) - var(--vben-header-height, 88px) - var(--rbac-footer-height, 0px) - var(--rbac-content-padding, 0px));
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
/* The page background fills the available space even when its slot is empty.
   Keep content in normal flow so long lists and wrapped filters can grow. */
.rbac-page > .main-card {
  flex: 1 0 auto;
  min-width: 0;
}
.rbac-page > .page-heading {
  flex-shrink: 0;
}
/* Embedded pages follow the dialog/panel height instead of the viewport. */
:is(.el-dialog, .el-drawer, .rbac-page) .rbac-page {
  min-height: 0;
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
