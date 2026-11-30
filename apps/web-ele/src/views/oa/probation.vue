<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import type { ColumnSort } from '#/components/dense-table/context';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, onActivated, onMounted, ref } from 'vue';
import {
  ElButton,
  ElEmpty,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElTag,
} from 'element-plus';
import { oaApi, type OaRow } from '#/api/oa';
import RbacPage from '../rbac/RbacPage.vue';
const columnFilters = ref<ColumnFilter[]>([]);
const rows = ref<OaRow[]>([]),
  query = ref(''),
  page = ref(1),
  total = ref(0);
const loading = ref(false),
  saving = ref(false),
  failure = ref('');
const canConfirm = (row: OaRow) =>
  row.status === 'probation' && row._access.writable.includes('status');
const positionOptions = ref<string[]>([]);
const departmentNames = ref<Record<string, string>>({});
const description = computed(
  () => '办理试用期员工转正，确认后同步员工档案为正式在职。',
);
async function refresh() {
  loading.value = true;
  failure.value = '';
  try {
    const [result, context] = await Promise.all([
      oaApi.list('employees', {
        status: 'probation',
        q: query.value.trim(),
        deptId: department.value, includeChildren: includeChildren.value, size: listPageSize.value, page: page.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
      }),
      oaApi.context(),
    ]);
    rows.value = result.items;
    total.value = result.total;
    positionOptions.value = [...new Set(context.employeePositions.map(p => p.name))];
    departmentNames.value = Object.fromEntries(
      context.depts.map((dept) => [dept.id, dept.name]),
    );
    if (!result.items.length && page.value > 1) {
      page.value--;
      await refresh();
    }
  } catch {
    failure.value = '加载失败，请重试。';
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}
function search() {
  page.value = 1;
  void refresh();
}
async function confirm(row: OaRow) {
  try {
    await ElMessageBox.confirm(
      `确认将“${row.name || '该员工'}”由试用期转为正式在职？`,
      '确认员工转正',
      {
        confirmButtonText: '确认转正',
        cancelButtonText: '取消',
        type: 'warning',
      },
    );
  } catch {
    return;
  }
  saving.value = true;
  try {
    await oaApi.confirmEmployee(row.id);
    ElMessage.success('转正成功，员工档案已更新');
    await refresh();
  } catch {
    /* API displays the validation error. */
  } finally {
    saving.value = false;
  }
}
onMounted(refresh);
onActivated(() => {
  if (!loading.value) void refresh();
});
const columnSort=ref('');
function onColumnSort(sort: ColumnSort | null){columnSort.value=sort ? JSON.stringify(sort) : '';page.value=1;void refresh();}
const listPageSize = useListPageSize();
const { department, departments: departmentOptions, includeChildren } = useDepartmentFilter();
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ department, includeChildren, query });
</script>
<template>
  <RbacPage
    title="员工转正"
    :description="description"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >

    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" v-model:page="page" v-model:page-size="listPageSize" :remote-total="total" @page-change="refresh" @size-change="refresh" table-key="probation-1" remote-sort @column-sort="onColumnSort" v-loading="loading" :data="rows" row-key="id" @filters-apply="applyFilterDraft(); search()" @filters-reset="query = ''; department = ''; includeChildren = true; search(); resetFilterDraft()">
<template #filter-prefix><DepartmentFilter data-filter-key="deptId"  v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren" :departments="departmentOptions"  />
<ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
        v-model="filterDraft.query"
        placeholder="搜索姓名、工号或岗位"
        clearable
        style="max-width: 320px"
        @keyup.enter="applyFilterDraft(); search()"

      /></template>

      <ElTableColumn
        prop="name"
        label="员工姓名"
        min-width="120"
      /><ElTableColumn prop="employeeNo" label="工号" min-width="110" />
      <ElTableColumn :sort-keys="['deptId']" :filter-departments="departmentOptions" :sort-labels="departmentNames" label="部门" min-width="150"
        ><template #default="{ row }">{{
          departmentNames[row.deptId] || row.deptId || '—'
        }}</template></ElTableColumn
      >
      <ElTableColumn
        prop="position"
        label="岗位"
        min-width="150"
      /><ElTableColumn prop="joinDate" label="入职日期" min-width="120" />
      <ElTableColumn :sort-keys="['status']" :sort-labels="{probation:'试用期'}" label="在职状态" width="110"
        ><template #default
          ><ElTag type="warning">试用期</ElTag></template
        ></ElTableColumn
      >
      <ElTableColumn label="操作" width="130" fixed="right"
        ><template #default="{ row }"
          ><ElButton
            v-if="canConfirm(row as OaRow)"
            link
            type="primary"
            :disabled="saving"
            @click="confirm(row as OaRow)"
            >确认转正</ElButton
          ><span v-else>只读</span></template
        ></ElTableColumn
      >
      <template #empty
        ><ElEmpty description="暂无符合条件的试用期员工" :image-size="70"
      /></template>
    </ListTable>

  </RbacPage>
</template>
<style scoped>
.filters {
  margin-bottom: 12px;
}
</style>
