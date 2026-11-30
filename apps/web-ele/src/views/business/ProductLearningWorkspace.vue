<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ElAlert, ElButton, ElEmpty, ElPagination, ElTag } from 'element-plus';
import { createIconifyIcon } from '@vben/icons';
import { businessApi, type BusinessContext, type BusinessRow, type BusinessStep } from '#/api/business';
import { bt } from '#/locales/business';
import DocumentContent from './DocumentContent.vue';
import OfficeAttachments from './OfficeAttachments.vue';
import ProductHistory from './ProductHistory.vue';
import ProductMetricSummary from './ProductMetricSummary.vue';

const props = defineProps<{ moduleKey:string; rows:BusinessRow[]; context?:BusinessContext; page:number; size:number; total:number; focusId?:string }>();
const emit = defineEmits<{ edit:[row:BusinessRow]; action:[row:BusinessRow,step:BusinessStep]; pageChange:[page:number]; sizeChange:[size:number] }>();
const EditIcon=createIconifyIcon('lucide:pencil');
const TargetIcon=createIconifyIcon('lucide:chart-no-axes-combined');
const isExperiment=computed(()=>props.moduleKey==='productexperiments');
const selectedId=ref(''),record=ref<BusinessRow>(),experiment=ref<BusinessRow>();
const busy=ref(false),error=ref(''),linkedError=ref(false),history=ref(false);
let sequence=0;
onBeforeUnmount(()=>{sequence++});
watch(()=>props.rows.map(row=>row.id).join(','),()=>{if(!props.rows.some(row=>row.id===selectedId.value))selectedId.value=props.rows[0]?.id||''},{immediate:true});
watch(()=>props.focusId,id=>{if(id&&props.rows.some(row=>row.id===id))selectedId.value=id});
const selected=computed(()=>props.rows.find(row=>row.id===selectedId.value));
const status=(row:BusinessRow)=>props.context?.statuses[row.status||'']||'—';
const tone=(row:BusinessRow)=>row.status==='completed'?'success':row.status==='pending'?'warning':row.status==='active'?'primary':'info';
const member=(row:BusinessRow)=>row.assigneeId==='***'?bt('已脱敏'):row._memberNames?.[row.assigneeId]||props.context?.members.find(item=>item.id===row.assigneeId)?.name||'—';
const content=(row:BusinessRow,key:string)=>row[key]==='***'?bt('已脱敏'):String(row[key]??'').trim();
const sections=computed(()=>isExperiment.value?[
  {key:'findings',title:'分析与后续建议',kind:'result'},
  {key:'hypothesis',title:'验证假设',kind:''},
  {key:'audience',title:'实验人群与对照方式',kind:''},
  {key:'measurement',title:'数据来源与统计口径',kind:''},
]:[
  {key:'achievements',title:'目标与实际结果',kind:'result'},
  {key:'causes',title:'原因与经验',kind:''},
  {key:'actions',title:'改进事项与责任分工',kind:'action'},
]);
async function load(){
  const current=++sequence;record.value=undefined;experiment.value=undefined;error.value='';linkedError.value=false;history.value=false;busy.value=true;
  try{
    if(!selected.value)return;
    const detail=await businessApi.detail(props.moduleKey,selected.value.id);
    if(current!==sequence)return;record.value=detail;
    if(!isExperiment.value&&detail.experimentId&&detail.experimentId!=='***'){
      try{const linked=await businessApi.detail('productexperiments',detail.experimentId);if(current===sequence)experiment.value=linked}catch{if(current===sequence)linkedError.value=true}
    }
  }catch{if(current===sequence)error.value='内容读取失败，请重试'}finally{if(current===sequence)busy.value=false}
}
watch(()=>[props.moduleKey,props.rows,selected.value?.id,selected.value?.version],()=>void load(),{immediate:true});
</script>

