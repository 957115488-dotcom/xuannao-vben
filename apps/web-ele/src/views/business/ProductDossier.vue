<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElAlert, ElButton, ElEmpty, ElProgress, ElTabPane, ElTabs, ElTag } from 'element-plus';
import { requestClient } from '#/api/request';
import { businessApi, type BusinessRow, type BusinessStep } from '#/api/business';
import { actionIcons } from '#/components/people-office/icons';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { fileBlob } from '#/components/file-preview/open';
import ProductMindBoard from './ProductMindBoard.vue';

interface Link { label:string; path:string; name?:string; intent?:'edit'|'action'; action?:string; actionLabel?:string }
interface RecordItem extends Link {
  id:string;kind:string;status:string;statusCode:string;owner:string;dueDate:string;version:number;
  scopeLabel?:string;prototypeUrl?:string;
  facts:{key:string;label:string;value:string|number}[];
  files:{id:string;name:string;size:number}[];
}
interface Section {key:string;label:string;actions:Link[];records:RecordItem[]}
interface Dossier {sections:Section[];archive?:{available:boolean;at?:string}}
const props=defineProps<{source:string;recordId:string;revision?:number}>();
const emit=defineEmits<{open:[link:Link];refresh:[]}>();
const active=ref('basic'),data=ref<Dossier>(),error=ref(''),loading=ref(false),frozenRecord=ref<RecordItem>();
const stageId=ref(''),board=ref<BusinessRow>(),boardError=ref(''),boardLoading=ref(false),stageRecord=ref<BusinessRow>();
const stageActionLabel=(step:BusinessStep)=>({submit:'提交审批',approve:'通过',reject:'退回',withdraw:'撤回申请',revise:'调整规划',cancel:'取消阶段'}[step.key]||step.label);
function manageStage(intent:'edit'|'action',step?:BusinessStep){
  if(!selectedStage.value||!stageRecord.value||data.value?.archive)return;
  emit('open',{...selectedStage.value,intent,action:step?.key,actionLabel:step?stageActionLabel(step):undefined});
}
let request=0,boardRequest=0;
const stages=computed(()=>[...(data.value?.sections.find(s=>s.key==='planning')?.records||[])].sort((a,b)=>String(fact(a,'startDate')).localeCompare(String(fact(b,'startDate')))));
const selectedStage=computed(()=>stages.value.find(r=>r.id===stageId.value)||stages.value[0]);
const stageFacts=computed(()=>{
  const fields=selectedStage.value?.facts.filter(f=>!['period','startDate','dueDate','priority','objective'].includes(f.key))||[];
  const order=['scope','criteria','dependencies','notes'];
  return [...fields].sort((a,b)=>(order.includes(a.key)?order.indexOf(a.key):99)-(order.includes(b.key)?order.indexOf(b.key):99));
});
const activeSection=computed(()=>data.value?.sections.find(s=>s.key===active.value));
function stageName(row:RecordItem){
  const name=(row.name||'规划阶段').split(' · ').at(-1)!;
  const period=String(fact(row,'period'));
  return (period && name.startsWith(period) ? name.slice(period.length).trim() : name) || name;
}
const tasks=computed(()=>data.value?.sections.find(s=>s.key==='development')?.records.filter(r=>r.kind==='tasks')||[]);
const done=computed(()=>tasks.value.filter(r=>r.statusCode==='completed').length);
const fact=(row:RecordItem,key:string)=>row.facts.find(f=>f.key===key)?.value??'';
const tone=(status:string)=>['completed','approved','published','closed'].includes(status)?'success':['pending','review','active','in_progress'].includes(status)?'warning':'info';
const groups=(section:Section)=>[...new Set(section.records.map(r=>r.kind))].map(kind=>({kind,label:section.records.find(r=>r.kind===kind)!.label,records:section.records.filter(r=>r.kind===kind)}));
const features=(row:RecordItem)=>String(fact(row,'scope')).split(/[、，,；;\n]+/).filter(Boolean);
const compactFacts=(row:RecordItem,limit:number)=>row.facts.filter(f=>!['revision','dueDate'].includes(f.key)).slice(0,limit);
async function load(reset=false){
  const ticket=++request;loading.value=true;error.value='';
  if(reset){active.value='basic';data.value=undefined;frozenRecord.value=undefined;stageId.value='';}
  try{const result=await requestClient.get<Dossier>(`/business-hub/${props.source}/${encodeURIComponent(props.recordId)}`);if(ticket===request)data.value=result;}
  catch{if(ticket===request)error.value='产品关联资料加载失败，请重试。';}
  finally{if(ticket===request)loading.value=false;}
}
function open(row:RecordItem){if(data.value?.archive)frozenRecord.value=row;else emit('open',row);}
async function loadBoard(){
  const ticket=++boardRequest;board.value=undefined;boardError.value='';boardLoading.value=false;stageRecord.value=undefined;
  if(active.value!=='planning'||!selectedStage.value||data.value?.archive)return;
  boardLoading.value=true;
  try{const row=await businessApi.detail('productroadmaps',selectedStage.value.id);if(ticket===boardRequest){stageRecord.value=row;board.value={...row,_access:{writable:[],transitions:[],export:false}};}}
  catch{if(ticket===boardRequest)boardError.value='设计图读取失败，请重试。';}
  finally{if(ticket===boardRequest)boardLoading.value=false;}
}
watch(()=>props.recordId,()=>{void load(true);},{immediate:true});
watch(()=>props.revision,()=>{void load();});
watch(()=>[active.value,selectedStage.value?.id,selectedStage.value?.version,data.value?.archive?.at],()=>{void loadBoard();});
</script>

