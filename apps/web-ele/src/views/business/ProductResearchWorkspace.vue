<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElAlert, ElButton, ElCheckbox, ElEmpty, ElPagination, ElTag } from 'element-plus';
import { createIconifyIcon } from '@vben/icons';
import { businessApi, type BusinessContext, type BusinessRow, type BusinessStep } from '#/api/business';
import { actionIcons } from '#/components/people-office/icons';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { fileBlob } from '#/components/file-preview/open';
import ProductHistory from './ProductHistory.vue';

const props=defineProps<{moduleKey:string;rows:BusinessRow[];context?:BusinessContext;page:number;size:number;total:number}>();
const emit=defineEmits<{edit:[row:BusinessRow];action:[row:BusinessRow,step:BusinessStep];pageChange:[page:number];sizeChange:[size:number]}>();
const ResearchIcon=createIconifyIcon('lucide:messages-square'), CompareIcon=createIconifyIcon('lucide:scan-search');
const isResearch=computed(()=>props.moduleKey==='userresearch');
const selectedId=ref(''),productId=ref(''),compared=ref<string[]>([]),activeField=ref('findings'),historyOpen=ref(false);
const record=ref<BusinessRow>(),busy=ref(false),error=ref('');
const detailPane=ref<HTMLElement>();
let sequence=0;
const groups=computed(()=>[...new Set(props.rows.map(row=>String(row.productId||'')))]);
watch(()=>groups.value.join(','),()=>{if(!groups.value.includes(productId.value))productId.value=groups.value[0]||'';},{immediate:true});
const groupRows=computed(()=>isResearch.value?props.rows:props.rows.filter(row=>String(row.productId||'')===(groups.value.includes(productId.value)?productId.value:groups.value[0])));
const selected=computed(()=>groupRows.value.find(row=>row.id===selectedId.value)||groupRows.value[0]);
const comparison=computed(()=>groupRows.value.filter(row=>compared.value.includes(row.id)));
const dimensions=[{key:'scope',label:'比较范围与版本'},{key:'findings',label:'能力与差异'},{key:'evidence',label:'事实依据'},{key:'recommendations',label:'机会与建议'}];
const hasResearchResults=computed(()=>!!(record.value?.findings||record.value?.recommendations));
const researchPrimary=computed(()=>hasResearchResults.value?[{key:'findings',label:'关键发现'},{key:'recommendations',label:'改进建议'}]:[{key:'questions',label:'研究问题'},{key:'plan',label:'执行计划'}]);
const text=(row:BusinessRow,key:string)=>row[key]===undefined?'暂无可展示内容':row[key]==='***'?'已脱敏':String(row[key]??'').trim()||'暂未填写';
const productName=(id:string)=>props.context?.relations.productId?.find(item=>item.id===id)?.name || '产品信息不可见';
const owner=(row:BusinessRow)=>row._memberNames?.[row.assigneeId]||props.context?.members.find(item=>item.id===row.assigneeId)?.name||'—';
const state=(row:BusinessRow)=>props.context?.statuses[row.status||'']||'—';
const tone=(row:BusinessRow)=>row.status==='completed'?'success':row.status==='pending'?'warning':row.status==='active'?'primary':'info';
const sourceUrl=computed(()=>{try{const url=new URL(record.value?.sourceUrl||'');return ['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}});
function choose(row:BusinessRow,field='findings'){selectedId.value=row.id;activeField.value=field;historyOpen.value=false;}
watch(()=>[selectedId.value,activeField.value],()=>{if(detailPane.value)detailPane.value.scrollTop=0;});
function toggleCompare(row:BusinessRow,checked:boolean){compared.value=checked?[...compared.value,row.id]:compared.value.filter(id=>id!==row.id);}
watch(()=>groupRows.value.map(row=>row.id).join(','),()=>{
  compared.value=groupRows.value.slice(0,3).map(row=>row.id);
  if(!groupRows.value.some(row=>row.id===selectedId.value))selectedId.value=groupRows.value[0]?.id||'';
},{immediate:true});
async function loadDetail(){
  const ticket=++sequence;record.value=undefined;error.value='';historyOpen.value=false;
  if(!selected.value){busy.value=false;return;}
  busy.value=true;
  try{const result=await businessApi.detail(props.moduleKey,selected.value.id);if(ticket===sequence)record.value=result;}
  catch{if(ticket===sequence)error.value='资料读取失败或查看权限已变化，请重试。';}
  finally{if(ticket===sequence)busy.value=false;}
}
watch(()=>[props.moduleKey,selected.value?.id,selected.value?.version],()=>void loadDetail(),{immediate:true});
</script>

<template>
  <section class="research-workspace" :class="{competitive:!isResearch}" :aria-label="isResearch?'用户调研工作区':'竞品分析工作区'">
    <ElEmpty v-if="!rows.length" description="当前筛选条件下暂无资料" :image-size="90" />
    <template v-else>
      <header v-if="!isResearch" class="comparison-header"><label>分析产品<select v-model="productId" aria-label="选择对比所属产品"><option v-for="id in groups" :key="id" :value="id">{{ productName(id) }}</option></select></label><span>本页 {{ groupRows.length }} 份分析 · 最多同时对比 3 份</span></header>
      <div class="workspace-columns">
        <aside v-if="isResearch" class="research-list" aria-label="选择当前产品的调研项目">
          <h2 class="research-list-title"><ResearchIcon />调研项目<span>{{total}}</span></h2>
          <button v-for="row in rows" :key="row.id" type="button" class="research-card" :class="{selected:selected?.id===row.id}" :aria-pressed="selected?.id===row.id" @click="choose(row)">
            <div class="card-eyebrow"><span><ResearchIcon />{{ text(row,'method') }}</span><ElTag size="small" :type="tone(row)">{{ state(row) }}</ElTag></div>
            <h3>{{ row.name || '未命名调研' }}</h3>
            <div class="card-footer"><span>{{ owner(row) }} · {{ row.dueDate||'日期未定' }}</span></div>
          </button>
        </aside>
        <div v-else class="comparison-main">
          <div class="competitor-cards" aria-label="选择竞品分析">
            <article v-for="row in groupRows" :key="row.id" :class="{selected:selected?.id===row.id}"><button type="button" :aria-pressed="selected?.id===row.id" @click="choose(row)"><span class="competitor-symbol"><CompareIcon /></span><h3>{{ text(row,'competitor') }}</h3><p>{{ row.analyzedDate||'日期未定' }} · {{ owner(row) }}</p></button><footer><ElTag size="small" :type="tone(row)">{{ state(row) }}</ElTag><ElCheckbox :model-value="compared.includes(row.id)" :disabled="!compared.includes(row.id)&&comparison.length>=3" :aria-label="`对比${row.competitor||row.name}`" @change="value=>toggleCompare(row,!!value)">参与对比</ElCheckbox></footer></article>
          </div>
          <div class="matrix-title"><h3>分析对比</h3><span>点击内容，在右侧查看完整资料与依据</span></div>
          <div v-if="comparison.length" class="matrix-scroll"><table class="comparison-matrix"><thead><tr><th scope="col">比较内容</th><th v-for="row in comparison" :key="row.id" scope="col">{{ text(row,'competitor') }}<small>{{ row.analyzedDate }}</small></th></tr></thead><tbody><tr v-for="dimension in dimensions" :key="dimension.key"><th scope="row">{{ dimension.label }}</th><td v-for="row in comparison" :key="row.id"><button type="button" :class="{active:selected?.id===row.id&&activeField===dimension.key}" :aria-label="`${row.competitor}：${dimension.label}`" @click="choose(row,dimension.key)"><span>{{ text(row,dimension.key) }}</span></button></td></tr></tbody></table></div>
          <ElEmpty v-else description="选择上方竞品参与对比" :image-size="65" />
        </div>
        <section ref="detailPane" class="research-detail" v-loading="busy" aria-label="选中资料详情">
          <ElAlert v-if="error" :title="error" type="error" :closable="false"><ElButton link @click="loadDetail">重试</ElButton></ElAlert>
          <template v-if="record">
            <header class="detail-heading"><div><span v-if="!isResearch" class="detail-kicker">{{ text(record,'competitor') }}<ElTag size="small" :type="tone(record)">{{ state(record) }}</ElTag></span><h2>{{ record.name }} <ElTag v-if="isResearch" size="small" :type="tone(record)">{{ state(record) }}</ElTag></h2><p><template v-if="!isResearch">{{ productName(record.productId) }} · </template><template v-else>{{ text(record,'method') }} · </template>{{ owner(record) }} · {{ (isResearch?record.dueDate:record.analyzedDate)||'日期未定' }}<template v-if="isResearch&&Object.hasOwn(record,'sampleSize')"> · 有效样本 {{record.sampleSize??0}} 份</template></p></div>
              <div class="detail-actions"><ElButton v-if="record._access.writable.length" :icon="actionIcons.edit" size="small" @click="emit('edit',record)">编辑资料</ElButton><ElButton v-for="step in record._access.transitions" :key="step.key" size="small" :type="step.key==='cancel'?'danger':'primary'" plain @click="emit('action',record,step)">{{ step.label }}</ElButton><ElButton size="small" :aria-pressed="historyOpen" @click="historyOpen=!historyOpen">{{historyOpen?'研究内容':'办理记录'}}</ElButton></div>
            </header>
            <ProductHistory v-if="historyOpen" :record="record" />
            <template v-else>
              <template v-if="isResearch">
                <p class="research-audience"><span>调研对象</span>{{ text(record,'audience') }}</p>
                <div class="key-insights"><section v-for="section in researchPrimary" :key="section.key" :class="['insight',section.key]"><h3>{{ section.label }}</h3><p>{{ text(record,section.key) }}</p></section></div>
                <section v-if="record.evidence" class="research-evidence"><h3>依据</h3><p>{{text(record,'evidence')}}</p></section>
                <details :key="record.id" class="research-process" v-if="hasResearchResults||record.notes"><summary>调研过程{{record.notes?'与备注':''}}</summary><template v-if="hasResearchResults"><h3>研究问题</h3><p>{{text(record,'questions')}}</p><h3>执行计划</h3><p>{{text(record,'plan')}}</p></template><template v-if="record.notes"><h3>备注</h3><p>{{text(record,'notes')}}</p></template></details>
              </template>
              <template v-else><section v-for="dimension in [...dimensions].sort((a,b)=>Number(b.key===activeField)-Number(a.key===activeField))" :key="dimension.key" class="study-section" :class="{highlight:activeField===dimension.key}"><h3>{{ dimension.label }}</h3><p>{{ text(record,dimension.key) }}</p></section><a v-if="sourceUrl" class="source-link" :href="sourceUrl" target="_blank" rel="noopener noreferrer">打开原始资料 ↗</a></template>
              <section v-if="!isResearch&&record.notes" class="study-section"><h3>备注</h3><p>{{ text(record,'notes') }}</p></section>
              <section v-if="Array.isArray(record.files)&&record.files.length" class="evidence-files"><h3>研究附件</h3><div v-for="file in record.files" :key="file.id"><FilePreviewButton :name="file.name" :load="async()=>fileBlob(await businessApi.file(moduleKey,record!.id,file.id))" /><span>{{ file.name }}</span></div></section>
            </template>
          </template>
        </section>
      </div>
    </template>
    <div class="workspace-pagination"><ElPagination :current-page="page" :page-size="size" :total="total" :page-sizes="[20,50,100]" layout="total, sizes, prev, pager, next" @current-change="emit('pageChange',$event)" @size-change="emit('sizeChange',$event)" /></div>
  </section>
</template>

<style scoped>
.research-list-title{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;padding:4px 2px}.research-list-title svg{width:16px;height:16px;color:var(--el-color-primary)}.research-list-title span{margin-left:auto;font-size:12px;color:var(--el-text-color-secondary)}.research-view-tabs{display:flex;gap:20px;border-bottom:1px solid var(--el-border-color-lighter);margin-bottom:12px}.research-view-tabs button{padding:0 0 9px;font-size:13px;color:var(--el-text-color-secondary);border-bottom:2px solid transparent}.research-view-tabs button[aria-selected=true]{color:var(--el-color-primary);border-bottom-color:var(--el-color-primary);font-weight:600}
.card-eyebrow :deep(.el-tag),.detail-kicker :deep(.el-tag){flex-shrink:0}
.competitor-cards article>button .competitor-symbol{float:left;margin:0 9px 6px 0}
.research-workspace{min-width:0;min-height:420px}.workspace-columns{display:grid;grid-template-columns:290px minmax(0,1fr);gap:18px;align-items:start}.research-list{display:grid;gap:10px;max-height:calc(100dvh - 350px);min-height:360px;overflow:auto;padding:1px 4px 2px 1px}.research-card{position:relative;display:block;text-align:left;border:1px solid var(--el-border-color-lighter);border-radius:10px;padding:15px;background:var(--el-bg-color);transition:border-color .15s,background .15s}.research-card.selected,.competitor-cards article.selected{border-color:var(--el-color-primary);background:var(--el-color-primary-light-9)}.research-card:hover{border-color:var(--el-color-primary-light-5)}.card-eyebrow,.card-footer,.competitor-cards footer{display:flex;justify-content:space-between;align-items:center;gap:8px}.card-eyebrow>span{display:flex;align-items:center;gap:6px;color:var(--el-color-primary);font-size:12px}.card-eyebrow svg{width:15px;height:15px}h3,h2,p{margin:0}.research-card h3{font-size:14px;font-weight:600;line-height:1.6;margin:10px 0 4px}.card-product,.card-footer,.card-question{font-size:12px;color:var(--el-text-color-secondary);line-height:1.6}.card-question{margin:10px 0 14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.card-footer strong{color:var(--el-text-color-primary);white-space:nowrap}.card-footer small{font-weight:400}.card-index{position:absolute;bottom:2px;right:6px;font-size:9px;color:var(--el-text-color-placeholder)}.research-detail{min-width:0;min-height:360px;max-height:calc(100dvh - 350px);overflow:auto;border:1px solid var(--el-border-color-lighter);border-radius:12px;background:var(--el-bg-color);padding:20px}.detail-heading{border-bottom:1px solid var(--el-border-color-lighter);padding-bottom:14px;margin-bottom:16px}.detail-kicker{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--el-color-primary)}.detail-heading h2{font-size:19px;font-weight:600;line-height:1.5;margin:8px 0}.detail-heading p{font-size:12px;color:var(--el-text-color-secondary);line-height:1.6}.detail-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}.detail-actions .el-button+.el-button{margin-left:0}.research-facts{display:grid;grid-template-columns:minmax(0,1fr) 110px;gap:12px;padding:12px 16px;border-radius:8px;background:var(--el-fill-color-lighter);margin-bottom:16px}.research-facts>span{font-size:11px;color:var(--el-text-color-secondary)}.research-facts strong{display:block;color:var(--el-text-color-primary);font-size:13px;font-weight:500;line-height:1.6;margin-top:4px}.study-sections{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.study-section{border:1px solid var(--el-border-color-lighter);border-radius:9px;padding:14px;margin-bottom:12px}.study-sections .study-section{margin:0}.study-section h3,.evidence-files h3{font-size:13px;font-weight:600;margin-bottom:9px;display:flex;align-items:center;gap:7px}.study-section h3>span{color:var(--el-text-color-placeholder);font-size:11px;font-weight:500}.study-section p{font-size:13px;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere}.study-section.recommendations{grid-column:1/-1;background:var(--el-color-primary-light-9);border-color:var(--el-color-primary-light-7)}.study-section.findings{border-left:3px solid var(--el-color-primary)}.evidence-files{margin-top:16px}.evidence-files>div{display:flex;align-items:center;gap:8px;font-size:12px;padding:5px 0}.workspace-pagination{display:flex;justify-content:flex-end;margin-top:16px;overflow:auto}.comparison-header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;font-size:12px;color:var(--el-text-color-secondary)}.comparison-header label{display:flex;align-items:center;gap:12px}.comparison-header select{max-width:360px;padding:6px 12px;border:1px solid var(--el-border-color);border-radius:6px;background:var(--el-bg-color);color:var(--el-text-color-primary);font-size:13px}.competitive .workspace-columns{grid-template-columns:minmax(0,1fr) 340px}.competitive .research-detail,.comparison-main{max-height:calc(100dvh - 390px);min-height:350px;overflow:auto}.competitive .research-detail{padding:16px}.competitive .detail-heading h2{font-size:15px}.competitor-cards{display:flex;gap:10px;overflow-x:auto;padding-bottom:10px}.competitor-cards article{flex:0 0 230px;border:1px solid var(--el-border-color-lighter);border-radius:10px;padding:12px}.competitor-cards article>button{text-align:left;width:100%}.competitor-symbol{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:8px;color:var(--el-color-primary);background:var(--el-color-primary-light-9);margin-bottom:8px}.competitor-symbol svg{width:18px;height:18px}.competitor-cards h3{font-size:14px;font-weight:600}.competitor-cards p{font-size:11px;color:var(--el-text-color-secondary);margin-top:6px}.competitor-cards footer{margin-top:8px}.matrix-title{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:8px 0 12px}.matrix-title h3{font-size:14px;font-weight:600}.matrix-title span{font-size:11px;color:var(--el-text-color-secondary)}.matrix-scroll{overflow:auto}.comparison-matrix{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;border:1px solid var(--el-border-color-lighter);border-radius:8px;overflow:hidden;font-size:12px}.comparison-matrix th{background:var(--el-fill-color-light);text-align:left;padding:12px;vertical-align:top;font-weight:500}.comparison-matrix th:first-child{width:120px}.comparison-matrix th small{display:block;font-weight:400;color:var(--el-text-color-secondary);margin-top:5px}.comparison-matrix td{padding:0;vertical-align:top;border-top:1px solid var(--el-border-color-lighter);border-left:1px solid var(--el-border-color-lighter)}.comparison-matrix td button{display:block;width:100%;padding:12px;text-align:left;min-height:70px;line-height:1.7;overflow-wrap:anywhere}.comparison-matrix td button:hover,.comparison-matrix td button.active{background:var(--el-color-primary-light-9)}.comparison-matrix td span{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.study-section.highlight{border-color:var(--el-color-primary-light-5);background:var(--el-color-primary-light-9)}.source-link{display:inline-block;font-size:13px;color:var(--el-color-primary);margin:6px 0 14px}button:focus-visible,select:focus-visible{outline:2px solid var(--el-color-primary);outline-offset:2px}@media(max-width:1150px){.workspace-columns{grid-template-columns:240px minmax(0,1fr)}.competitive .workspace-columns{grid-template-columns:minmax(0,1fr) 290px}.study-sections{grid-template-columns:1fr}}@media(max-width:800px){.workspace-columns,.competitive .workspace-columns{grid-template-columns:minmax(0,1fr)}.research-list{display:flex;min-height:0;max-height:none;overflow-x:auto}.research-card{flex:0 0 260px}.research-detail,.competitive .research-detail,.comparison-main{max-height:none;min-height:0}.comparison-header{align-items:flex-start;flex-direction:column}.comparison-matrix{min-width:480px}.research-facts{grid-template-columns:1fr}.matrix-title{align-items:flex-start;flex-direction:column}}
</style>
<style scoped>
.research-workspace:not(.competitive) .workspace-columns{grid-template-columns:260px minmax(0,1fr);gap:16px}
.research-workspace:not(.competitive) .research-list{align-content:start;min-height:360px;max-height:calc(100dvh - 310px)}
.research-workspace:not(.competitive) .research-card{padding:12px}.research-card h3{margin:8px 0}.research-card .card-footer{margin-top:8px}
.research-workspace:not(.competitive) .research-detail{padding:16px 20px;max-height:calc(100dvh - 310px)}
.research-workspace:not(.competitive) .detail-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:12px;margin-bottom:12px}
.research-workspace:not(.competitive) .detail-heading>div:first-child{flex:1;min-width:0}.research-workspace:not(.competitive) .detail-heading h2{font-size:16px;line-height:1.5;margin:0 0 6px}.detail-heading h2 :deep(.el-tag){vertical-align:middle;margin-left:6px}
.research-workspace:not(.competitive) .detail-actions{justify-content:flex-end;max-width:290px;margin:0;flex-shrink:0}
.research-audience{display:flex;align-items:baseline;gap:10px;font-size:12px;line-height:1.7;margin-bottom:16px;color:var(--el-text-color-regular)}.research-audience>span{white-space:nowrap;color:var(--el-text-color-secondary)}
.key-insights{display:grid;grid-template-columns:1fr;gap:14px}.insight{padding:0 0 0 12px;border-left:3px solid var(--el-color-primary-light-5)}.insight.recommendations{border-color:var(--el-color-success);background:var(--el-color-success-light-9);padding:12px;border-radius:0 7px 7px 0}.insight h3{font-size:14px;font-weight:600;margin:0 0 7px}.insight p{font-size:14px;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere}
.research-evidence{margin-top:16px;padding-top:12px;border-top:1px solid var(--el-border-color-lighter);display:grid;grid-template-columns:32px minmax(0,1fr);gap:12px}.research-evidence h3,.research-process h3{font-size:12px;font-weight:500;color:var(--el-text-color-secondary);line-height:1.7}.research-evidence p,.research-process p{font-size:12px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}.research-process{margin-top:14px}.research-process summary{cursor:pointer;font-size:12px;color:var(--el-color-primary)}.research-process h3{margin:12px 0 4px}
@media(max-width:1100px){.research-workspace:not(.competitive) .detail-heading{display:block}.research-workspace:not(.competitive) .detail-actions{margin-top:10px;max-width:none;justify-content:flex-start}}
@media(max-width:800px){.research-workspace:not(.competitive) .workspace-columns{grid-template-columns:minmax(0,1fr)}.research-workspace:not(.competitive) .research-list{min-height:0;max-height:none}.research-list-title{display:none}.research-workspace:not(.competitive) .research-detail{max-height:none}.research-card{flex:0 0 240px}.research-audience{display:block}}
</style>
