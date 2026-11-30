<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue';
import { ElAlert, ElButton, ElEmpty, ElPagination, ElTag } from 'element-plus';
import { createIconifyIcon } from '@vben/icons';
import { businessApi, type BusinessContext, type BusinessRow, type BusinessStep } from '#/api/business';
import { bt } from '#/locales/business';
import DocumentContent from './DocumentContent.vue';
import OfficeAttachments from './OfficeAttachments.vue';
import ProductHistory from './ProductHistory.vue';

const RelatedEditor=defineAsyncComponent(()=>import('./ResearchRecordDialog.vue'));
const relatedEditor=ref<{show:(key:string,id:string,intent:'edit')=>Promise<void>}>();
const props = defineProps<{ moduleKey: string; rows: BusinessRow[]; context?: BusinessContext; page: number; size: number; total: number; focusId?: string }>();
const emit = defineEmits<{ edit: [row: BusinessRow]; action: [row: BusinessRow, step: BusinessStep]; pageChange: [page: number]; sizeChange: [size: number] }>();
const ReviewIcon = createIconifyIcon('lucide:clipboard-check');
const FileIcon = createIconifyIcon('lucide:files');
const ArrowIcon = createIconifyIcon('lucide:arrow-right');
const EditIcon = createIconifyIcon('lucide:pencil');
const CheckIcon = createIconifyIcon('lucide:circle-check');
const isReview = computed(() => props.moduleKey === 'productreviews');
const selectedId = ref('');
const record = ref<BusinessRow>();
const busy = ref(false), error = ref(''), history = ref(false);
type Material = { key: string; module: string; label: string; id?: string; row?: BusinessRow; unavailable?: boolean };
const materials = ref<Material[]>([]), materialsBusy = ref(false);
let ticket = 0;
onBeforeUnmount(() => { ticket++; });
watch(() => props.rows.map(row => row.id).join(','), () => {
  if (!props.rows.some(row => row.id === selectedId.value)) selectedId.value = props.rows[0]?.id || '';
}, { immediate: true });
watch(() => props.focusId, id => { if (id && props.rows.some(row => row.id === id)) selectedId.value = id; });
const selected = computed(() => props.rows.find(row => row.id === selectedId.value));
const text = (row: BusinessRow, key: string) => row[key] === '***' ? bt('已脱敏') : String(row[key] ?? '').trim();
const present = (row: BusinessRow, key: string) => !!text(row, key) && row[key] !== '***';
const member = (row: BusinessRow, key: string) => row._memberNames?.[row[key]] || props.context?.members.find(item => item.id === row[key])?.name || '—';
const status = (row: BusinessRow) => props.context?.statuses[row.status || ''] || '—';
const tone = (row: BusinessRow) => ['approved', 'completed'].includes(row.status||'') ? 'success' : row.status === 'pending' ? 'warning' : row.status === 'active' ? 'primary' : 'info';
const requirement = computed(() => props.context?.relations.requirementId?.find(item => item.id === record.value?.requirementId)?.name || bt('需求信息不可见'));
const stages = computed(() => isReview.value ? ['准备材料', '开展评审', '确认结论', '评审通过'] : ['准备交接', '等待接收', '交接完成']);
const stageIndex = computed(() => isReview.value ? ({ draft: 0, active: 1, pending: 2, approved: 3 }[record.value?.status || 'draft'] ?? -1) : ({ draft: 0, pending: 1, completed: 2 }[record.value?.status || 'draft'] ?? -1));
const materialStatus = (row: BusinessRow) => ({ approved: '已通过', pending: '待评审', active: '进行中', draft: '草稿', cancelled: '已取消', completed: '已完成' }[row.status||''] || '状态未知');
const bodyFields = computed(() => isReview.value ? [
  { key: 'agenda', title: '评审关注点', hint: '尚未填写评审关注点' },
  { key: 'conclusion', title: '评审结论', hint: '尚未形成评审结论' },
  { key: 'actionItems', title: '遗留事项与处理意见', hint: '尚未记录处理意见；无遗留事项时请明确填写“无”' },
] : [
  { key: 'scope', title: '交付清单', hint: '尚未填写交付内容' },
  { key: 'criteria', title: '验收口径', hint: '尚未明确验收口径' },
  { key: 'risks', title: '依赖与风险', hint: '尚未说明依赖与风险' },
]);
function versionWarning(item: Material) {
  const review = isReview.value ? record.value : materials.value.find(entry => entry.key === 'reviewId')?.row;
  const expected = review?.[item.key === 'prdId' ? 'prdVersion' : item.key === 'prototypeId' ? 'prototypeVersion' : ''];
  return expected && item.row && expected !== item.row.version ? bt('材料已变更，需重新核对评审版本') : '';
}
async function load() {
  const current = ++ticket;
  record.value = undefined; materials.value = []; error.value = ''; history.value = false;
  busy.value = true; materialsBusy.value = false;
  try {
    if (!selected.value) return;
    const detail = await businessApi.detail(props.moduleKey, selected.value.id);
    if (current !== ticket) return;
    record.value = detail; materialsBusy.value = true;
    const fetchMaterial = async (key: string, module: string, label: string, id?: string): Promise<Material> => {
      const item: Material = { key, module, label, id };
      if (!id || id === '***') return item;
      try { item.row = await businessApi.detail(module, id); } catch { item.unavailable = true; }
      return item;
    };
    let result: Material[];
    if (isReview.value) result = await Promise.all([
      fetchMaterial('prdId', 'productdocs', '需求文档', detail.prdId),
      fetchMaterial('prototypeId', 'productprototypes', '原型与交互', detail.prototypeId),
    ]);
    else {
      const review = await fetchMaterial('reviewId', 'productreviews', '方案评审', detail.reviewId);
      result = [review];
      if (review.row) result.push(...await Promise.all([
        fetchMaterial('prdId', 'productdocs', '需求文档', review.row.prdId),
        fetchMaterial('prototypeId', 'productprototypes', '原型与交互', review.row.prototypeId),
      ]));
    }
    if (current === ticket) materials.value = result;
  } catch { if (current === ticket) error.value = '内容读取失败，请重试'; }
  finally { if (current === ticket) { busy.value = false; materialsBusy.value = false; } }
}
watch(() => [props.moduleKey, selected.value?.id, selected.value?.version], () => void load(), { immediate: true });
</script>