<template>
  <section class="product-dossier" v-loading="loading">
    <template v-if="frozenRecord">
      <ElButton :icon="actionIcons.back" @click="frozenRecord=undefined">返回产品档案</ElButton>
      <header class="frozen-heading"><div><small>归档时资料 · 第 {{ frozenRecord.version }} 次保存</small><h3>{{ frozenRecord.name }}</h3></div><ElTag>{{ frozenRecord.status }}</ElTag></header>
      <dl class="frozen-facts"><template v-for="item in frozenRecord.facts" :key="item.key"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></template></dl>
      <section v-if="frozenRecord.files.length" class="file-list"><h4>归档时附件清单</h4><p v-for="file in frozenRecord.files" :key="file.id">{{ file.name }}</p></section>
    </template>
    <template v-else>
      <div class="dossier-toolbar"><div class="dossier-actions"><slot name="actions" /></div><div class="section-actions"><ElButton v-for="action in activeSection?.actions" :key="action.path" :icon="actionIcons.add" @click="emit('open',action)">{{ action.label }}</ElButton><ElButton :icon="actionIcons.refresh" aria-label="刷新产品档案关联" :loading="loading" @click="load();emit('refresh')" /></div></div>
      <ElAlert v-if="error" :title="error" type="error" :closable="false"><ElButton link @click="load()">重试</ElButton></ElAlert>
      <ElAlert v-if="data?.archive" class="archive-notice" :type="data.archive.available?'info':'warning'" :closable="false" :title="data.archive.available ? `归档资料 · ${new Date(data.archive.at!).toLocaleString('zh-CN')} · 下方关联资料展示归档时版本` : '该历史归档没有保存资料快照，无法还原交付时的关联资料版本。'" />
      <ElTabs v-model="active" class="dossier-tabs">
        <ElTabPane label="产品概览" name="basic">
          <div v-if="data && !data.archive" class="overview-links">
            <button v-for="section in data.sections.filter(s=>['planning','requirements','design','development','delivery'].includes(s.key))" :key="section.key" @click="active=section.key"><span>{{ section.label }}</span><strong>{{ section.records.length }}<small> 项资料</small></strong></button>
          </div>
          <slot />
        </ElTabPane>
        <ElTabPane v-for="section in data?.sections" :key="section.key" :name="section.key" lazy>
          <template #label>{{ section.label }}<small v-if="section.records.length" class="tab-count">{{ section.records.length }}</small></template>
          <template v-if="section.key==='planning' && stages.length">
            <div class="phase-layout"><aside class="phase-sidebar"><nav class="phase-list" aria-label="选择产品规划阶段"><button v-for="row in stages" :key="row.id" :title="row.name" :class="{selected:selectedStage?.id===row.id}" @click="stageId=row.id"><div class="phase-meta"><small>{{ fact(row,'period') || '规划阶段' }}</small><ElTag size="small" :type="tone(row.statusCode)">{{ row.status }}</ElTag></div><strong>{{ stageName(row) }}</strong><span>{{ fact(row,'startDate') || '待定' }} — {{ row.dueDate || '待定' }}</span></button></nav></aside>
              <div v-if="selectedStage" class="phase-content"><header><div class="stage-objective"><small>阶段目标</small><h4>{{ fact(selectedStage,'objective') || '暂无可见目标' }}</h4></div><div v-if="stageRecord && !data?.archive" class="stage-actions"><ElButton v-if="stageRecord.status==='draft' && stageRecord._access.writable.length" size="small" :icon="actionIcons.edit" @click="manageStage('edit')">编辑阶段</ElButton><ElButton v-for="step in stageRecord._access.transitions" :key="step.key" size="small" :type="step.key==='cancel'?'danger':'primary'" plain @click="manageStage('action',step)">{{ stageActionLabel(step) }}</ElButton></div></header>
                <ElAlert v-if="boardError" :title="boardError" type="error" :closable="false"><ElButton link @click="loadBoard">重试</ElButton></ElAlert>
                <div class="stage-workspace"><div class="stage-diagram" v-loading="boardLoading"><ProductMindBoard v-if="board && !data?.archive" :row="board" /><div v-else-if="data?.archive" class="feature-tree"><strong>{{ selectedStage.name }}</strong><div><span v-for="(feature,index) in features(selectedStage)" :key="index">{{ feature }}</span></div></div></div>
                  <section class="stage-details" aria-label="当前阶段资料">
                    <dl class="stage-basics"><dt>负责人</dt><dd>{{ selectedStage.owner || '不可见' }}</dd><template v-if="fact(selectedStage,'priority')"><dt>优先级</dt><dd>{{ fact(selectedStage,'priority') }}</dd></template></dl>
                    <section v-for="item in stageFacts" :key="item.key" class="stage-detail-section"><h5>{{ item.label }}</h5><p>{{ item.value }}</p></section>
                    <section v-if="selectedStage.files.length" class="stage-detail-section"><h5>{{ data?.archive?'归档时附件清单':'阶段附件' }}</h5><div v-for="file in selectedStage.files" :key="file.id" class="stage-file"><FilePreviewButton v-if="!data?.archive" :name="file.name" :load="async()=>fileBlob(await businessApi.file(selectedStage!.kind,selectedStage!.id,file.id))" /><span>{{ file.name }}</span></div></section>
                  </section>
                </div>
              </div>
            </div>
          </template>
          <template v-else-if="section.records.length">
            <div v-if="section.key==='development' && tasks.length" class="execution-summary"><strong>可见任务完成 {{ done }} / {{ tasks.length }}</strong><ElProgress :percentage="Math.round(done/tasks.length*100)" :stroke-width="8" /><span>{{ section.records.filter(r=>r.kind==='defects'&&!['closed','cancelled'].includes(r.statusCode)).length }} 项未关闭缺陷</span></div>
            <p v-if="section.key==='delivery'" class="scope-note">以下为本产品关联项目的验收记录，项目验收结论不自动等同于产品整体已交付。</p>
            <section v-for="group in groups(section)" :key="group.kind" class="record-group">
              <h4>{{ group.label }} <small>{{ group.records.length }}</small></h4>
              <div class="dossier-records" :class="{'review-records':section.key==='reviews'}">
                <article v-for="row in group.records" :key="row.id" :class="['dossier-record',`kind-${row.kind}`]">
                  <header><div><small>{{ row.scopeLabel || row.label }}{{ fact(row,'revision') ? ` · ${fact(row,'revision')}` : data?.archive ? ' · 归档资料' : '' }}</small><h4><button @click="open(row)">{{ row.name }}</button></h4></div><ElTag :type="tone(row.statusCode)">{{ row.status }}</ElTag></header>
                  <p class="record-meta">{{ row.owner || '负责人不可见' }}<span v-if="row.dueDate"> · {{ row.dueDate }}</span></p>
                  <dl v-if="row.facts.length" class="record-facts"><template v-for="item in compactFacts(row,section.key==='reviews'?4:3)" :key="item.key"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></template></dl>
                  <div v-if="row.files.length && !data?.archive" class="file-list"><div v-for="file in row.files.slice(0,3)" :key="file.id"><FilePreviewButton :name="file.name" :load="async()=>fileBlob(await businessApi.file(row.kind,row.id,file.id))" /><span>{{ file.name }}</span></div></div>
                  <footer><a v-if="row.prototypeUrl && !data?.archive" :href="row.prototypeUrl" target="_blank" rel="noopener noreferrer">打开交互原型 ↗</a><span v-if="data?.archive && row.files.length">{{ row.files.length }} 项归档附件信息</span><ElButton link type="primary" :icon="actionIcons.view" @click="open(row)">{{ data?.archive?'查看归档资料':'查看详情' }}</ElButton></footer>
                </article>
              </div>
            </section>
          </template>
          <ElEmpty v-else :image-size="65" :description="data?.archive&&!data.archive.available?'暂无可还原的归档资料':`暂无${section.label}资料`" />
        </ElTabPane>
        <ElTabPane label="操作记录" name="history" lazy><slot name="history" /></ElTabPane>
      </ElTabs>
    </template>
  </section>