<template>
  <section class="learning-workspace" :aria-label="bt(isExperiment?'效果验证工作区':'产品复盘工作区')">
    <ElEmpty v-if="!rows.length" :image-size="80" :description="bt(isExperiment?'当前产品暂无效果验证':'当前产品暂无产品复盘')" />
    <div v-else class="learning-layout">
      <aside class="learning-queue" :aria-label="bt(isExperiment?'验证事项':'复盘事项')"><div class="queue-label"><TargetIcon /><strong>{{bt(isExperiment?'验证事项':'复盘事项')}}</strong><span>{{total}}</span></div>
        <button v-for="(row,index) in rows" :key="row.id" type="button" :aria-pressed="row.id===selectedId" :class="{selected:row.id===selectedId}" @click="selectedId=row.id"><div class="queue-meta"><span>{{String((page-1)*size+index+1).padStart(2,'0')}}</span><ElTag size="small" :type="tone(row)">{{status(row)}}</ElTag></div><h3>{{row.name}}</h3><p v-if="isExperiment">{{row.metric}}<span v-if="row.result"> · {{row.result}}</span></p><footer>{{member(row)}}<span>{{row.dueDate||'—'}}</span></footer></button>
      </aside>
      <div v-loading="busy" class="learning-detail">
        <ElAlert v-if="error" :title="bt(error)" type="error" :closable="false"><ElButton link @click="load">{{bt('重试')}}</ElButton></ElAlert>
        <template v-else-if="record">
          <header class="learning-header"><div><h2>{{record.name}}</h2><p>{{member(record)}} · {{record.dueDate||'—'}}</p></div><ElTag :type="tone(record)">{{status(record)}}</ElTag></header>
          <div class="learning-toolbar"><div><ElButton v-if="record._access.writable.length" size="small" :icon="EditIcon" @click="emit('edit',record)">{{bt('编辑资料')}}</ElButton><ElButton v-for="step in record._access.transitions" :key="step.key" size="small" :disabled="!isExperiment && step.key==='submit' && experiment?.status!=='completed'" :type="step.key==='cancel'?'danger':'primary'" plain @click="emit('action',record,step)">{{bt(step.label)}}</ElButton></div><ElButton size="small" text @click="history=!history">{{bt(history?'返回内容':'办理记录')}}</ElButton></div>
          <div class="learning-content">
            <ProductHistory v-if="history" :record="record" />
            <template v-else>
              <ProductMetricSummary v-if="isExperiment" :record="record" />
              <section v-else class="linked-result"><header><h3>{{bt('关联验证结果')}}</h3><ElTag v-if="experiment" size="small" :type="tone(experiment)">{{status(experiment)}}</ElTag></header><p v-if="experiment" class="linked-name">{{experiment.name}}</p><ElAlert v-if="!experiment" :title="bt(linkedError?'关联验证不可查看，请检查权限或重试':'尚未关联可查看的效果验证')" type="info" :closable="false" /><p v-if="experiment&&experiment.status!=='completed'" class="linked-warning">{{bt('验证结论尚未确认，确认后才能提交复盘。')}}</p></section>
              <div class="learning-sections" :class="{retro:!isExperiment}"><section v-for="(field,index) in sections" :key="field.key" class="learning-section" :class="field.kind"><header><h3><span>{{String(index+1).padStart(2,'0')}}</span>{{bt(field.title)}}</h3><ElButton v-if="!content(record,field.key)&&record._access.writable.includes(field.key)" link type="primary" @click="emit('edit',record)">{{bt('填写')}}</ElButton></header><DocumentContent v-if="content(record,field.key)" :text="content(record,field.key)" :module-key="moduleKey" :record-id="record.id" :files="record.files||[]" /><p v-else class="muted">{{bt(field.key==='findings'?'尚未填写分析结论':'尚未填写')}}</p><div v-if="field.key==='actions'" class="follow-up"><span>{{bt('改进跟进日期')}}</span><strong>{{record.followUpDate||'—'}}</strong></div></section></div>
              <section v-if="record.files?.length||record.notes" class="learning-appendix"><OfficeAttachments v-if="record.files?.length" :module-key="moduleKey" :record-id="record.id" :files="record.files" /><p v-if="record.notes" class="muted">{{content(record,'notes')}}</p></section>
            </template>
          </div>
        </template>
      </div>
    </div>
    <div class="learning-pagination"><ElPagination :current-page="page" :page-size="size" :total="total" :page-sizes="[20,50,100]" layout="total, sizes, prev, pager, next" @current-change="emit('pageChange',$event)" @size-change="emit('sizeChange',$event)" /></div>

  </section>
