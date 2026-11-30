<script setup lang="ts">
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import ListTable from '#/components/dense-table/ListTable';
import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import {
  ElButton,
  ElEmpty,
  ElInput,
  ElMessage,
  ElRadioButton,
  ElRadioGroup,
  ElTag,
} from 'element-plus';
import { requestClient } from '#/api/request';
import RbacPage from '../rbac/RbacPage.vue';
import TrainingMaterials from './TrainingMaterials.vue';
type Row = Record<string, any>;
const route = useRoute(),
  rows = ref<Row[]>([]),
  scope = ref('my'),
  canManage = ref(false),
  query = ref(''),
  loading = ref(false),
  error = ref(''),
  saving = ref(false),
  dialog = ref(false),
  selected = ref<Row>();
const editor = ref<InstanceType<typeof TrainingMaterials>>();
const { department, departments, includeChildren, matches: matchesDepartment } = useDepartmentFilter();
const visible = computed(() =>
  rows.value.filter(
    (r) =>
      matchesDepartment(r.department) && (!route.query.trainingId || r.trainingId === route.query.trainingId) &&
      [r.trainingName, r.employeeName, r.department].some((v) =>
        String(v || '').includes(query.value.trim()),
      ),
  ),
);
async function refresh() {
  loading.value = true;
  error.value = '';
  try {
    rows.value = (
      await requestClient.get<{ items: Row[] }>('/oa/learning/reports', {
        params: { scope: scope.value },
      })
    ).items;
  } catch {
    error.value = '报告加载失败，请重试';
  } finally {
    loading.value = false;
  }
}
function open(row: Row) {
  selected.value = row;
  dialog.value = true;
}
async function save() {
  if (!selected.value || !editor.value) return;
  saving.value = true;
  try {
    const materials = await editor.value.payload();
    await requestClient.put(
      `/oa/learning/reports/${selected.value.trainingId}/${selected.value.employeeId}`,
      { revision: selected.value.revision, materials },
    );
    editor.value.markSaved();
    dialog.value = false;
    ElMessage.success('学习报告已保存');
    await refresh();
  } catch {
  } finally {
    saving.value = false;
  }
}
onMounted(async () => {
  try {
    const ctx = await requestClient.get<{ canManage: boolean }>(
      '/oa/learning/context',
    );
    canManage.value = ctx.canManage;
    if (route.query.trainingId && ctx.canManage) scope.value = 'all';
    await refresh();
  } catch {
    error.value = '报告加载失败，请重试';
  }
});
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ scope, query, department, includeChildren });
</script>
<template>
  <RbacPage
    title="培训报告"
    description="无需考试的已结束培训可自愿提交学习报告，归档后仍可维护自己的报告附件。"
    :loading="loading"
    :error="error"
    @refresh="refresh"
  >

    <ListTable table-key="training-reports-1" :data="visible" row-key="id"
       @filters-apply="applyFilterDraft(); refresh()" @filters-reset="query = ''; department = ''; includeChildren = true; refresh(); resetFilterDraft()">
<template #filter-prefix><ElRadioGroup data-filter-key="scope" v-if="canManage" v-model="filterDraft.scope"
        ><ElRadioButton value="my">我的报告</ElRadioButton
        ><ElRadioButton value="all">全部报告</ElRadioButton></ElRadioGroup
      >
<ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search" @keyup.enter="applyFilterDraft(); refresh()"
        v-model="filterDraft.query"
        placeholder="搜索培训、员工或部门"
        clearable
        style="max-width: 320px"
      />
<DepartmentFilter data-filter-key="deptId" v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren" :departments="departments"  /></template>
<ElTableColumn
        prop="trainingName"
        label="培训"
        min-width="240" /><ElTableColumn
        prop="employeeName"
        label="员工"
        width="110" /><ElTableColumn
        prop="department" :filter-keys="['department','deptId']" :filter-departments="departments"
        label="部门"
        min-width="150" /><ElTableColumn :sort-value="row => row.files?.length ?? 0" :filter-keys="['files']" label="报告附件" min-width="230"
        ><template #default="{ row }"
          ><div v-if="row.files.length">
            {{ row.files[0].name
            }}<small>共 {{ row.files.length }} 个文件</small>
          </div>
          <span v-else class="muted">未上传（选填）</span></template
        ></ElTableColumn
      ><ElTableColumn :sort-keys="['archived']" :sort-labels="{true:'已归档',false:'未归档'}" label="归档状态" width="110"
        ><template #default="{ row }"
          ><ElTag :type="row.archived ? 'success' : 'info'">{{
            row.archived ? '已归档' : '未归档'
          }}</ElTag></template
        ></ElTableColumn
      ><ElTableColumn label="操作" width="120" fixed="right"
        ><template #default="{ row }"
          ><ElButton link type="primary" @click="open(row)">{{
            row.canEdit
              ? row.files.length
                ? '维护报告'
                : '上传报告'
              : '查看报告'
          }}</ElButton></template
        ></ElTableColumn
      ><template #empty
        ><ElEmpty
          description="暂无符合条件的培训报告"
          :image-size="60" /></template
    ></ListTable>
    <template #dialogs
      ><ElDialog :read-only="!!selected && !selected.canEdit && !saving"
        v-model="dialog"
        :title="`${selected?.trainingName || ''} · ${selected?.employeeName || ''}`"
        width="min(800px,95vw)"

        :show-close="!saving"
        :close-on-press-escape="!saving"
        ><TrainingMaterials
          v-if="dialog && selected"
          ref="editor"
          title="学习报告"
          :initial="selected.files"
          :editable="selected.canEdit"
          :busy="saving"
          upload-base="/oa/training-report-uploads"
          :download-base="`/oa/learning/reports/${selected.trainingId}/${selected.employeeId}/files`"
        /><template #footer
          ><ElButton :disabled="saving" @click="dialog = false">关闭</ElButton
          ><ElButton :icon="actionIcons.save"
            v-if="selected?.canEdit"
            type="primary"
            :loading="saving"
            @click="save"
            >保存报告</ElButton
          ></template
        ></ElDialog
      ></template
    >
  </RbacPage>
</template>
<style scoped>
.report-filters {
  display: flex;
  gap: 16px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.muted,
small {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
small {
  display: block;
  margin-top: 5px;
}
</style>
