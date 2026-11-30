<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElAlert, ElButton, ElCheckbox, ElEmpty, ElPagination, ElTag } from 'element-plus';
import { businessApi, type BusinessRow, type BusinessContext, type BusinessStep } from '#/api/business';
import { actionIcons } from '#/components/people-office/icons';
import type { ComparisonItem } from './ComparisonRowsEditor.vue';
import ProductHistory from './ProductHistory.vue';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { fileBlob } from '#/components/file-preview/open';
const props=defineProps<{rows:BusinessRow[];productId:string;context?:BusinessContext;page:number;size:number;total:number}>();
const emit=defineEmits<{edit:[row:BusinessRow];action:[row:BusinessRow,step:BusinessStep];pageChange:[page:number];sizeChange:[size:number]}>();
const selected=ref<string[]>([]),details=ref<BusinessRow[]>([]),busy=ref(false),error=ref(''),history=ref('');
let sequence=0;
watch(()=>props.rows.map(row=>row.id).join(','),()=>{selected.value=props.rows.slice(0,5).map(row=>row.id);history.value='';},{immediate:true});
watch(()=>[selected.value.join(','),props.rows.map(row=>`${row.id}:${row.version}`).join(',')],async()=>{
 const ticket=++sequence;details.value=[];error.value='';busy.value=true;
 try{const result=await Promise.all(selected.value.map(id=>businessApi.detail('competitoranalyses',id)));if(ticket===sequence)details.value=result;}
 catch{if(ticket===sequence)error.value='对比资料读取失败，请刷新后重试。';}
 finally{if(ticket===sequence)busy.value=false;}
},{immediate:true});
const productName=computed(()=>props.context?.relations.productId?.find(item=>item.id===props.productId)?.name||'我们的产品');
const items=(row:BusinessRow):ComparisonItem[]=>Array.isArray(row.comparisonRows)?row.comparisonRows:[];
const dimensions=computed(()=>[...new Set(details.value.flatMap(row=>items(row).map(item=>item.dimension)))].length?[...new Set(details.value.flatMap(row=>items(row).map(item=>item.dimension)))]:['目标用户','核心功能','使用体验','差异化能力']);
const lookup=(row:BusinessRow,dimension:string)=>items(row).find(item=>item.dimension===dimension);
const readable=(value:unknown)=>value==='***'?'已脱敏':typeof value==='string'&&value.trim()?value:'待补充';
const status=(row:BusinessRow)=>props.context?.statuses[row.status||'']||'—';
const tone=(row:BusinessRow)=>row.status==='completed'?'success':row.status==='pending'?'warning':row.status==='active'?'primary':'info';
const ourVersions=computed(()=>[...new Set(details.value.map(row=>readable(row.ourVersion)))]);
function ours(dimension:string){
 const values=[...new Set(details.value.map(row=>lookup(row,dimension)?.ours).filter(Boolean))];
 if(ourVersions.value.length>1)return '涉及多个产品版本，请在上方选择同一版本后比较';
 if(values.length>1)return '各份分析对我们的描述不一致，待核实';
 if(!values.length&&details.value.some(row=>row.comparisonRows==='***'))return '已脱敏';
 return readable(values[0]);
}
function ourEvidence(dimension:string){return [...new Set(details.value.map(row=>lookup(row,dimension)?.ourEvidence).filter(Boolean))].join('；');}
function toggle(id:string,checked:boolean){selected.value=checked?[...selected.value,id]:selected.value.filter(value=>value!==id);}
const safeLink=(value:unknown)=>{try{const url=new URL(String(value));return ['https:','http:'].includes(url.protocol)?url.href:'';}catch{return '';}};
</script>
<template>
 <section class="competitor-workspace" aria-label="我们的产品与竞品并排对比">
  <ElEmpty v-if="!rows.length" description="当前产品暂无符合条件的竞品分析" :image-size="80" />
  <template v-else>
   <div class="compare-selection"><span class="selection-label">对比竞品</span><ElCheckbox v-for="row in rows" :key="row.id" :class="{picked:selected.includes(row.id)}" :model-value="selected.includes(row.id)" :disabled="!selected.includes(row.id)&&selected.length>=5" @change="checked=>toggle(row.id,!!checked)">{{readable(row.competitor)}}</ElCheckbox><small>已选 <b>{{selected.length}}</b> / 5</small></div>
   <ElAlert v-if="error" :title="error" type="error" :closable="false" />
   <ElEmpty v-else-if="!selected.length" description="选择竞品后，与我们的产品并排查看" :image-size="70" />
   <div v-else class="matrix-scroll" v-loading="busy" tabindex="0" aria-label="横向滚动查看竞品对比">
    <table class="product-comparison" :style="{minWidth:`${130+(details.length+1)*300}px`,'--product-columns':details.length+1}" aria-label="产品与竞品对比矩阵">
     <thead><tr><th class="dimension">对比维度</th><th class="ours"><div class="column-label"><span class="product-badge primary">我们的产品</span><span class="baseline-label">对比基准</span></div><h2>{{productName}}</h2><div class="column-meta"><span class="version">{{ourVersions.join(' / ')||'版本待补充'}}</span></div></th>
      <th v-for="row in details" :key="row.id"><div class="column-label"><span class="product-badge">竞品</span><ElTag :type="tone(row)" size="small" effect="plain">{{status(row)}}</ElTag></div><div class="column-title"><h2>{{readable(row.competitor)}}</h2><div v-if="row._access.writable.length || row._access.transitions.length" class="column-actions"><ElButton v-if="row._access.writable.length" :icon="actionIcons.edit" size="small" @click="emit('edit',row)">编辑对比</ElButton><ElButton v-for="step in row._access.transitions" :key="step.key" :type="step.key==='cancel'?'danger':'primary'" link size="small" @click="emit('action',row,step)">{{step.label}}</ElButton></div></div><div class="column-meta"><span class="version">{{readable(row.competitorVersion)}}</span><span>{{row.analyzedDate||'日期待补充'}}</span></div></th>
     </tr></thead>
     <tbody><tr v-for="(dimension,index) in dimensions" :key="dimension"><th class="dimension" scope="row"><small class="dimension-index">{{String(index+1).padStart(2,'0')}}</small>{{dimension}}</th><td class="ours"><p>{{ours(dimension)}}</p><small v-if="ourEvidence(dimension)" class="evidence">依据：{{ourEvidence(dimension)}}</small></td><td v-for="row in details" :key="row.id"><p>{{row.comparisonRows==='***'?'已脱敏':readable(lookup(row,dimension)?.theirs)}}</p><small v-if="lookup(row,dimension)?.theirEvidence" class="evidence">依据：{{lookup(row,dimension)?.theirEvidence}}</small></td></tr>
      <tr class="conclusion"><th class="dimension" scope="row"><small class="dimension-index">{{String(dimensions.length+1).padStart(2,'0')}}</small>优势与短板</th><td class="ours"><span class="muted">—</span></td><td v-for="row in details" :key="row.id"><p>{{readable(row.findings)}}</p></td></tr>
      <tr class="recommendation"><th class="dimension" scope="row"><small class="dimension-index">{{String(dimensions.length+2).padStart(2,'0')}}</small>改进建议与行动</th><td class="ours"><span class="muted">—</span></td><td v-for="row in details" :key="row.id"><p>{{readable(row.recommendations)}}</p></td></tr>
      <tr><th class="dimension" scope="row"><small class="dimension-index">{{String(dimensions.length+3).padStart(2,'0')}}</small>范围与依据</th><td class="ours"><span class="muted">—</span></td><td v-for="row in details" :key="row.id"><p>{{readable(row.scope)}}</p><small class="evidence">{{readable(row.evidence)}}</small><a v-if="safeLink(row.sourceUrl)" :href="safeLink(row.sourceUrl)" target="_blank" rel="noopener noreferrer">原始资料 ↗</a><div v-for="file in Array.isArray(row.files)?row.files:[]" :key="file.id" class="file"><FilePreviewButton :name="file.name" :load="async()=>fileBlob(await businessApi.file('competitoranalyses',row.id,file.id))" />{{file.name}}</div><details v-if="row.notes"><summary>备注</summary><p>{{row.notes}}</p></details><ElButton link size="small" @click="history=history===row.id?'':row.id">{{history===row.id?'收起记录':'办理记录'}}</ElButton><ProductHistory v-if="history===row.id" :record="row" /></td></tr>
     </tbody>
    </table>
   </div>
  </template>
  <div class="pagination"><ElPagination :current-page="page" :page-size="size" :total="total" :page-sizes="[20,50,100]" layout="total, sizes, prev, pager, next" @current-change="emit('pageChange',$event)" @size-change="emit('sizeChange',$event)" /></div>
 </section>
