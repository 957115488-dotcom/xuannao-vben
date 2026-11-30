<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';

import DepartmentSelect from '../business/DepartmentSelect.vue';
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
  ElSwitch,
  ElTag,
} from 'element-plus';
import RbacPage from './RbacPage.vue';
import { computed, onMounted, ref } from 'vue';
import type { User } from '#/api/rbac';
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
  roleName,
} = useRbacContext(true);
const userOpen = ref(false);
const user = ref<User>({
  id: '',
  username: '',
  realName: '',
  enabled: true,
  deptId: '',
  roleIds: [],
});
function editUser(value?: User) {
  user.value = value
    ? { ...clone(value), password: '' }
    : {
        id: '',
        username: '',
        realName: '',
        enabled: true,
        deptId: context.value?.depts[0]?.id || '',
        roleIds: [],
        password: '',
      };
  userOpen.value = true;
}
async function save() {
  if (!user.value.username.trim() || !user.value.realName.trim()) {
    ElMessage.warning('请填写必填项');
    return;
  }
  if (await saveRecord('users', user.value)) userOpen.value = false;
}
onMounted(refresh);
const listQuery = ref('');
const listRows = computed(() => (context.value?.users || []).filter(r => [r.username,r.realName,deptName(r.deptId),...r.roleIds.map(roleName)].some(v => String(v || '').toLowerCase().includes(listQuery.value.trim().toLowerCase()))));
const { draft: filterDraft, apply: applyFilters, reset: resetDraft } = useFilterDraft({ listQuery });
function resetFilters() { listQuery.value = ''; resetDraft(); }
</script>

<template>
  <RbacPage
    title="用户管理"
    description="管理账号、所属部门与角色分配。"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton :icon="actionIcons.add" v-if="context" type="primary" @click="editUser()"
        >新增用户</ElButton
      ></template
    >
    <template v-if="context">

      <ListTable v-loading="loading" table-key="users-1" :data="listRows" row-key="id"
         @filters-apply="applyFilters" @filters-reset="resetFilters">
<template #filter-prefix><ElInput data-filter-key="listQuery" v-model="filterDraft.listQuery" :prefix-icon="actionIcons.search" clearable placeholder="搜索列表内容" aria-label="搜索列表内容" @keyup.enter="applyFilters" /></template>
<ElTableColumn prop="username" label="账号" /><ElTableColumn
          prop="realName"
          label="姓名"
        /><ElTableColumn :sort-keys="['deptId']" :filter-departments="context.depts" :sort-value="row => deptName(row.deptId)" label="部门"
          ><template #default="{ row }">{{
            deptName(row.deptId)
          }}</template></ElTableColumn
        ><ElTableColumn :sort-keys="['roleIds']" :filter-options="context.roles.map(r => ({value:r.id,label:r.name}))" :sort-value="row => row.roleIds.map((id: string) => roleName(id)).join(' ')" label="角色" min-width="190"
          ><template #default="{ row }"
            ><ElTag v-for="rid in row.roleIds" :key="rid" class="mr-2" disable-transitions>{{
              roleName(rid)
            }}</ElTag></template
          ></ElTableColumn
        ><ElTableColumn :sort-keys="['enabled']" :sort-labels="{true:'启用',false:'停用'}" label="状态" width="80"
          ><template #default="{ row }"><ElTag :type="row.enabled ? 'success' : 'info'">{{
            row.enabled ? '启用' : '停用'
          }}</ElTag></template></ElTableColumn
        ><ElTableColumn label="操作" width="180"
          ><template #default="{ row }"
            ><span v-if="row.username === 'vben'" class="muted">内置管理员</span
            ><template v-else
              ><ElButton :icon="actionIcons.edit" link type="primary" @click="editUser(row as User)"
                >编辑</ElButton
              ><ElButton :icon="actionIcons.remove"
                link
                type="danger"
                @click="remove('users', row.id, row.realName)"
                >删除</ElButton
              ></template
            ></template
          ></ElTableColumn
        ></ListTable
      >
    </template>
    <template #dialogs>
      <ElDialog
        v-model="userOpen"
        :title="user.id ? '编辑用户' : '新增用户'"
        width="min(520px, 94vw)"
        ><ElForm label-position="top"
          ><ElFormItem label="账号 *"
            ><ElInput v-model="user.username" /></ElFormItem
          ><ElFormItem label="姓名 *"
            ><ElInput v-model="user.realName" /></ElFormItem
          ><ElFormItem
            :label="user.id ? '重设密码（留空不修改）' : '密码 *（至少 8 位）'"
            ><ElInput
              v-model="user.password"
              type="password"
              show-password
              autocomplete="new-password" /></ElFormItem
          ><ElFormItem label="部门"
            ><DepartmentSelect v-model="user.deptId" :departments="context?.depts || []" /></ElFormItem
          ><ElFormItem label="角色"
            ><ElSelect v-model="user.roleIds" multiple
              ><ElOption
                v-for="r in context?.roles"
                :key="r.id"
                :label="r.name"
                :value="r.id" /></ElSelect></ElFormItem
          ><ElFormItem label="启用用户"
            ><ElSwitch v-model="user.enabled" /></ElFormItem></ElForm
        ><template #footer
          ><ElButton @click="userOpen = false">取消</ElButton
          ><ElButton :icon="actionIcons.save" type="primary" :loading="saving" @click="save"
            >保存</ElButton
          ></template
        ></ElDialog
      >
    </template>
  </RbacPage>
</template>
