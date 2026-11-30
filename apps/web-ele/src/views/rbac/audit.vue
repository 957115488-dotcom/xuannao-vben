<script setup lang="ts">
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';

import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { ElInput } from 'element-plus';
import RbacPage from './RbacPage.vue';
import { computed, onMounted, ref } from 'vue';
import type { Audit } from '#/api/rbac';
import { api } from '#/api/rbac';
import { useRbacContext } from './useRbacContext';
const {
  context,
  loading,
  failure,
  refresh: loadContext,
} = useRbacContext(true);
const audits = ref<Audit[]>([]);
async function refresh() {
  audits.value = [];
  if (!(await loadContext())) return;
  loading.value = true;
  try {
    audits.value = await api.audit();
  } catch {
    failure.value = '审计记录加载失败，请重试。';
  } finally {
    loading.value = false;
  }
}
onMounted(refresh);
const listQuery = ref('');
const listRows = computed(() => (audits.value).filter(r => [r.actor,r.action,r.target,r.detail,r.time].some(v => String(v || '').toLowerCase().includes(listQuery.value.trim().toLowerCase()))));
const { draft: filterDraft, apply: applyFilters, reset: resetDraft } = useFilterDraft({ listQuery });
function resetFilters() { listQuery.value = ''; resetDraft(); }
</script>

<template>
  <RbacPage
    title="审计记录"
    show-description
    description="查看最近 200 条登录、权限变更、数据操作与访问拒绝记录。"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template v-if="context">

      <ListTable v-loading="loading" table-key="audit-1" :data="listRows"
         @filters-apply="applyFilters" @filters-reset="resetFilters">
<template #filter-prefix><ElInput data-filter-key="listQuery" v-model="filterDraft.listQuery" :prefix-icon="actionIcons.search" clearable placeholder="搜索列表内容" aria-label="搜索列表内容" @keyup.enter="applyFilters" /></template>
<ElTableColumn :sort-keys="['time']" label="时间" min-width="190"
          ><template #default="{ row }">{{
            new Date(row.time).toLocaleString()
          }}</template></ElTableColumn
        ><ElTableColumn prop="actor" label="操作者" width="120" /><ElTableColumn
          prop="action"
          label="操作"
          width="140" /><ElTableColumn
          prop="target"
          label="对象"
          min-width="190"
          show-overflow-tooltip /><ElTableColumn
          prop="detail"
          label="说明"
          min-width="260"
          show-overflow-tooltip
      /></ListTable>
    </template>
  </RbacPage>
</template>
