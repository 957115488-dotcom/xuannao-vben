<script setup lang="ts">
import { ref } from 'vue';
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElMessage } from 'element-plus';
import { requestClient } from '#/api/request';
import { useAuthStore } from '#/store';
const auth = useAuthStore();
const open = ref(false), saving = ref(false);
const current = ref(''), password = ref(''), confirm = ref('');
function show() { current.value = password.value = confirm.value = ''; open.value = true; }
async function save() {
  if (!current.value || password.value !== confirm.value) { ElMessage.warning('请填写当前密码，并确保两次新密码一致'); return; }
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/.test(password.value)) { ElMessage.warning('新密码需为 8–128 位，包含大小写字母、数字和特殊字符'); return; }
  saving.value = true;
  try {
    await requestClient.post('/auth/change-password', { currentPassword: current.value, newPassword: password.value });
    current.value = password.value = confirm.value = ''; open.value = false;
    ElMessage.success('密码已修改，请重新登录');
    await auth.logout(false);
  } finally { saving.value = false; }
}
defineExpose({ show });
</script>
<template>
  <ElButton text @click="show">修改密码</ElButton>
  <ElDialog v-model="open" title="修改登录密码" width="min(460px, 94vw)" :close-on-click-modal="false" :show-close="!saving" @closed="current = password = confirm = ''">
    <ElAlert title="修改后所有已登录设备需要重新登录。" type="info" :closable="false" />
    <ElForm label-position="top" :disabled="saving" @submit.prevent="save">
      <ElFormItem label="当前密码"><ElInput v-model="current" type="password" show-password autocomplete="current-password" /></ElFormItem>
      <ElFormItem label="新密码"><ElInput v-model="password" type="password" show-password autocomplete="new-password" /></ElFormItem>
      <ElFormItem label="确认新密码"><ElInput v-model="confirm" type="password" show-password autocomplete="new-password" /></ElFormItem>
    </ElForm>
    <template #footer><ElButton :disabled="saving" @click="open = false">取消</ElButton><ElButton type="primary" :loading="saving" @click="save">保存密码</ElButton></template>
  </ElDialog>
</template>