<template>
  <RelatedEditor ref="relatedEditor" @changed="load" />
  <section class="delivery-workspace" :aria-label="bt(isReview ? '方案评审工作区' : '研发交接工作区')">
    <ElEmpty v-if="!rows.length" :image-size="80" :description="bt(isReview ? '当前产品暂无方案评审' : '当前产品暂无研发交接')" />
    <div v-else class="delivery-layout">
      <aside class="delivery-queue" :aria-label="bt(isReview ? '评审事项' : '交接事项')">
        <div class="queue-label"><ReviewIcon /><strong>{{ bt(isReview ? '评审事项' : '交接事项') }}</strong><span>{{ total }}</span></div>
        <button v-for="(row,index) in rows" :key="row.id" type="button" :aria-pressed="row.id===selectedId" :class="{ selected: row.id===selectedId }" @click="selectedId=row.id">
          <div class="queue-meta"><span>{{ String((page-1)*size+index+1).padStart(2,'0') }}</span><ElTag size="small" :type="tone(row)">{{ status(row) }}</ElTag></div>
          <h3>{{ row.name }}</h3><p>{{ member(row,isReview?'reviewerId':'receiverId') }} <span>· {{ row.dueDate||'—' }}</span></p>
        </button>
      </aside>
      <div v-loading="busy" class="delivery-detail">
        <ElAlert v-if="error" :title="bt(error)" type="error" :closable="false"><ElButton link @click="load">{{ bt('重试') }}</ElButton></ElAlert>
        <template v-else-if="record">
          <header class="delivery-heading"><div><h2>{{ record.name }}</h2><p>{{ requirement }}</p></div><ElTag :type="tone(record)">{{ status(record) }}</ElTag></header>
          <div class="delivery-toolbar"><div class="record-actions"><ElButton v-if="record._access.writable.length" size="small" :icon="EditIcon" @click="emit('edit',record)">{{ bt('编辑资料') }}</ElButton><ElButton v-for="step in record._access.transitions" :key="step.key" size="small" :type="step.key==='cancel'?'danger':'primary'" plain @click="emit('action',record,step)">{{ bt(step.label) }}</ElButton></div><ElButton size="small" text @click="history=!history">{{ bt(history?'返回内容':'办理记录') }}</ElButton></div>
          <ProductHistory v-if="history" class="delivery-history" :record="record" />
          <div v-else class="delivery-content">
            <ol class="delivery-stages" aria-label="流程进度"><li v-for="(label,index) in stages" :key="label" :class="{current:index===stageIndex,done:index<stageIndex}"><span>{{ index<stageIndex?'✓':index+1 }}</span>{{ bt(label) }}</li></ol>
            <section class="delivery-people"><div><small>{{ bt(isReview?'提交负责人':'交接人') }}</small><strong>{{ member(record,'assigneeId') }}</strong></div><ArrowIcon /><div><small>{{ bt(isReview?'评审负责人':'研发接收人') }}</small><strong>{{ member(record,isReview?'reviewerId':'receiverId') }}</strong></div><div class="delivery-date"><small>{{ bt(isReview?'评审日期':'交接日期') }}</small><strong>{{ record.dueDate||'—' }}</strong></div></section>
            <section class="material-section"><h3><FileIcon />{{ bt(isReview?'评审材料':'关联交付材料') }}</h3><div v-loading="materialsBusy" class="delivery-materials"><div v-for="item in materials" :key="item.key" class="material-reference"><div><strong>{{ bt(item.label) }}</strong><ElTag v-if="item.row" size="small" :type="item.row.status==='approved'?'success':'info'">{{ bt(materialStatus(item.row)) }}</ElTag></div><p>{{ item.row?.name||bt(item.unavailable?'材料不可查看':'未关联或不可见') }}</p><ElButton v-if="item.row?._access.writable.length" link type="primary" size="small" @click="relatedEditor?.show(item.module,item.row!.id,'edit')">{{bt('编辑')}}</ElButton><small v-if="item.row">{{ item.row.revision }} <span>{{ versionWarning(item) }}</span></small></div></div><p v-if="materials.some(item=>item.row&&item.row.status!=='approved')" class="material-hint">{{ bt(isReview?'需求文档与原型方案通过评审后，才能开展方案评审。':'交接需关联已通过且材料版本一致的方案评审。') }}</p><p v-if="materials.some(item=>versionWarning(item))" class="material-hint">{{ bt('评审后的材料有更新，请重新评审后再交接。') }}</p></section>
            <section v-for="(field,index) in bodyFields" :key="field.key" class="delivery-section" :class="{conclusion:isReview&&field.key==='conclusion',risk:!isReview&&field.key==='risks'}"><header><h3><span>{{ String(index+1).padStart(2,'0') }}</span>{{ bt(field.title) }}</h3><span v-if="present(record,field.key)" class="field-present"><CheckIcon />{{ bt('已填写') }}</span><ElButton v-else-if="record._access.writable.includes(field.key)" link type="primary" @click="emit('edit',record)">{{ bt('填写') }}</ElButton></header><DocumentContent v-if="text(record,field.key)" :text="text(record,field.key)" :module-key="moduleKey" :record-id="record.id" :files="record.files||[]" /><p v-else class="field-empty">{{ bt(field.hint) }}</p></section>
            <section v-if="record.files?.length || record.notes" class="delivery-section"><h3>{{ bt(record.files?.length ? '附件与备注' : '备注') }}</h3><OfficeAttachments v-if="record.files?.length" :module-key="moduleKey" :record-id="record.id" :files="record.files||[]" /><p v-if="record.notes" class="delivery-notes">{{ text(record,'notes') }}</p></section>
          </div>
        </template>
      </div>
    </div>
    <div class="delivery-pagination"><ElPagination :current-page="page" :page-size="size" :total="total" :page-sizes="[20,50,100]" layout="total, sizes, prev, pager, next" @current-change="emit('pageChange',$event)" @size-change="emit('sizeChange',$event)" /></div>

  </section>
