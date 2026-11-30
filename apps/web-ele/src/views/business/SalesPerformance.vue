<script setup lang="ts">
import {computed,onMounted,ref} from 'vue';
import {ElDatePicker,ElOption,ElSelect} from 'element-plus';
import RbacPage from '../rbac/RbacPage.vue';
import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import {requestClient} from '#/api/request';
type Report={members:{id:string;name:string}[];summary:Record<string,number>;scope:string};
const currentMonth=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,7);
const month=ref(currentMonth()),person=ref('all'),loading=ref(false),error=ref(''),report=ref<Report>();
let revision=0;
async function load(){const token=++revision;loading.value=true;error.value='';try{const data=await requestClient.get<Report>('/crm/sales-summary',{params:{period:month.value,assigneeId:person.value}});if(token===revision)report.value=data;}catch{if(token===revision){report.value=undefined;error.value='业绩数据加载失败，请重试';}}finally{if(token===revision)loading.value=false;}}
function reset(){month.value=currentMonth();person.value='all';void load();}
const rows=computed(()=>{const s=report.value?.summary;if(!s)return [];return [
 {name:'签约金额',target:s.target,actual:s.signed,unit:'元',basis:'按签署月份统计，终止合同不计入'},
 {name:'客户拜访',target:s.visitTarget,actual:s.visits,unit:'次',basis:'当月已完成的客户拜访'},
 {name:'实际回款',actual:s.received,unit:'元',basis:'财务已记账收款扣除退款'},
 {name:'完成跟进',actual:s.completedActivities,unit:'次',basis:'按跟进完成月份统计'},
 {name:'新增线索',actual:s.leads,unit:'条',basis:'按线索创建月份统计'},
].map(row=>({...row,rate:row.target&&row.target>0?`${(row.actual!/row.target*100).toFixed(1)}%`:'—'}));});
const number=(value:number|undefined)=>value===undefined?'—':value.toLocaleString('zh-CN',{maximumFractionDigits:2});
onMounted(load);
</script>
<template><RbacPage title="销售业绩" description="" :loading="loading" :error="error" @refresh="load"><ListTable :data="rows" table-key="SalesPerformance" border stripe @filters-apply="load" @filters-reset="reset"><template #filter-prefix><ElDatePicker v-model="month" type="month" value-format="YYYY-MM" :clearable="false" aria-label="业绩月份"/><ElSelect v-model="person" style="width:200px" aria-label="销售人员"><ElOption label="全部可见人员" value="all"/><ElOption v-for="member in report?.members||[]" :key="member.id" :label="member.name" :value="member.id"/></ElSelect></template><ElTableColumn prop="name" label="指标" min-width="160"/><ElTableColumn prop="target" filter-kind="number" label="目标" min-width="160"><template #default="{row}">{{number(row.target)}} {{row.target===undefined?'':row.unit}}</template></ElTableColumn><ElTableColumn prop="actual" filter-kind="number" label="实际" min-width="160"><template #default="{row}">{{number(row.actual)}} {{row.unit}}</template></ElTableColumn><ElTableColumn prop="rate" label="达成率" min-width="130"/><ElTableColumn prop="basis" label="统计口径" min-width="300"/></ListTable></RbacPage></template>
