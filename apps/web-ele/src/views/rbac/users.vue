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
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import RbacPage from './RbacPage.vue';
import { onMounted, ref } from 'vue';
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
      ><ElButton v-if="context" type="primary" @click="editUser()"
        >新增用户</ElButton
      ></template
    >
    <template v-if="context">
      <ElTable :data="context.users"
        ><ElTableColumn prop="username" label="账号" /><ElTableColumn
          prop="realName"
          label="姓名"
        /><ElTableColumn label="部门"
          ><template #default="{ row }">{{
            deptName(row.deptId)
          }}</template></ElTableColumn
        ><ElTableColumn label="角色" min-width="190"
          ><template #default="{ row }"
            ><ElTag v-for="rid in row.roleIds" :key="rid" class="mr-2">{{
              roleName(rid)
            }}</ElTag></template
          ></ElTableColumn
        ><ElTableColumn label="状态" width="80"
          ><template #default="{ row }">{{
            row.enabled ? '启用' : '停用'
          }}</template></ElTableColumn
        ><ElTableColumn label="操作" width="150"
          ><template #default="{ row }"
            ><span v-if="row.id === 'u-vben'" class="muted">内置管理员</span
            ><template v-else
              ><ElButton link type="primary" @click="editUser(row as User)"
                >编辑</ElButton
              ><ElButton
                link
                type="danger"
                @click="remove('users', row.id, row.realName)"
                >删除</ElButton
              ></template
            ></template
          ></ElTableColumn
        ></ElTable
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
            ><ElSelect v-model="user.deptId"
              ><ElOption
                v-for="d in context?.depts"
                :key="d.id"
                :label="d.name"
                :value="d.id" /></ElSelect></ElFormItem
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
          ><ElButton type="primary" :loading="saving" @click="save"
            >保存</ElButton
          ></template
        ></ElDialog
      >
    </template>
  </RbacPage>
</template>