</template>

<style scoped>
.stage-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:6px;flex-shrink:0}.stage-actions .el-button+.el-button{margin-left:0}
.dossier-toolbar,.dossier-actions,.section-bar,.section-actions,.dossier-record header,.dossier-record footer,.phase-content header,.frozen-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}.dossier-toolbar{margin-bottom:12px}.dossier-actions{flex-wrap:wrap}.dossier-toolbar>.el-button{flex-shrink:0}.section-bar{margin:12px 0 20px}.section-bar h3{font-size:16px;font-weight:600;margin:0}.section-actions{flex-wrap:wrap;justify-content:flex-end}.archive-notice{margin-bottom:16px}.tab-count{margin-left:6px;color:var(--el-text-color-secondary);font-size:11px}.overview-links{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin:4px 0 20px}.overview-links button{text-align:left;padding:14px 16px;border:1px solid var(--el-border-color-lighter);border-radius:10px;background:var(--el-fill-color-extra-light)}.overview-links button:hover{border-color:var(--el-color-primary);background:var(--el-color-primary-light-9)}.overview-links span,.overview-links strong{display:block}.overview-links span,small,.record-meta,.scope-note{color:var(--el-text-color-secondary);font-size:12px}.overview-links strong{font-size:22px;margin-top:8px;font-weight:600}.overview-links strong small{font-size:12px;font-weight:400}.record-group{margin-bottom:24px}.record-group>h4{font-weight:600;margin-bottom:12px}.record-group>h4 small{margin-left:8px}.dossier-records{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.dossier-record{min-width:0;border:1px solid var(--el-border-color-lighter);border-radius:10px;padding:18px;background:var(--el-bg-color)}.dossier-record header{align-items:flex-start}.dossier-record header>div{min-width:0}.dossier-record h4{margin:6px 0 0;font-size:15px;font-weight:600;line-height:1.6}.dossier-record h4 button{text-align:left;overflow-wrap:anywhere}.dossier-record h4 button:hover{color:var(--el-color-primary)}.dossier-record .el-tag{flex-shrink:0}.record-meta{margin:12px 0}.record-facts{font-size:13px}.record-facts dt{color:var(--el-text-color-secondary);margin-top:12px}.record-facts dd{margin:4px 0 0;white-space:pre-wrap;line-height:1.7;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.dossier-record footer{border-top:1px solid var(--el-border-color-extra-light);margin-top:16px;padding-top:12px;font-size:12px;justify-content:flex-end}.dossier-record footer a{margin-right:auto;color:var(--el-color-primary)}.review-records{grid-template-columns:1fr}.review-records .record-facts{display:grid;grid-template-columns:140px minmax(0,1fr);gap:10px}.review-records dt,.review-records dd{margin:0}.file-list{margin-top:14px;font-size:12px}.file-list>div{display:flex;align-items:center;gap:8px;margin-top:6px}.file-list span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.execution-summary{display:grid;grid-template-columns:auto minmax(160px,1fr) auto;align-items:center;gap:24px;padding:16px;background:var(--el-fill-color-extra-light);border-radius:8px;margin-bottom:20px;font-size:13px}.scope-note{margin-bottom:16px}.phase-layout{display:grid;grid-template-columns:230px minmax(0,1fr);gap:20px}.phase-list{display:flex;flex-direction:column;gap:10px}.phase-list button{display:flex;flex-direction:column;align-items:flex-start;gap:8px;text-align:left;padding:14px;border:1px solid var(--el-border-color);border-radius:8px}.phase-list button.selected{background:var(--el-color-primary-light-9);border-color:var(--el-color-primary)}.phase-list strong{font-size:13px;line-height:1.6}.phase-list span{font-size:11px}.phase-content{min-width:0}.phase-content header{margin-bottom:14px}.phase-content header h4{font-size:14px;font-weight:600}.milestone{background:var(--el-fill-color-extra-light);padding:14px;border-radius:8px;margin-top:14px}.milestone p{margin-top:6px;white-space:pre-wrap;line-height:1.7;font-size:13px}.feature-tree{display:flex;align-items:center;gap:24px;padding:24px;min-height:200px}.feature-tree strong{background:var(--el-color-primary-light-9);padding:16px;border-radius:8px}.feature-tree>div{display:flex;flex-direction:column;gap:12px;border-left:2px solid var(--el-color-primary-light-7);padding-left:20px}.feature-tree span{padding:10px;border:1px solid var(--el-border-color);border-radius:6px}.frozen-heading{margin:24px 0}.frozen-heading h3{font-weight:600;font-size:18px;margin-top:8px}.frozen-facts{display:grid;grid-template-columns:150px minmax(0,1fr);border:1px solid var(--el-border-color)}.frozen-facts dt,.frozen-facts dd{padding:14px;border-bottom:1px solid var(--el-border-color);white-space:pre-wrap;overflow-wrap:anywhere}.frozen-facts dt{background:var(--el-fill-color-light)}button:focus-visible,a:focus-visible{outline:2px solid var(--el-color-primary);outline-offset:3px}
/* Compact density belongs to the product dossier, not to the shared editor. */
.dossier-toolbar { gap:8px; margin-bottom:8px; align-items:flex-start; }
.section-actions { gap:6px; }
.dossier-toolbar :deep(.el-button) { height:28px; padding:6px 10px; font-size:12px; margin-left:0; }
.dossier-tabs :deep(.el-tabs__header) { margin-bottom:12px; }
.dossier-tabs :deep(.el-tabs__item) { height:36px; font-size:13px; padding:0 14px; }
.dossier-tabs :deep(.el-tabs__nav-wrap::after) { height:1px; }
.tab-count { margin-left:4px; }
.overview-links { gap:8px; margin:0 0 12px; }
.overview-links button { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:9px 12px; border-radius:7px; }
.overview-links strong { margin:0; font-size:18px; white-space:nowrap; }
.overview-links strong small { font-size:11px; }
.record-group { margin-bottom:16px; }
.record-group>h4 { margin:0 0 8px; font-size:13px; }
.dossier-records { gap:10px; }
.dossier-record { padding:12px 14px; border-radius:8px; }
.dossier-record h4 { font-size:14px; line-height:1.5; margin-top:3px; }
.record-meta { margin:8px 0; }
.record-facts,.review-records .record-facts { display:grid; grid-template-columns:108px minmax(0,1fr); gap:6px 10px; }
.record-facts dt,.record-facts dd { margin:0; line-height:1.55; }
.dossier-record footer { margin-top:10px; padding-top:8px; }
.file-list { margin-top:8px; }
.execution-summary { padding:10px 12px; gap:16px; margin-bottom:12px; }
.scope-note { margin:0 0 10px; }
.phase-layout { grid-template-columns:200px minmax(0,1fr); gap:14px; }
.phase-sidebar { min-width:0; }
.phase-list { gap:8px; align-self:start; max-height:clamp(160px,calc(90dvh - 330px),420px); overflow:auto; }
.phase-list button { gap:6px; padding:10px 12px; border-radius:7px; }
.phase-meta { display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; }
.phase-list strong { line-height:1.5; }
.phase-list .phase-meta :deep(.el-tag) { height:20px; line-height:18px; padding:0 5px; }
.phase-content header { gap:8px; margin-bottom:8px; min-height:28px; }
.phase-content header h4 { font-size:13px; line-height:1.5; }
.phase-content header :deep(.el-button) { flex-shrink:0; font-size:12px; }
.phase-layout { grid-template-columns:180px minmax(0,1fr); gap:12px; }
.stage-objective { display:flex; align-items:baseline; gap:10px; min-width:0; }
.stage-objective small { flex-shrink:0; }
.stage-objective h4 { white-space:pre-wrap; overflow-wrap:anywhere; }
.stage-workspace { display:grid; grid-template-columns:minmax(0,1fr) 260px; gap:12px; align-items:start; }
.stage-diagram { min-width:0; }
.stage-details { border:1px solid var(--el-border-color-lighter); border-radius:8px; padding:12px; background:var(--el-fill-color-extra-light); min-width:0; }
.stage-basics { display:grid; grid-template-columns:auto minmax(0,1fr) auto auto; align-items:baseline; gap:6px 10px; font-size:12px; }
.stage-basics dt { color:var(--el-text-color-secondary); }
.stage-basics dd { margin:0; overflow-wrap:anywhere; }
.stage-detail-section { margin-top:12px; padding-top:10px; border-top:1px solid var(--el-border-color-extra-light); }
.stage-detail-section h5 { margin:0 0 5px; color:var(--el-text-color-secondary); font-size:12px; font-weight:500; }
.stage-detail-section p { margin:0; white-space:pre-wrap; line-height:1.65; font-size:12px; overflow-wrap:anywhere; }
.stage-file { display:flex; align-items:center; gap:6px; margin-top:6px; min-width:0; font-size:12px; }
.stage-file span { overflow-wrap:anywhere; }
.milestone { padding:10px 12px; margin-top:10px; border-radius:7px; border:1px solid var(--el-border-color-lighter); }
.milestone small { flex-shrink:0; }
.milestone p { font-size:12px; line-height:1.65; margin:6px 0 0; }
.frozen-heading { margin:14px 0; }
.frozen-facts dt,.frozen-facts dd { padding:9px 12px; line-height:1.6; }
:deep(.whiteboard:not(.expanded)) { border-radius:8px; box-shadow:none; }
:deep(.whiteboard:not(.expanded) .tools) { min-height:34px; padding:4px 10px; gap:6px; }
:deep(.whiteboard:not(.expanded) .board-symbol) { font-size:16px; }
:deep(.whiteboard:not(.expanded) .save-state) { padding:2px 6px; }
:deep(.whiteboard:not(.expanded) .body) { height:auto; }
:deep(.whiteboard:not(.expanded) .canvas) { height:clamp(220px,calc(90dvh - 280px),420px) !important; }
:deep(.whiteboard:not(.expanded) footer) { padding:4px 10px; gap:8px; }
:deep(.whiteboard:not(.expanded) .canvas-help) { font-size:10px; }
:deep(.whiteboard:not(.expanded) .inspector) { display:none; }
@media(max-width:1000px){.dossier-records{grid-template-columns:1fr}.overview-links{grid-template-columns:repeat(3,minmax(0,1fr))}.phase-layout{grid-template-columns:1fr}.phase-list{flex-direction:row;overflow-x:auto}.phase-list button{min-width:190px}.section-bar{align-items:flex-start;flex-direction:column}.execution-summary{grid-template-columns:1fr;gap:12px}}
@media(max-width:600px){.overview-links{grid-template-columns:repeat(2,minmax(0,1fr))}.frozen-facts{grid-template-columns:110px minmax(0,1fr)}}
@media(max-width:1100px){.stage-workspace{grid-template-columns:1fr}.stage-details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px}.stage-basics{grid-column:1/-1}.stage-detail-section{margin:0}.stage-objective{align-items:flex-start;flex-direction:column;gap:3px}}
@media(max-width:600px){.stage-details{grid-template-columns:1fr}}
</style>