</template>

<style scoped>
.learning-workspace{min-width:0}.learning-layout{display:grid;grid-template-columns:250px minmax(0,1fr);gap:18px;align-items:start}.learning-queue{max-height:calc(100dvh - 320px);min-height:330px;overflow:auto;padding-right:5px}.queue-label{display:flex;align-items:center;gap:8px;padding:8px 4px 14px;font-size:13px}.queue-label svg{color:var(--el-color-primary)}.queue-label span{margin-left:auto;color:var(--el-text-color-secondary)}.learning-queue>button{display:block;text-align:left;border:1px solid var(--el-border-color-lighter);border-radius:10px;padding:14px;width:100%;margin-bottom:10px;background:var(--el-bg-color);cursor:pointer}.learning-queue>button.selected{border-color:var(--el-color-primary);background:var(--el-color-primary-light-9)}.queue-meta{display:flex;justify-content:space-between;align-items:center;color:var(--el-text-color-secondary);font-size:11px}.learning-queue h3{font-size:14px;line-height:1.6;font-weight:600;margin:10px 0}.learning-queue p,.learning-queue footer{font-size:12px;color:var(--el-text-color-secondary);margin:6px 0 0}.learning-queue footer{display:flex;justify-content:space-between;gap:8px}.learning-detail{border:1px solid var(--el-border-color-lighter);border-radius:12px;overflow:hidden;min-width:0;min-height:380px}.learning-header{display:flex;justify-content:space-between;gap:12px;padding:14px 18px 6px}.learning-header h2{font-size:17px;font-weight:600;margin:0;line-height:1.5}.learning-header p{font-size:12px;color:var(--el-text-color-secondary);margin:4px 0}.learning-toolbar{display:flex;justify-content:space-between;gap:10px;padding:0 18px 10px;border-bottom:1px solid var(--el-border-color-lighter)}.learning-toolbar>div{display:flex;flex-wrap:wrap;gap:7px}.learning-toolbar :deep(.el-button){margin:0}.learning-content{padding:16px 18px;max-height:calc(100dvh - 430px);min-height:260px;overflow:auto}.learning-sections{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px}.learning-section{padding:14px;border:1px solid var(--el-border-color-lighter);border-radius:9px;min-width:0}.learning-section.result,.learning-section.action{grid-column:1/-1}.learning-section.action{border-left:3px solid var(--el-color-primary)}.learning-section:last-child:nth-child(even){grid-column:1/-1}.retro .learning-section.result{grid-column:auto}.learning-section header,.linked-result>header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}.learning-section h3,.linked-result h3,.evidence-section h3{font-size:13px;font-weight:600;margin:0}.learning-section h3 span{font-size:11px;color:var(--el-text-color-placeholder);font-weight:400;margin-right:8px}.follow-up{display:flex;align-items:center;gap:12px;margin-top:14px;padding-top:10px;border-top:1px solid var(--el-border-color-lighter);font-size:12px}.follow-up span,.muted,.linked-name{color:var(--el-text-color-secondary);font-size:12px;line-height:1.7}.muted{margin:0;white-space:pre-wrap}.linked-name{margin:0 0 10px}.linked-warning{font-size:12px;color:var(--el-color-warning);margin:10px 0 0}.learning-appendix{margin-top:14px}.learning-pagination{display:flex;justify-content:flex-end;margin-top:14px;overflow:auto}.evidence-section{border-top:1px solid var(--el-border-color-lighter);padding:14px 0;margin-top:12px}.evidence-section h3{margin-bottom:8px}button:focus-visible{outline:2px solid var(--el-color-primary);outline-offset:2px}@media(max-width:1050px){.learning-layout{grid-template-columns:210px minmax(0,1fr)}.learning-sections{grid-template-columns:1fr}.learning-section{grid-column:1/-1}.learning-toolbar{flex-wrap:wrap}}@media(max-width:760px){.learning-layout{grid-template-columns:1fr}.learning-queue{display:flex;max-height:none;min-height:0;overflow:auto;gap:10px}.queue-label{display:none}.learning-queue>button{flex:0 0 220px}.learning-content{max-height:60vh}}
</style>