</template>

<style scoped>
.delivery-workspace{min-width:0}.delivery-layout{display:grid;grid-template-columns:260px minmax(0,1fr);gap:18px;align-items:start}.delivery-queue{max-height:calc(100dvh - 320px);min-height:330px;overflow:auto;padding-right:5px}.queue-label{display:flex;align-items:center;gap:8px;padding:8px 4px 14px;font-size:13px}.queue-label svg{color:var(--el-color-primary)}.queue-label span{margin-left:auto;color:var(--el-text-color-secondary)}.delivery-queue>button{display:block;text-align:left;border:1px solid var(--el-border-color-lighter);border-radius:10px;padding:14px;width:100%;margin-bottom:10px;background:var(--el-bg-color);cursor:pointer}.delivery-queue>button.selected{border-color:var(--el-color-primary);background:var(--el-color-primary-light-9)}.queue-meta{display:flex;justify-content:space-between;align-items:center;color:var(--el-text-color-secondary);font-size:11px}.delivery-queue h3{font-size:14px;line-height:1.65;font-weight:600;margin:10px 0}.delivery-queue p{font-size:12px;color:var(--el-text-color-secondary);margin:0}.delivery-detail{border:1px solid var(--el-border-color-lighter);border-radius:12px;overflow:hidden;min-width:0;min-height:380px}.delivery-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding:16px 20px 8px}.delivery-heading h2{font-size:17px;line-height:1.5;font-weight:600;margin:0}.delivery-heading p{font-size:12px;color:var(--el-text-color-secondary);margin:6px 0}.delivery-toolbar{display:flex;justify-content:space-between;gap:12px;padding:0 20px 12px;border-bottom:1px solid var(--el-border-color-lighter)}.record-actions{display:flex;flex-wrap:wrap;gap:7px}.record-actions :deep(.el-button){margin:0}.delivery-content,.delivery-history{padding:12px 20px;max-height:calc(100dvh - 430px);min-height:260px;overflow:auto}.delivery-stages{list-style:none;display:flex;gap:12px;margin:0 0 12px;padding:0}.delivery-stages li{display:flex;align-items:center;gap:6px;flex:1;font-size:12px;color:var(--el-text-color-secondary);white-space:nowrap}.delivery-stages li span{display:grid;place-items:center;border-radius:50%;background:var(--el-fill-color);width:22px;height:22px;font-size:11px}.delivery-stages .current{color:var(--el-color-primary);font-weight:600}.delivery-stages .current span{background:var(--el-color-primary);color:white}.delivery-stages .done{color:var(--el-color-success)}.delivery-people{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:10px 12px;background:var(--el-fill-color-lighter);border-radius:8px;margin-bottom:12px}.delivery-people small{display:block;color:var(--el-text-color-secondary);font-size:11px;margin-bottom:5px}.delivery-people strong{font-size:13px;font-weight:600}.delivery-people>svg{color:var(--el-text-color-placeholder)}.delivery-date{margin-left:auto}.delivery-people p{flex-basis:100%;margin:0;color:var(--el-text-color-secondary);font-size:11px}.material-section>h3,.delivery-section h3{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;margin:0 0 10px}.delivery-materials{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;min-height:70px}.delivery-materials .material-reference{padding:12px;border:1px solid var(--el-border-color-lighter);border-radius:8px;text-align:left;background:var(--el-bg-color);min-width:0}.delivery-materials .material-reference>div{display:flex;justify-content:space-between;gap:8px}.delivery-materials strong{font-size:12px}.delivery-materials p{font-size:12px;line-height:1.5;margin:8px 0;overflow-wrap:anywhere;color:var(--el-text-color-regular)}.delivery-materials small{display:flex;justify-content:space-between;gap:8px;color:var(--el-text-color-secondary);font-size:11px}.material-hint{font-size:12px;color:var(--el-color-warning);margin:10px 0 0}.delivery-section{padding:16px 0;border-top:1px solid var(--el-border-color-lighter);margin-top:16px}.delivery-section header{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}.delivery-section header h3{margin:0}.delivery-section h3>span{font-size:11px;color:var(--el-text-color-placeholder);font-weight:400}.delivery-section.conclusion{padding:14px;background:var(--el-color-primary-light-9);border:0;border-radius:8px}.delivery-section.risk{border-left:3px solid var(--el-color-warning-light-5);padding-left:14px}.field-present{display:flex;align-items:center;gap:4px;font-size:11px;color:var(--el-text-color-secondary)}.field-present svg{width:12px}.field-empty,.delivery-notes{font-size:12px;color:var(--el-text-color-secondary);line-height:1.7;margin:0}.delivery-notes{margin-top:12px;white-space:pre-wrap}.delivery-pagination{display:flex;justify-content:flex-end;margin-top:14px;overflow:auto}.material-preview-head{display:flex;align-items:center;gap:12px;margin-bottom:16px}.linked-field{border-top:1px solid var(--el-border-color-lighter);padding:15px 0}.linked-field h3{font-size:14px;font-weight:600;margin-bottom:8px}.linked-prototype{width:100%;height:50vh;border:1px solid var(--el-border-color-lighter);border-radius:8px}button:focus-visible{outline:2px solid var(--el-color-primary);outline-offset:2px}@media(max-width:1050px){.delivery-layout{grid-template-columns:210px minmax(0,1fr)}.delivery-toolbar{flex-wrap:wrap}.delivery-stages{overflow:auto}.delivery-stages li{flex:0 0 auto}}@media(max-width:760px){.delivery-layout{grid-template-columns:1fr}.delivery-queue{display:flex;max-height:none;min-height:0;overflow:auto;gap:10px}.queue-label{display:none}.delivery-queue>button{flex:0 0 220px}.delivery-content{max-height:60vh}.delivery-people{gap:12px}}
</style>
