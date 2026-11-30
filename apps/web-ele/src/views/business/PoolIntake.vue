<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage, ElOption, ElSelect } from 'element-plus';
import Dialog from '#/components/people-office/PeopleOfficeDialog';
import { actionIcons } from '#/components/people-office/icons';
import { api } from '#/api/rbac';
import { requestClient } from '#/api/request';
import CustomerContacts from './CustomerContacts.vue';
import { confirmDiscard } from './confirm-discard';
const props = defineProps<{ category?: 'general'|'won'|'quality' }>();
const emit = defineEmits<{ changed: [] }>();
const permitted = ref<string[]>([]), open = ref(false), saving = ref(false);
const form = ref<Record<string, any>>({}), baseline = ref('');
const allowed = computed(() => permitted.value.includes('name'));
const can = (key: string) => permitted.value.includes(key);
const textFields = {name:'客户名称',industry:'行业',region:'地区',customerSource:'客户来源',phone:'企业联系电话',email:'企业邮箱'};
onMounted(async () => {try {const context=await api.context();const policy=context.createFields.customer;permitted.value=policy?.allowed?policy.writable:[];} catch {permitted.value=[];}});
function openAssistant() { window.dispatchEvent(new Event('xuannao:assistant-open')); }
function start() {
  form.value={name:'',industry:'',region:'',customerSource:'电销录入',phone:'',email:'',notes:'',contacts:[],customerLevel:props.category==='quality'?'重点客户':'一般客户',customerPhase:props.category==='won'?'合作客户':'潜在客户'};
  baseline.value=JSON.stringify(form.value);open.value=true;
}
async function close(done?:()=>void) {
  if(!(await confirmDiscard(JSON.stringify(form.value)!==baseline.value,saving.value)))return;
  if(done)done();else open.value=false;
}
async function save() {
  if(!form.value.name?.trim()){ElMessage.warning('请填写客户名称');return;}
  saving.value=true;
  try {
    const payload=Object.fromEntries(Object.entries(form.value).filter(([key])=>can(key)));
    await requestClient.post('/crm/customers/intake',payload);
    open.value=false;ElMessage.success('已录入公海，等待销售人员捞取');emit('changed');
  } catch { /* Shared client presents validation errors. */ }
  finally {saving.value=false;}
}
</script>
<template>
  <ElButton v-if="allowed" type="primary" :icon="actionIcons.add" @click="start">录入客户</ElButton>
  <ElButton v-if="allowed" @click="openAssistant">AI 录入客户</ElButton>
  <Dialog v-model="open" title="录入公海客户" width="min(760px,95vw)" append-to-body :before-close="close" :close-on-click-modal="false" :close-on-press-escape="!saving">
    <ElForm label-position="top" class="pool-intake-form" @submit.prevent="save">
      <ElFormItem v-for="(label,key) in textFields" v-show="can(key)" :key="key" :label="label" :required="key==='name'"><ElInput v-model="form[key]" :aria-label="label" :maxlength="200" /></ElFormItem>
      <ElFormItem v-if="can('customerLevel')" label="客户等级"><ElSelect v-model="form.customerLevel" aria-label="客户等级"><ElOption v-for="value in ['一般客户','重点客户','战略客户']" :key="value" :label="value" :value="value" /></ElSelect></ElFormItem>
      <ElFormItem v-if="can('customerPhase')" label="客户阶段"><ElSelect v-model="form.customerPhase" aria-label="客户阶段"><ElOption v-for="value in ['潜在客户','合作客户','流失客户']" :key="value" :label="value" :value="value" /></ElSelect></ElFormItem>
      <ElFormItem v-if="can('contacts')" label="客户方联系人" class="full-width"><CustomerContacts v-model="form.contacts" /></ElFormItem>
      <ElFormItem v-if="can('notes')" label="备注" class="full-width"><ElInput v-model="form.notes" type="textarea" :rows="3" :maxlength="2000" /></ElFormItem>
    </ElForm>
    <template #footer><ElButton :disabled="saving" @click="close()">取消</ElButton><ElButton type="primary" :loading="saving" @click="save">保存到公海</ElButton></template>
  </Dialog>
</template>
<style scoped>
.pool-intake-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px}.full-width{grid-column:1/-1}
@media(max-width:640px){.pool-intake-form{grid-template-columns:minmax(0,1fr)}}
</style>
