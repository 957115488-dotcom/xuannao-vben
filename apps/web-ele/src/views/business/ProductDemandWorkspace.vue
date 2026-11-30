<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElAlert, ElButton, ElEmpty, ElMessage, ElPagination, ElTag } from 'element-plus';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { createIconifyIcon } from '@vben/icons';
import { businessApi, type BusinessContext, type BusinessRow, type BusinessStep } from '#/api/business';
import ProductDemandDetail from './ProductDemandDetail.vue';
const props=defineProps<{moduleKey:string;rows:BusinessRow[];productId:string;context?:BusinessContext;page:number;size:number;total:number}>();
const emit=defineEmits<{edit:[row:BusinessRow];action:[row:BusinessRow,step:BusinessStep];open:[row:BusinessRow];pageChange:[page:number];sizeChange:[size:number];saved:[row:BusinessRow];refresh:[]}>();
const FeedbackIcon=createIconifyIcon('lucide:message-square-text'), CalendarIcon=createIconifyIcon('lucide:calendar-days'), GripIcon=createIconifyIcon('lucide:grip-vertical');
const feedback=computed(()=>props.moduleKey==='productfeedback');
const selectedId=ref(''),record=ref<BusinessRow>(),busy=ref(false),error=ref(''),dialog=ref(false),pane=ref<HTMLElement>();
let sequence=0;
watch(()=>props.productId,()=>{selectedId.value='';dialog.value=false;});
watch(()=>props.rows.map(r=>r.id).join(','),()=>{if(!props.rows.some(r=>r.id===selectedId.value))selectedId.value=feedback.value?props.rows[0]?.id||'':'';},{immediate:true});
const selected=computed(()=>props.rows.find(r=>r.id===selectedId.value));
async function loadDetail(){const ticket=++sequence;record.value=undefined;error.value='';busy.value=false;if(!selected.value)return;busy.value=true;try{const result=await businessApi.detail(props.moduleKey,selected.value.id);if(ticket===sequence)record.value=result;}catch{if(ticket===sequence)error.value='详情读取失败，请重试。';}finally{if(ticket===sequence)busy.value=false;}}
watch(()=>[selected.value?.id,selected.value?.version],()=>{void loadDetail();if(pane.value)pane.value.scrollTop=0;},{immediate:true});
function choose(row:BusinessRow){if(draggingId.value||savingId.value===row.id||Date.now()<suppressClickUntil)return;selectedId.value=row.id;if(!feedback.value)dialog.value=true;}
function edit(row:BusinessRow){dialog.value=false;emit('edit',row);}
function action(row:BusinessRow,step:BusinessStep){dialog.value=false;emit('action',row,step);}
function open(row:BusinessRow){dialog.value=false;emit('open',row);}
const text=(row:BusinessRow,key:string)=>row[key]==='***'?'已脱敏':String(row[key]??'').trim()||'—';
const owner=(row:BusinessRow)=>row._memberNames?.[row.assigneeId]||props.context?.members.find(m=>m.id===row.assigneeId)?.name||'未分配';
const state=(row:BusinessRow)=>props.context?.statuses[row.status||'']||'—';
const tone=(row:BusinessRow)=>['completed','approved'].includes(row.status||'')?'success':row.status==='pending'?'warning':row.status==='active'?'primary':'info';
const ordinal=(row:BusinessRow)=>String((props.page-1)*props.size+(feedback.value?props.rows:lanes.value.flatMap(lane=>lane.rows)).findIndex(r=>r.id===row.id)+1).padStart(2,'0');
const priorities=['紧急','重要','普通'];
const draggingId=ref(''),dropPriority=ref(''),savingId=ref(''),saveError=ref('');
const pendingMove=ref<{id:string;priority:string}>();
let suppressClickUntil=0;
const boardRows=computed(()=>props.rows.map(row=>pendingMove.value?.id===row.id?{...row,priority:pendingMove.value.priority}:row));
const editable=(row:BusinessRow)=>props.moduleKey==='requirements'&&['draft','active'].includes(row.status||'')&&row._access.writable.includes('priority');
const canDrag=(row:BusinessRow)=>editable(row)&&!savingId.value;
function endDrag(){draggingId.value='';dropPriority.value='';suppressClickUntil=Date.now()+300;}
function startDrag(event:DragEvent,row:BusinessRow){
 if(!canDrag(row)){event.preventDefault();return;}
 draggingId.value=row.id;
 if(event.dataTransfer){event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',row.id);}
}
function dragOver(event:DragEvent,priority:string){
 const row=props.rows.find(item=>item.id===draggingId.value);
 if(!row||!canDrag(row)||!priorities.includes(priority)||row.priority===priority)return;
 event.preventDefault();dropPriority.value=priority;if(event.dataTransfer)event.dataTransfer.dropEffect='move';
}
function dragLeave(event:DragEvent,priority:string){if(!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node|null)&&dropPriority.value===priority)dropPriority.value='';}
function drop(event:DragEvent,priority:string){
 event.preventDefault();const row=props.rows.find(item=>item.id===draggingId.value);endDrag();
 if(row)void movePriority(row,priority);
}
async function movePriority(row:BusinessRow,priority:string){
 if(!canDrag(row)||!priorities.includes(priority)||row.priority===priority)return;
 savingId.value=row.id;pendingMove.value={id:row.id,priority};saveError.value='';
 try{const saved=await businessApi.save('requirements',row.id,{priority,version:row.version});emit('saved',saved);ElMessage.success('优先级已调整为'+priority);}
 catch{saveError.value='未能确认优先级保存结果，已恢复显示，请刷新核对后重试。';emit('refresh');}
 finally{pendingMove.value=undefined;savingId.value='';}
}
function priorityKey(event:KeyboardEvent,row:BusinessRow){
 if(!event.altKey||!['ArrowLeft','ArrowRight'].includes(event.key)||!canDrag(row))return;
 const index=priorities.indexOf(row.priority),next=index+(event.key==='ArrowLeft'?-1:1);
 if(index>=0&&next>=0&&next<priorities.length){event.preventDefault();void movePriority(row,priorities[next]!);}
}
watch(()=>props.productId,()=>{endDrag();saveError.value='';});
const lanes=computed(()=>{
 const known=priorities;
 return [...known,...(boardRows.value.some(r=>!known.includes(r.priority))?['未分类']:[])].map((label,index)=>({label,tone:['danger','warning','primary','info'][index],rows:boardRows.value.filter(r=>label==='未分类'?!known.includes(r.priority):r.priority===label)}));
});
</script>
<template>
 <section class="demand-workspace" :aria-label="feedback?'当前产品用户反馈':'当前产品需求看板'">
  <ElEmpty v-if="!rows.length" :description="feedback?'当前产品暂无符合条件的用户反馈':'当前产品暂无符合条件的产品需求'" :image-size="80" />
  <div v-else-if="feedback" class="feedback-inbox">
   <aside aria-label="选择用户反馈"><div class="list-title"><FeedbackIcon />反馈收件箱<span>{{total}}</span></div><button v-for="row in rows" :key="row.id" class="feedback-card" type="button" :class="{selected:selectedId===row.id}" :aria-pressed="selectedId===row.id" @click="choose(row)"><div class="card-top"><span>{{ordinal(row)}} · {{text(row,'channel')}}</span><ElTag size="small" :type="tone(row)">{{state(row)}}</ElTag></div><h3>{{row.name}}</h3><p v-if="row.problem">{{text(row,'problem')}}</p><div class="card-foot"><span>{{owner(row)}}</span><span>{{text(row,'priority')}}优先级</span></div></button></aside>
   <div ref="pane" class="feedback-detail" v-loading="busy"><ElAlert v-if="error" :title="error" type="error" :closable="false"><ElButton link @click="loadDetail">重试</ElButton></ElAlert><ProductDemandDetail v-else-if="record" :record="record" :module-key="moduleKey" :context="context" @edit="edit" @action="action" @open="open" /></div>
  </div>
  <template v-else>
   <ElAlert v-if="saveError" class="move-error" :title="saveError" type="error" show-icon @close="saveError=''" />
   <div class="board-caption"><strong>需求优先级</strong><span>本页 {{rows.length}} 项</span></div>
   <div class="requirements-board"><section v-for="lane in lanes" :key="lane.label" class="lane" :class="[lane.tone,{'drop-ready':dropPriority===lane.label}]" role="region" :aria-label="`${lane.label}优先级`" @dragover="dragOver($event,lane.label)" @dragleave="dragLeave($event,lane.label)" @drop="drop($event,lane.label)"><header><i /><h2>{{dropPriority===lane.label?`松开设为${lane.label}`:lane.label}}</h2><span>{{lane.rows.length}}</span></header><div class="lane-body"><div v-if="!lane.rows.length" class="lane-empty">暂无{{lane.label}}需求</div><button v-for="row in lane.rows" :key="row.id" type="button" class="requirement-card" :class="{draggable:canDrag(row),dragging:draggingId===row.id,saving:savingId===row.id}" :draggable="canDrag(row)" :aria-busy="savingId===row.id" :aria-description="editable(row)?'拖动到其他优先级栏，或按 Alt 加左右方向键调整优先级':'当前需求只读'" @dragstart="startDrag($event,row)" @dragend="endDrag" @keydown="priorityKey($event,row)" :aria-label="`查看需求：${row.name}`" @click="choose(row)"><div class="card-top"><span>{{ordinal(row)}} · {{text(row,'requirementType')}}</span><ElTag size="small" :type="tone(row)">{{state(row)}}</ElTag></div><h3>{{row.name}}</h3><div class="criteria"><span>验收要点</span><p>{{text(row,'criteria')}}</p></div><div class="card-foot"><span><GripIcon v-if="editable(row)" class="drag-grip" title="拖动调整优先级" />{{savingId===row.id?'保存中…':owner(row)}}</span><span><CalendarIcon />{{text(row,'dueDate')}}</span></div></button></div></section></div>
  </template>
  <div class="pagination"><ElPagination :current-page="page" :page-size="size" :total="total" :page-sizes="[20,50,100]" layout="total, sizes, prev, pager, next" @current-change="emit('pageChange',$event)" @size-change="emit('sizeChange',$event)" /></div>
  <ElDialog v-model="dialog" title="需求详情" width="min(1000px, 94vw)" read-only destroy-on-close><div v-loading="busy" class="requirement-detail"><ElAlert v-if="error" :title="error" type="error" :closable="false"><ElButton link @click="loadDetail">重试</ElButton></ElAlert><ProductDemandDetail v-else-if="record" :record="record" :module-key="moduleKey" :context="context" @edit="edit" @action="action" @open="open" /></div></ElDialog>
 </section>
