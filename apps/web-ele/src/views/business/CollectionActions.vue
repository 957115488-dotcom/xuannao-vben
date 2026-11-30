<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import {computed,ref} from 'vue';
import {ElButton,ElForm,ElFormItem,ElInput,ElMessage} from 'element-plus';
import {requestClient} from '#/api/request';
import type {BusinessRow} from '#/api/business';
const props=defineProps<{record:BusinessRow}>();const emit=defineEmits<{changed:[]}>();
const open=ref(false),saving=ref(false),operation=ref('reminders'),note=ref(''),contact=ref('');
const canRemind=computed(()=>props.record._access.writable.includes('notes') || props.record.canRemind);
function start(op:string){operation.value=op;note.value='';contact.value='';open.value=true;}
async function save(){if(!note.value.trim() || operation.value==='reminders' && !contact.value.trim()){ElMessage.warning('请填写办理依据和沟通对象');return;}saving.value=true;try{await requestClient.post(`/business/collections/${props.record.id}/${operation.value}`,{version:props.record.version,note:note.value,...(operation.value==='reminders'?{contact:contact.value}:{})});open.value=false;emit('changed');}catch{/* request error displayed */}finally{saving.value=false;}}
</script>
<template><div class="collection-actions"><ElButton v-if="canRemind" @click="start('reminders')">登记催收</ElButton><ElButton v-if="record.canConfirmCondition" @click="start('confirm-condition')">确认其他约定条件已满足</ElButton><RouterLink v-if="record.canGenerateReceivable" :to="`/business/finance/receivables?sourceId=${encodeURIComponent(record.id)}`">生成财务应收 →</RouterLink></div>
<ElDialog v-model="open" :title="operation==='reminders'?'登记催收':'确认付款条件'" width="min(580px,95vw)" append-to-body><ElForm label-position="top"><ElFormItem v-if="operation==='reminders'" label="沟通对象" required><ElInput v-model="contact" :maxlength="200" /></ElFormItem><ElFormItem :label="operation==='reminders'?'催收情况与后续安排':'条件满足的确认依据'" required><ElInput v-model="note" type="textarea" :rows="5" :maxlength="2000" /></ElFormItem></ElForm><template #footer><ElButton @click="open=false">取消</ElButton><ElButton type="primary" :loading="saving" @click="save">确认</ElButton></template></ElDialog></template>
<style scoped>.collection-actions{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:16px 0}</style>
