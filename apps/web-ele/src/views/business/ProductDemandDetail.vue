<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElTag } from 'element-plus';
import type { BusinessContext, BusinessRow, BusinessStep } from '#/api/business';
import { businessApi } from '#/api/business';
import { actionIcons } from '#/components/people-office/icons';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { fileBlob } from '#/components/file-preview/open';
import ProductHistory from './ProductHistory.vue';

const props=defineProps<{record:BusinessRow;moduleKey:string;context?:BusinessContext}>();
const emit=defineEmits<{edit:[row:BusinessRow];action:[row:BusinessRow,step:BusinessStep];open:[row:BusinessRow]}>();
const feedback=computed(()=>props.moduleKey==='productfeedback');
const history=ref(false);
watch(()=>props.record.id,()=>history.value=false);
const text=(key:string)=>props.record[key]==='***'?'已脱敏':String(props.record[key]??'').trim()||'—';
const owner=computed(()=>props.record._memberNames?.[props.record.assigneeId]||props.context?.members.find(m=>m.id===props.record.assigneeId)?.name||'—');
const relation=(key:string)=>props.record[key]==='***'?'已脱敏':props.context?.relations[key]?.find(r=>r.id===props.record[key])?.name||'关联资料不可见';
const sections=computed(()=>feedback.value?[{key:'problem',label:'用户遇到的问题',primary:true},{key:'scenario',label:'发生在什么场景'},{key:'impact',label:'影响范围'}]:[{key:'criteria',label:'验收标准',primary:true},{key:'source',label:'需求来源'}]);
</script>
<template>
 <article class="demand-detail">
  <header><div class="heading"><h2>{{record.name}}</h2><div class="meta"><ElTag size="small">{{context?.statuses[record.status||'']||'—'}}</ElTag><span>{{feedback?text('channel'):text('requirementType')}}</span><span>负责人 {{owner}}</span><span v-if="!feedback">目标 {{text('dueDate')}}</span><span v-if="record.priority" class="priority">{{text('priority')}}优先级</span></div></div>
   <div class="actions"><ElButton v-if="record._access.writable.length" :icon="actionIcons.edit" size="small" @click="emit('edit',record)">编辑</ElButton><ElButton v-for="step in record._access.transitions" :key="step.key" size="small" :type="step.key==='cancel'?'danger':'primary'" plain @click="emit('action',record,step)">{{step.label}}</ElButton></div>
  </header>
  <div v-if="feedback && record.reporter" class="reporter">反馈人或来源 <strong>{{text('reporter')}}</strong></div>
  <section v-for="section in sections.filter(s=>s.primary||record[s.key])" :key="section.key" :class="{primary:section.primary}"><h3>{{section.label}}</h3><p>{{text(section.key)}}</p></section>
  <section v-if="feedback && (record.decision||record.reason)" class="decision"><h3>{{record.status==='completed'?'处理结论':'拟处理方式'}} <ElTag v-if="record.decision" size="small" type="success">{{text('decision')}}</ElTag></h3><p>{{text('reason')}}</p><p v-if="record.requirementId" class="relation">关联需求：{{relation('requirementId')}}</p></section>
  <section v-if="!feedback && record.projectId"><h3>客户项目</h3><p>{{relation('projectId')}}</p></section>
  <section v-if="record.notes"><h3>补充说明</h3><p>{{text('notes')}}</p></section>
  <section v-if="Array.isArray(record.files)&&record.files.length"><h3>附件</h3><div v-for="file in record.files" :key="file.id" class="file"><FilePreviewButton :name="file.name" :load="async()=>fileBlob(await businessApi.file(moduleKey,record.id,file.id))" />{{file.name}}</div></section>
  <footer><ElButton link type="primary" @click="history=!history">{{history?'收起办理记录':'办理记录'}}</ElButton></footer>
  <ProductHistory v-if="history" :record="record" />
 </article>
</template>
<style scoped>
.demand-detail{padding:20px;min-width:0}header{display:flex;align-items:flex-start;gap:16px;padding-bottom:16px;border-bottom:1px solid var(--el-border-color-lighter)}.heading{flex:1;min-width:0}h2{font-size:17px;font-weight:600;line-height:1.6;margin:0 0 10px;overflow-wrap:anywhere}.meta{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--el-text-color-secondary)}.actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;max-width:260px}.actions :deep(.el-button){margin:0}.priority{color:var(--el-text-color-regular)}section{margin-top:18px}h3{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--el-text-color-secondary);font-weight:500;margin:0 0 7px}p{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.8;font-size:13px;margin:0;color:var(--el-text-color-primary)}.primary{padding:14px 16px;background:var(--el-color-primary-light-9);border-radius:8px}.primary h3{color:var(--el-color-primary);font-weight:600}.primary p{font-size:14px}.decision{padding-top:16px;border-top:1px solid var(--el-border-color-lighter)}.reporter{font-size:12px;color:var(--el-text-color-secondary);margin-top:14px}.reporter strong{color:var(--el-text-color-regular);font-weight:500;margin-left:10px}.relation{margin-top:10px}.file{display:flex;align-items:center;gap:8px;font-size:12px;padding:5px 0}footer{display:flex;gap:12px;margin-top:20px;padding-top:12px;border-top:1px solid var(--el-border-color-lighter)}@media(max-width:1000px){header{flex-direction:column}.actions{max-width:none;justify-content:flex-start}}
</style>