</template>
<style scoped>
.competitor-workspace{min-width:0}
.compare-selection{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:2px 0 14px;font-size:12px;min-height:34px}
.selection-label{color:var(--el-text-color-secondary);margin-right:6px}
.compare-selection small{margin-left:auto;color:var(--el-text-color-secondary);white-space:nowrap;font-variant-numeric:tabular-nums}.compare-selection small b{color:var(--el-text-color-primary);font-weight:600}
.compare-selection :deep(.el-checkbox){margin:0;padding:0 11px;height:30px;border:1px solid var(--el-border-color-lighter);border-radius:7px;background:var(--el-fill-color-lighter);transition:background .15s,border-color .15s}
.compare-selection :deep(.el-checkbox.picked){background:var(--el-color-primary-light-9);border-color:var(--el-color-primary-light-7)}.compare-selection :deep(.el-checkbox__label){font-size:12px;padding-left:7px;font-weight:500}
.matrix-scroll{overflow:auto;max-height:calc(100dvh - 355px);min-height:320px;border:1px solid var(--el-border-color-lighter);border-radius:12px;scrollbar-gutter:stable}
.product-comparison{width:100%;border-spacing:0;table-layout:fixed;font-size:13px}
.product-comparison th,.product-comparison td{padding:12px 16px;border-right:1px solid var(--el-border-color-lighter);border-bottom:1px solid var(--el-border-color-lighter);vertical-align:top;background:var(--el-bg-color);text-align:left}
.product-comparison th:last-child,.product-comparison td:last-child{border-right:0}.product-comparison tbody tr:last-child>*{border-bottom:0}
.product-comparison .dimension{width:130px;padding-left:10px;padding-right:10px;position:sticky;left:0;z-index:2;background:var(--el-fill-color-lighter);font-size:12px;font-weight:600;overflow-wrap:anywhere;line-height:1.8}
.product-comparison .ours{width:calc((100% - 130px)/var(--product-columns));position:sticky;left:130px;z-index:2;background:color-mix(in srgb,var(--el-color-primary) 3%,var(--el-bg-color));box-shadow:4px 0 7px -7px var(--el-text-color-placeholder)}
.product-comparison thead th{position:sticky;top:0;z-index:3;background:var(--el-bg-color);font-weight:400;padding-top:14px;padding-bottom:14px;border-top:3px solid var(--el-border-color-light)}
.product-comparison thead .dimension,.product-comparison thead .ours{z-index:4}.product-comparison thead .dimension{background:var(--el-fill-color-lighter);vertical-align:middle;font-size:12px;font-weight:500;color:var(--el-text-color-secondary)}
.product-comparison thead .ours{background:color-mix(in srgb,var(--el-color-primary) 6%,var(--el-bg-color));border-top-color:var(--el-color-primary)}
.product-comparison small.dimension-index{display:inline-block;margin-right:8px;font-size:10px;font-weight:500;color:var(--el-text-color-placeholder);font-variant-numeric:tabular-nums}
.column-label{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11px;min-height:22px}.column-label :deep(.el-tag){flex-shrink:0;font-size:10px;height:20px;padding:0 6px;border-radius:5px}
.product-badge{padding:2px 7px;border-radius:5px;background:var(--el-fill-color-light);color:var(--el-text-color-secondary);font-weight:500}.product-badge.primary{color:var(--el-color-primary);background:var(--el-color-primary-light-8);font-weight:600}.baseline-label{font-size:10px;color:var(--el-color-primary)}
.product-comparison h2{font-size:16px;line-height:1.45;margin:8px 0 7px;font-weight:600;overflow-wrap:anywhere;letter-spacing:.1px}
.column-meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:11px;color:var(--el-text-color-secondary);line-height:1.6}.column-meta .version{font-variant-numeric:tabular-nums}
.column-meta>span+span{padding-left:8px;border-left:1px solid var(--el-border-color)}
.product-comparison p{margin:0;white-space:pre-wrap;line-height:1.7;overflow-wrap:anywhere;color:var(--el-text-color-primary)}
.product-comparison small{font-size:11px;color:var(--el-text-color-secondary);font-weight:400;line-height:1.6;overflow-wrap:anywhere}
.column-title{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:8px 0 7px}.column-title h2{flex:1;min-width:120px;margin:0}.column-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-left:auto}.column-actions :deep(.el-button){margin:0;font-size:11px;height:24px}.column-actions :deep(.el-button--small:not(.is-link)){padding:4px 7px}
.evidence{display:block;margin-top:7px;padding-left:8px;border-left:2px solid var(--el-border-color-light)}
.recommendation td:not(.ours){background:color-mix(in srgb,var(--el-color-success) 4%,var(--el-bg-color))}.conclusion>*{border-top:2px solid var(--el-border-color-light)}.conclusion th,.recommendation th{font-weight:600}
.product-comparison tbody tr:hover td:not(.ours){background:color-mix(in srgb,var(--el-color-primary) 2%,var(--el-bg-color))}.product-comparison tbody tr:hover td.ours{background:color-mix(in srgb,var(--el-color-primary) 5%,var(--el-bg-color))}
.muted{color:var(--el-text-color-placeholder);font-size:12px;line-height:1.7}
.product-comparison a,.product-comparison summary{color:var(--el-color-primary);font-size:12px;cursor:pointer;margin:8px 0;display:block}.file{display:flex;gap:6px;align-items:center;font-size:12px;margin-top:8px}
.pagination{display:flex;justify-content:flex-end;margin-top:12px;overflow:auto}
@media(max-width:800px){.matrix-scroll{max-height:none}.product-comparison .ours{position:static}.product-comparison thead .ours{position:sticky}.compare-selection small{width:100%;margin:0}}
</style>
