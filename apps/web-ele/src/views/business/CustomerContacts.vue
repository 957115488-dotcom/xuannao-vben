<script setup lang="ts">
import { ElButton, ElInput } from 'element-plus';
interface Contact { name: string; position: string; phone: string; email: string; role: string }
const model = defineModel<Contact[]>({ default: () => [] });
const columns = { name: '姓名', position: '职务', phone: '电话', email: '邮箱', role: '业务角色（决策 / 使用 / 付款等）' };
function add() { model.value = [...model.value, { name: '', position: '', phone: '', email: '', role: '' }]; }
</script>
<template>
  <div class="contacts-editor">
    <fieldset v-for="(contact, index) in model" :key="index">
      <legend>联系人 {{ index + 1 }}</legend>
      <label v-for="(label, key) in columns" :key="key" :class="{'contact-role': key === 'role'}">{{ label }}<ElInput v-model="contact[key]" :aria-label="label" :maxlength="200" /></label>
      <ElButton type="danger" link @click="model = model.filter((_, i) => i !== index)">移除联系人</ElButton>
    </fieldset>
    <ElButton :disabled="model.length >= 100" @click="add">添加联系人</ElButton>
  </div>
</template>
<style scoped>
.contacts-editor { width: 100%; }
fieldset { border: 1px solid var(--el-border-color); border-radius: 8px; padding: 12px; margin-bottom: 12px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
.contact-role { grid-column: 1 / -1; }
label { display: grid; gap: 4px; }
@media (max-width: 640px) { fieldset { grid-template-columns: minmax(0, 1fr); } }
</style>
