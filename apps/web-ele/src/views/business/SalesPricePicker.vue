<script setup lang="ts">
import {ref} from 'vue';
import {ElButton,ElInput,ElMessage,ElOption,ElSelect} from 'element-plus';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import {businessApi,type BusinessRow} from '#/api/business';
const emit=defineEmits<{pick:[{name:string;quantity:number;price:number}]}>();
const open=ref(false),loading=ref(false),query=ref(''),selected=ref(''),rows=ref<BusinessRow[]>([]);
async function search(){loading.value=true;try{const result=await businessApi.list('priceplans',{q:query.value,status:'active',page:1,size:100});const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);rows.value=result.items.filter(r=>typeof r.amount==='number'&&r.startDate<=today&&r.endDate>=today);selected.value='';}finally{loading.value=false;}}
async function show(){open.value=true;await search();}
function add(){const row=rows.value.find(r=>r.id===selected.value);if(!row){ElMessage.warning('请选择有效价格方案');return;}emit('pick',{name:row.name||'报价项目',quantity:1,price:row.amount});open.value=false;}
</script>
<template><ElButton @click="show">从价格方案添加</ElButton><ElDialog v-model="open" title="选择有效价格方案" width="600px"><div style="display:flex;gap:8px;margin-bottom:16px"><ElInput v-model="query" placeholder="搜索产品或方案名称（最多显示 100 条）" @keyup.enter="search"/><ElButton :loading="loading" @click="search">查询</ElButton></div><ElSelect v-model="selected" placeholder="选择价格方案" style="width:100%"><ElOption v-for="row in rows" :key="row.id" :value="row.id" :label="`${row.name} · ¥ ${row.amount.toFixed(2)}（含税）`" /></ElSelect><p v-if="rows.find(r=>r.id===selected)?.scope" style="margin-top:12px;white-space:pre-wrap">适用条件：{{rows.find(r=>r.id===selected)?.scope}}</p><template #footer><ElButton @click="open=false">取消</ElButton><ElButton type="primary" :disabled="!selected" @click="add">加入报价</ElButton></template></ElDialog></template>