</template>
<style scoped>
.demand-workspace{min-width:0}.feedback-inbox{display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px;height:clamp(340px,calc(100dvh - 325px),800px)}aside,.feedback-detail{overflow:auto;min-width:0}.list-title{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;padding:5px 2px 12px}.list-title svg{width:16px;color:var(--el-color-primary)}.list-title span{margin-left:auto;color:var(--el-text-color-secondary);font-size:12px}button{text-align:left}.feedback-card{display:block;width:100%;border:1px solid var(--el-border-color-lighter);border-radius:9px;padding:12px;margin-bottom:10px;background:var(--el-bg-color);transition:border-color .15s}.feedback-card.selected{border-color:var(--el-color-primary);background:var(--el-color-primary-light-9)}.feedback-card:hover,.requirement-card:hover{border-color:var(--el-color-primary-light-5)}.feedback-detail{border:1px solid var(--el-border-color-lighter);border-radius:12px}.card-top,.card-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--el-text-color-secondary)}.card-top :deep(.el-tag){flex-shrink:0}.card-top>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}h3{font-size:14px;font-weight:600;line-height:1.65;margin:10px 0;overflow-wrap:anywhere}.feedback-card p,.criteria p{font-size:12px;line-height:1.7;margin:0;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.feedback-card p{color:var(--el-text-color-secondary);-webkit-line-clamp:2}.card-foot{margin-top:12px}.card-foot>span{display:flex;align-items:center;gap:5px}.card-foot svg{width:13px;height:13px}.board-caption{display:flex;align-items:center;justify-content:space-between;font-size:12px;margin:2px 0 12px}.board-caption strong{font-weight:600;font-size:13px}.board-caption span{color:var(--el-text-color-secondary)}.requirements-board{display:flex;gap:14px;overflow:auto;min-height:340px;max-height:calc(100dvh - 350px)}.lane{flex:1 0 260px;min-width:0;background:var(--el-fill-color-lighter);border:1px solid var(--el-border-color-lighter);border-radius:10px;overflow:auto}.lane>header{display:flex;align-items:center;gap:8px;position:sticky;top:0;padding:13px 14px;background:var(--el-fill-color-lighter);z-index:1}.lane h2{font-size:13px;font-weight:600;margin:0}.lane header>span{margin-left:auto;font-size:12px;color:var(--el-text-color-secondary)}.lane i{width:7px;height:7px;border-radius:50%;background:var(--el-color-primary)}.lane.danger i{background:var(--el-color-danger)}.lane.warning i{background:var(--el-color-warning)}.lane.info i{background:var(--el-color-info)}.lane-body{padding:0 10px 10px}.requirement-card{display:block;width:100%;padding:14px;border:1px solid var(--el-border-color-lighter);border-radius:8px;background:var(--el-bg-color);margin-bottom:10px;transition:border-color .15s,box-shadow .15s}.requirement-card:hover{box-shadow:var(--el-box-shadow-lighter)}.criteria{padding-top:8px;border-top:1px solid var(--el-border-color-lighter)}.criteria>span{font-size:10px;color:var(--el-text-color-secondary);display:block;margin-bottom:5px}.criteria p{color:var(--el-text-color-regular)}.lane-empty{padding:55px 8px;text-align:center;font-size:12px;color:var(--el-text-color-placeholder)}.pagination{display:flex;justify-content:flex-end;overflow:auto;margin-top:12px}.requirement-detail{max-height:70vh;overflow:auto;min-height:160px}button:focus-visible{outline:2px solid var(--el-color-primary);outline-offset:2px}@media(max-width:900px){.feedback-inbox{grid-template-columns:240px minmax(0,1fr)}}@media(max-width:700px){.feedback-inbox{display:block;height:auto}.feedback-inbox aside{display:flex;gap:10px;margin-bottom:12px}.list-title{display:none}.feedback-card{flex:0 0 240px}.feedback-detail{max-height:70vh}.requirements-board{max-height:none}}
.requirement-card.draggable{cursor:grab}.requirement-card.draggable:active{cursor:grabbing}.requirement-card.dragging{opacity:.45}.requirement-card.saving{opacity:.65;cursor:wait}.lane.drop-ready{border:1px dashed var(--el-color-primary);background:var(--el-color-primary-light-9)}.lane.drop-ready>header{background:var(--el-color-primary-light-9);color:var(--el-color-primary)}.drag-grip{color:var(--el-text-color-placeholder)}.move-error{margin-bottom:12px}
</style>
