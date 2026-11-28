<script setup lang="ts">
import {
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTable,
  ElTableColumn,
} from 'element-plus';
import RbacPage from './RbacPage.vue';
import { onMounted, ref } from 'vue';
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
const dept = ref<Dept>({ id: '', name: '', parentId: 'company' });
function editDept(value?: Dept) {
  dept.value = value ? clone(value) : { id: '', name: '', parentId: 'company' };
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
      ><ElButton v-if="context" type="primary" @click="editDept()"
        >新增部门</ElButton
      ></template
    >
    <template v-if="context">
      <ElTable :data="context.depts"
        ><ElTableColumn prop="name" label="部门" /><ElTableColumn
          label="上级部门"
          ><template #default="{ row }">{{
            row.parentId ? deptName(row.parentId) : '根部门'
          }}</template></ElTableColumn
        ><ElTableColumn label="操作" width="160"
          ><template #default="{ row }"
            ><template v-if="row.id !== 'company'"
              ><ElButton link type="primary" @click="editDept(row as Dept)"
                >编辑</ElButton
              ><ElButton
                link
                type="danger"
                @click="remove('depts', row.id, row.name)"
                >删除</ElButton
              ></template
            ></template
          ></ElTableColumn
        ></ElTable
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
          ><ElButton type="primary" :loading="saving" @click="save"
            >保存</ElButton
          ></template
        ></ElDialog
      >
    </template>
  </RbacPage>
</template>
