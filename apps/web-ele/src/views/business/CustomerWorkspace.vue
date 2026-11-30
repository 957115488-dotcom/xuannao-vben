<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';

import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElButton, ElInput, ElEmpty, ElDescriptions, ElDescriptionsItem } from 'element-plus';
import Dialog from '#/components/people-office/PeopleOfficeDialog';
import { api } from '#/api/rbac';
import { requestClient } from '#/api/request';
import RbacPage from '../rbac/RbacPage.vue';
import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { useListPageSize } from '#/components/dense-table/useListPageSize';
import CustomerOwnership from './CustomerOwnership.vue';
import PoolIntake from './PoolIntake.vue';
import CustomerDetailDrawer from './CustomerDetailDrawer.vue';
import { captureListScroll, consumeCustomerReturn, customerListMemory, restoreListScroll } from './customer-navigation';
const ownerOptions = ref<string[]>([]);
onMounted(async () => { if (props.view === 'assignments') { try { const context = await api.context(); ownerOptions.value = [...new Set(context.users.map(u => u.realName))]; } catch { error.value = '负责人选项加载失败，请刷新重试。'; } } });
const columnFilters = ref<ColumnFilter[]>([]);
const props=defineProps<{view:'pool'|'assignments'|'contacts'; poolCategory?: 'general'|'won'|'quality'}>();
const poolTitles = {general:'普通公海池',won:'成交公海池',quality:'优质公海池'};
const title = computed(() => props.view === 'pool' ? poolTitles[props.poolCategory || 'general'] : titles[props.view]);
const route = useRoute(), ownPath = route.path;
const customerPanel = ref<InstanceType<typeof CustomerDetailDrawer>>();
const pageRoot = ref<InstanceType<typeof RbacPage>>();
const poolSummary = ref<Record<string, any>>(), poolSummaryOpen = ref(false);
function showCustomer(row: Record<string, any>) {
  if (props.view !== 'contacts' && !row.canOpen) { poolSummary.value=row;poolSummaryOpen.value=true;return; }
  void customerPanel.value?.show(row.customerId || row.id, props.view === 'contacts' ? 'contacts' : 'basic');
}
function remember() { customerListMemory.set(ownPath, {q:q.value, draft:filterDraft.q, page:page.value, scroll:captureListScroll(pageRoot.value?.$el)}); }
function restore() { const saved=customerListMemory.get(ownPath);if(saved){q.value=saved.q;filterDraft.q=saved.draft;page.value=saved.page;} }
function openLinked() {
  if (route.path !== ownPath || !customerPanel.value) return;
  const returned = consumeCustomerReturn(ownPath);
  if (returned) {restore();void customerPanel.value.show(returned.id, returned.tab);return;}
  if(typeof route.query.recordId==='string') {restore();void customerPanel.value.show(route.query.recordId, typeof route.query.customerTab==='string'?route.query.customerTab:'basic');}
}
const titles={pool:'公海池',assignments:'捞取分配',contacts:'联系人名录'};
const descriptions={pool:'集中领取待开发客户。仅展示授权的企业基本信息，领取后进入客户档案开展业务。',assignments:'按授权范围分配客户负责人，保留每次领取、释放和转交的说明。',contacts:'从客户档案汇集联系人，按企业、姓名、职务或联系方式搜索；在客户档案统一维护。'};
const columns=computed(()=>props.view==='contacts'?{customerName:'企业客户',name:'联系人',position:'职务',role:'决策角色',phone:'电话',email:'邮箱'}:props.view==='pool'?{name:'企业客户',industry:'行业',customerLevel:'客户等级',customerPhase:'客户阶段',region:'地区'}:{name:'企业客户',owner:'客户负责人',pool:'归属类型',customerPhase:'客户阶段',lastFollowUpAt:'最后有效跟进',recycleAt:'预计回收时间'});
function cellValue(row:Record<string,any>,key:string) {
  if(['lastFollowUpAt','recycleAt'].includes(key)&&row[key])return new Date(row[key]).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
  return row[key] || '—';
}
const rows=ref<Record<string,any>[]>([]),total=ref(0),page=ref(1),size=useListPageSize(),q=ref(''),loading=ref(false),error=ref('');
let request=0;
async function load(){ const current=++request;loading.value=true;try{const r=await requestClient.get<{items:Record<string,any>[];total:number}>('/crm/customers',{params:{columnFilters:JSON.stringify(columnFilters.value),view:props.view,...(props.view==='pool'?{poolCategory:props.poolCategory || 'general'}:{}),q:q.value,page:page.value,size:size.value}});if(current===request){rows.value=r.items;total.value=r.total;error.value='';if(page.value>Math.max(1,Math.ceil(r.total/size.value))){page.value=Math.max(1,Math.ceil(r.total/size.value));await load();}}}catch{if(current===request){rows.value=[];total.value=0;error.value='读取失败，请刷新重试。';}}finally{if(current===request)loading.value=false;} }
function search(){page.value=1;void load();}
onMounted(() => window.addEventListener('xuannao:customer-created', refreshFromAssistant));
onBeforeUnmount(() => window.removeEventListener('xuannao:customer-created', refreshFromAssistant));
function refreshFromAssistant() { void load(); }
onMounted(async () => {restore();await load();await nextTick();restoreListScroll(pageRoot.value?.$el, customerListMemory.get(ownPath)?.scroll);openLinked();});
watch(() => route.fullPath, openLinked);
onActivated(openLinked);
const { draft: filterDraft, apply: applyFilters, reset: resetDraft } = useFilterDraft({ q });
function queryRecords() { applyFilters(); search(); }
function resetFilters() { q.value = ''; resetDraft(); search(); }
</script>
<template>
  <RbacPage ref="pageRoot" :title="title" :description="descriptions[view]" :loading="loading" :error="error" @refresh="load">
    <template #actions><PoolIntake v-if="view!=='contacts'" :category="poolCategory" @changed="load" /></template>

    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" v-loading="loading" v-model:page="page" v-model:page-size="size" :remote-total="total" :data="rows" :table-key="`customer-${view}`" row-key="id" @page-change="load" @size-change="load" @filters-apply="queryRecords" @filters-reset="resetFilters">
