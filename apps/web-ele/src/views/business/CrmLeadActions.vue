<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { computed, ref } from 'vue';
import { ElButton, ElForm, ElFormItem, ElMessage, ElOption, ElSelect, ElRadioGroup, ElRadioButton } from 'element-plus';
import { requestClient } from '#/api/request';
import type { BusinessContext, BusinessRow } from '#/api/business';
const props=defineProps<{record:BusinessRow;context?:BusinessContext}>();
const emit=defineEmits<{changed:[]}>();
const open=ref(false),saving=ref(false),mode=ref('existing'),customerId=ref('');
const enabled=computed(()=>['draft','active'].includes(props.record.status||'')&&props.record._access.writable.includes('name'));
async function submit(){if(mode.value==='existing'&&!customerId.value){ElMessage.warning('请选择客户');return;}saving.value=true;try{await requestClient.post(`/crm/leads/${props.record.id}/convert`,{version:props.record.version,...(mode.value==='new'?{newCustomer:true}:{customerId:customerId.value})});open.value=false;ElMessage.success('线索已转为商机，可在关联业务中继续办理');emit('changed');}catch{/* shown globally */}finally{saving.value=false;}}
</script>
<template>
 <ElButton v-if="enabled" type="primary" @click="open=true;customerId='';mode='existing'">转为客户商机</ElButton>
 <ElDialog v-model="open" title="线索转化为商机" width="min(620px,95vw)" append-to-body :close-on-click-modal="false">
  <p>商机带入线索名称、需求、预计金额、成交日期和经办人。已有企业客户请直接关联，避免重复建档。</p>
  <ElForm label-position="top"><ElFormItem label="客户档案"><ElRadioGroup v-model="mode"><ElRadioButton value="existing">关联已有客户</ElRadioButton><ElRadioButton value="new">新建企业客户</ElRadioButton></ElRadioGroup></ElFormItem>
  <ElFormItem v-if="mode==='existing'" label="企业客户" required><ElSelect v-model="customerId" filterable placeholder="选择已领取的有效客户"><ElOption v-for="customer in context?.relations.convertedCustomerId || []" :key="customer.id" :label="customer.name" :value="customer.id" /></ElSelect></ElFormItem>
  <p v-else>新建企业：{{record.companyName}}，联系人：{{record.contactName}}。客户归属当前建档人，转化后可在客户模块交接。</p></ElForm>
  <template #footer><ElButton @click="open=false">取消</ElButton><ElButton type="primary" :loading="saving" @click="submit">确认转化</ElButton></template>
 </ElDialog>
</template>
