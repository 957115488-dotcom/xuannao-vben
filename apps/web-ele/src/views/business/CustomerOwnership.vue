<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { ref } from 'vue';
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage, ElOption, ElSelect, ElEmpty } from 'element-plus';
import { requestClient } from '#/api/request';
import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { confirmDiscard } from './confirm-discard';
const props = defineProps<{ customerId: string; claimRevision?: number; label?: string }>();
const emit = defineEmits<{ changed: [] }>();
interface Ownership { revision:number; pool:string; owner:string; canRelease:boolean; canAssign:boolean; canClaim:boolean; targets:{id:string;name:string}[]; history:Record<string,string>[]; recovery?:{claimedAt:string;lastFollowUpAt:string;recycleAt:string;signed:boolean} }
const dateLabel=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
const open=ref(false), loading=ref(false), saving=ref(false), error=ref('');
const data=ref<Ownership>(), action=ref(''), reason=ref(''), ownerId=ref('');
async function close(done?: () => void) {
  if (!(await confirmDiscard(!!reason.value || !!ownerId.value, saving.value))) return;
  if (done) done(); else open.value=false;
}
async function start() {
  open.value=true; data.value=undefined; reason.value=''; ownerId.value=''; action.value=''; error.value='';
  if(props.claimRevision!==undefined) { action.value='claim'; return; }
  loading.value=true;
  try { data.value=await requestClient.get(`/crm/customers/${props.customerId}/ownership`); }
  catch {error.value='无法读取客户归属，请关闭后重试。';}
  finally {loading.value=false;}
}
async function submit() {
  if(!reason.value.trim() || (action.value==='assign'&&!ownerId.value)) {ElMessage.warning('请填写变更原因并选择负责人');return;}
  saving.value=true;
  try {await requestClient.post(`/crm/customers/${props.customerId}/${action.value}`,{revision:props.claimRevision??data.value?.revision,reason:reason.value,...(action.value==='assign'?{ownerId:ownerId.value}:{})}); open.value=false; ElMessage.success('客户归属已更新，交接记录已保存');emit('changed');}
  catch { /* request client displays conflicts and validation errors */ }
  finally {saving.value=false;}
}
</script>
<template>
  <ElButton @click="start">{{ label || (claimRevision!==undefined ? '捞取客户' : '归属与交接') }}</ElButton>
  <ElDialog v-model="open" :title="claimRevision!==undefined ? '领取公海客户' : '客户归属与交接'" width="min(800px,95vw)" append-to-body :close-on-click-modal="!action" :before-close="close" :close-on-press-escape="!saving">
    <p v-if="loading">正在读取客户归属…</p><ElEmpty v-else-if="error" :description="error" />
    <template v-else-if="data || claimRevision!==undefined">
      <p v-if="data">当前归属：{{data.pool}} · {{data.owner}}</p>
      <p v-if="data?.recovery" class="ownership-hint">{{data.recovery.signed?'已签约，不参与未签约客户自动回收':`预计回收：${dateLabel(data.recovery.recycleAt)} · ${data.recovery.lastFollowUpAt?'最后跟进：'+dateLabel(data.recovery.lastFollowUpAt):'尚未跟进，按捞取时间起算'}`}}</p>
      <p v-if="claimRevision!==undefined" class="ownership-hint">未签约客户从最后有效跟进起满一个月自动回到公海；尚未跟进的，从捞取时间起算。</p>
      <ElForm label-position="top">
        <ElFormItem v-if="data" label="操作"><ElSelect v-model="action" placeholder="选择操作"><ElOption v-if="data.canAssign" label="分配 / 转交负责人" value="assign" /><ElOption v-if="data.canRelease" label="释放至公海" value="release" /><ElOption v-if="data.canClaim" label="领取客户" value="claim" /></ElSelect></ElFormItem>
        <template v-if="action">
          <ElFormItem v-if="action==='assign'" label="新负责人" required><ElSelect v-model="ownerId" filterable placeholder="选择授权范围内的负责人"><ElOption v-for="member in data?.targets" :key="member.id" :label="member.name" :value="member.id" /></ElSelect></ElFormItem>
          <ElFormItem label="变更原因 / 交接说明" required><ElInput v-model="reason" type="textarea" :rows="3" :maxlength="2000" /></ElFormItem>
        </template>
      </ElForm>
      <template v-if="data"><h3>归属变更记录</h3><ListTable :data="data.history" table-key="customer-ownership"><ElTableColumn prop="at" label="时间" min-width="190" /><ElTableColumn prop="actor" label="办理人" /><ElTableColumn prop="action" label="操作" min-width="140" /><ElTableColumn prop="fromName" label="原归属" /><ElTableColumn prop="toName" label="新归属" /><ElTableColumn prop="reason" label="原因" min-width="220" /></ListTable></template>
    </template>
    <template #footer><ElButton :disabled="saving" @click="close()">关闭</ElButton><ElButton v-if="action" type="primary" :loading="saving" @click="submit">确认{{action==='claim'?'领取':action==='release'?'释放':'转交'}}</ElButton></template>
  </ElDialog>
</template>
<style scoped>.ownership-hint { color:var(--el-text-color-secondary); line-height:1.8; margin:12px 0; }</style>