<template #filter-prefix><ElInput data-filter-key="__keyword" v-model="filterDraft.q" :prefix-icon="actionIcons.search" clearable :placeholder="view === 'contacts' ? '搜索客户、联系人或联系方式' : view === 'pool' ? '搜索客户名称、行业或地区' : '搜索客户或负责人'" aria-label="搜索客户资料" @keyup.enter="queryRecords" /></template>

      <ElTableColumn v-for="(label,key) in columns" :key="key" :prop="key" :filter-options="key === 'customerLevel' ? ['一般客户','重点客户','战略客户'] : key === 'customerPhase' ? ['潜在客户','合作客户','休眠客户','流失客户'] : key === 'pool' ? ['公海','专属'] : key === 'owner' ? ownerOptions : undefined" :filter-kind="['customerLevel','customerPhase','pool','owner'].includes(key) ? 'select' : undefined" :label="label" :min-width="['name','customerName','lastFollowUpAt','recycleAt'].includes(key)?200:140" show-overflow-tooltip><template #default="{row}"><ElButton v-if="key==='customerName'||key==='name'&&view!=='contacts'" link type="primary" @click="showCustomer(row)">{{row[key] || '—'}}</ElButton><span v-else>{{cellValue(row,key)}}</span></template></ElTableColumn>
      <ElTableColumn label="操作" fixed="right" min-width="220"><template #default="{row}"><div class="customer-actions"><CustomerOwnership v-if="view==='pool'&&row.canClaim" :customer-id="row.id" :claim-revision="row.revision" @changed="load" /><CustomerOwnership v-if="view==='assignments'" :customer-id="row.id" :claim-revision="row.canOpen ? undefined : row.revision" :label="row.pool === '公海' ? '捞取 / 分配' : '分配 / 转交'" @changed="load" /><ElButton link type="primary" @click="showCustomer(row)">{{view==='contacts'?'查看 / 维护联系人':'查看客户'}}</ElButton></div></template></ElTableColumn>
      <template #empty><ElEmpty :description="view==='pool'?'当前公海池暂无客户':'当前范围内没有记录'" /></template>
    </ListTable>
    <template #dialogs>
      <CustomerDetailDrawer ref="customerPanel" @changed="load" @leaving="remember" />
      <Dialog v-model="poolSummaryOpen" read-only title="公海客户摘要" width="min(560px,94vw)"><ElDescriptions v-if="poolSummary" :column="1" border><ElDescriptionsItem v-for="(label,key) in {name:'客户名称',customerCode:'客户编号',industry:'行业',region:'地区',customerLevel:'客户等级',customerPhase:'客户阶段'}" :key="key" :label="label">{{poolSummary[key] || '—'}}</ElDescriptionsItem></ElDescriptions></Dialog>
    </template>
  </RbacPage>
</template>
<style scoped>.customer-toolbar,.customer-actions { display:flex;align-items:center;gap:12px;flex-wrap:wrap; }.customer-toolbar{margin-bottom:20px;}</style>
