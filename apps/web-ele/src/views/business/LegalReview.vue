<script setup lang="ts">
import { ref } from 'vue';
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage, ElRadio, ElRadioGroup } from 'element-plus';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { requestClient } from '#/api/request';
import type { BusinessRow } from '#/api/business';
import { bt } from '#/locales/business';
const props=defineProps<{moduleKey:string;record:BusinessRow}>();
const emit=defineEmits<{changed:[]}>();
const open=ref(false),saving=ref(false),decision=ref('pass'),note=ref('');
function start(){decision.value='pass';note.value='';open.value=true;}
async function save(){
  if(saving.value)return;
  if(!note.value.trim()){ElMessage.warning(bt('请填写审查意见'));return;}
  saving.value=true;
  try{await requestClient.post(`/business/${props.moduleKey}/${props.record.id}/legal-review`,{version:props.record.version,decision:decision.value,note:note.value.trim()});open.value=false;ElMessage.success(bt('法务审查意见已保存'));emit('changed');}
  catch{/* Request client presents the server's permission or version error. */}
  finally{saving.value=false;}
}
</script>
<template>
  <ElButton v-if="record._access.legalReview" type="primary" plain @click="start">{{ bt('法务审查') }}</ElButton>
  <ElDialog v-model="open" :title="bt('法务审查')" width="min(620px, 95vw)" append-to-body :close-on-click-modal="false">
    <p>{{ bt('审查通过仅记录法务意见；商务审批、签署和付款仍按各自流程办理。退回将恢复为草稿。') }}</p>
    <ElForm label-position="top">
      <ElFormItem :label="bt('审查结果')"><ElRadioGroup v-model="decision"><ElRadio value="pass">{{ bt('审查通过') }}</ElRadio><ElRadio value="return">{{ bt('退回修改') }}</ElRadio></ElRadioGroup></ElFormItem>
      <ElFormItem :label="bt('审查意见')" required><ElInput v-model="note" type="textarea" :rows="5" :maxlength="4000" :aria-label="bt('审查意见')" /></ElFormItem>
    </ElForm>
    <template #footer><ElButton @click="open=false">{{ bt('取消') }}</ElButton><ElButton type="primary" :loading="saving" @click="save">{{ bt('保存审查意见') }}</ElButton></template>
  </ElDialog>
</template>
