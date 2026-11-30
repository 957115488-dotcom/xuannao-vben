<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { ElAlert, ElButton } from 'element-plus';
import { requestClient } from '#/api/request';
const props=defineProps<{contractId:string}>();
const data=ref<any>(); const loading=ref(false); const error=ref('');
const money=(value:number)=>Number(value || 0).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
async function load(){loading.value=true;error.value='';try{data.value=await requestClient.get(`/business/contracts/${props.contractId}/payments`);}catch(e:any){error.value=e.message || '付款计划加载失败';}finally{loading.value=false;}}
const statuses:Record<string,string>={draft:'草稿',pending:'待审批',approved:'已批准',completed:'历史已收',cancelled:'已取消'};
watch(()=>props.contractId,()=>{data.value=undefined;void load();});onMounted(load);
</script>
<template>
  <section class="contract-payments">
    <header><h3>合同付款计划与回款</h3><ElButton :loading="loading" @click="load">刷新回款</ElButton></header>
    <ElAlert v-if="error" :title="error" type="error" :closable="false" />
    <template v-if="data">
      <p>{{ data.contract.name }} · 合同金额 ¥ {{ money(data.contract.amount) }}</p>
      <div class="payment-totals"><span v-for="(label,key) in {planned:'计划金额',receivable:'已记账应收',paid:'实收净额',unpaid:'未收金额',overdue:'逾期金额'}" :key="key">{{ label }}<strong>¥ {{ money(data.summary[key]) }}</strong></span></div>
      <p class="muted">{{ data.scope }}</p>
      <nav><RouterLink v-if="data.canCreate" :to="`/business/sales/collections?create=1&contractId=${encodeURIComponent(contractId)}`">新增付款节点 →</RouterLink><RouterLink v-if="data.canAmend" :to="`/business/sales/contractamendments?create=1&contractId=${encodeURIComponent(contractId)}`">调整金额或终止合同 →</RouterLink></nav>
      <article v-for="plan in data.plans" :key="plan.id">
        <header><RouterLink :to="`/business/sales/collections?recordId=${encodeURIComponent(plan.id)}`">{{ plan.name || '授权付款计划' }}</RouterLink><span>{{ statuses[plan.status] || '状态不可见' }}</span></header>
        <p>{{ plan.installmentType || '未分类' }} · 到期 {{ plan.dueDate || '不可见' }} · ¥ {{ typeof plan.amount==='number'?money(plan.amount):'不可见' }}</p>
        <p v-if="plan.settlementSummary && plan.settlementSummary!=='***'">{{ plan.settlementSummary.reason }}；已收 ¥ {{ money(plan.settlementSummary.paid) }}，未收 ¥ {{ money(plan.settlementSummary.remaining) }}</p>
        <RouterLink v-if="plan.canGenerate" :to="`/business/finance/receivables?sourceId=${encodeURIComponent(plan.id)}`">生成财务应收 →</RouterLink>
        <p v-for="bill in plan.financeLinks" :key="bill.id"><RouterLink :to="bill.path">查看应收：{{ bill.name }}</RouterLink></p>
        <p v-for="receipt in plan.receipts" :key="receipt.id+receipt.billId"><RouterLink :to="receipt.path">{{ receipt.date }} · {{ receipt.refund?'退款':'收款' }} ¥ {{ money(receipt.amount) }} · {{ receipt.reference }}</RouterLink></p>
        <div v-if="Array.isArray(plan.reminderHistory) && plan.reminderHistory.length"><strong>催收记录</strong><p v-for="(reminder,index) in plan.reminderHistory" :key="index">{{ reminder.at }} · {{ reminder.actor }} → {{ reminder.contact }}：{{ reminder.note }}</p></div>
      </article>
      <p v-if="!data.plans.length">尚无可见付款计划</p>
    </template>
  </section>
</template>
<style scoped>.contract-payments{margin:20px 0}header{display:flex;align-items:center;justify-content:space-between;gap:12px}nav{display:flex;gap:16px;margin:16px 0}.payment-totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}.payment-totals span{padding:12px;background:var(--el-fill-color-light);border-radius:6px}.payment-totals strong{display:block;margin-top:8px}article{border:1px solid var(--el-border-color);padding:14px;margin:12px 0;border-radius:6px}.muted{color:var(--el-text-color-secondary);font-size:12px}</style>
