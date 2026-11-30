<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';

import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  } from 'element-plus';
import RbacPage from './RbacPage.vue';
import { computed, onMounted, ref } from 'vue';
import type { Dept } from '#/api/rbac';
import { clone, useRbacContext } from './useRbacContext';
const {
  context,
  loading,
  saving,
  failure,
  refresh,
  saveRecord,
  remove,
  deptName,
} = useRbacContext(true);
const deptOpen = ref(false);
const dept = ref<Dept>({ id: '', name: '', parentId: '' });
function editDept(value?: Dept) {
  dept.value = value ? clone(value) : { id: '', name: '', parentId: context.value?.depts.find(d => !d.parentId)?.id || '' };
  deptOpen.value = true;
}
async function save() {
  if (!dept.value.name.trim()) {
    ElMessage.warning('请填写必填项');
    return;
  }
  if (await saveRecord('depts', dept.value)) deptOpen.value = false;
}
onMounted(refresh);
const listQuery = ref('');
const listRows = computed(() => (context.value?.depts || []).filter(row => [row.name, deptName(row.parentId)].some(value => value.toLowerCase().includes(listQuery.value.trim().toLowerCase()))));
const { draft: filterDraft, apply: applyFilters, reset: resetDraft } = useFilterDraft({ listQuery });
function resetFilters() { listQuery.value = ''; resetDraft(); }
</script>

<template>
  <RbacPage
    title="部门管理"
    description="维护组织层级，作为部门数据范围的依据。"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton :icon="actionIcons.add" v-if="context" type="primary" @click="editDept()"
        >新增部门</ElButton
      ></template
    >
    <template v-if="context">

      <ListTable v-loading="loading" table-key="depts-1" :data="listRows"
         @filters-apply="applyFilters" @filters-reset="resetFilters">
<template #filter-prefix><ElInput data-filter-key="listQuery" v-model="filterDraft.listQuery" :prefix-icon="actionIcons.search" clearable placeholder="搜索部门名称" aria-label="搜索部门名称" @keyup.enter="applyFilters" /></template>
<ElTableColumn prop="name" :filter-keys="['id']" :filter-departments="context.depts" label="部门" /><ElTableColumn :sort-keys="['parentId']" :filter-departments="context.depts"
          label="上级部门"
          ><template #default="{ row }">{{
            row.parentId ? deptName(row.parentId) : '根部门'
          }}</template></ElTableColumn
        ><ElTableColumn label="操作" width="180"
          ><template #default="{ row }"
            ><template v-if="row.parentId"
              ><ElButton :icon="actionIcons.edit" link type="primary" @click="editDept(row as Dept)"
                >编辑</ElButton
              ><ElButton :icon="actionIcons.remove"
                link
                type="danger"
                @click="remove('depts', row.id, row.name)"
                >删除</ElButton
              ></template
            ></template
          ></ElTableColumn
        ></ListTable
      >
    </template>
    <template #dialogs>
      <ElDialog v-model="deptOpen" title="部门设置" width="min(480px, 94vw)"
        ><ElForm label-position="top"
          ><ElFormItem label="部门名称 *"
            ><ElInput v-model="dept.name" /></ElFormItem
          ><ElFormItem label="上级部门"
            ><ElSelect v-model="dept.parentId"
              ><ElOption
                v-for="d in context?.depts.filter((d) => d.id !== dept.id)"
                :key="d.id"
                :label="d.name"
                :value="d.id" /></ElSelect></ElFormItem></ElForm
        ><template #footer
          ><ElButton @click="deptOpen = false">取消</ElButton
          ><ElButton :icon="actionIcons.save" type="primary" :loading="saving" @click="save"
            >保存</ElButton
          ></template
        ></ElDialog
      >
    </template>
  </RbacPage>
</template>
