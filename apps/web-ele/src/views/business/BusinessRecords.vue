<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { bt, businessLocale } from '#/locales/business';
import { preferences } from '@vben/preferences';
import ElDrawer from '#/components/people-office/PeopleOfficeDrawer';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import QueryActions from '#/components/people-office/QueryActions.vue';
import CrmLeadActions from './CrmLeadActions.vue';
import CommercialActions from './CommercialActions.vue';
import LegalReview from './LegalReview.vue';
import BusinessHub from './BusinessHub.vue';
import ProductHistory from './ProductHistory.vue';
import InlineRecordPanel, { DialogsOnly } from './InlineRecordPanel';
import {selectedResearchProduct} from './research-product-selection';
import { confirmDiscard } from './confirm-discard';
import CustomerReturnLink from './CustomerReturnLink.vue';
import { consumeCustomerReturn, customerListMemory } from './customer-navigation';
import AcceptanceItems from './AcceptanceItems.vue';
import ContractPayments from './ContractPayments.vue';
import CollectionActions from './CollectionActions.vue';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { fileBlob } from '#/components/file-preview/open';

import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import type { ColumnSort } from '#/components/dense-table/context';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, defineAsyncComponent, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { useMediaQuery } from '@vueuse/core';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDropdown,
  ElDropdownItem,
  ElDropdownMenu,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTag,
  ElTimeline,
  ElTimelineItem,
  ElTimePicker,
  ElTabs,
  ElTabPane,
} from 'element-plus';
import type {
  BusinessContext,
  BusinessField,
  BusinessFile,
  BusinessRow,
  BusinessStep,
} from '#/api/business';
import { businessApi, businessModules } from '#/api/business';
import { requestClient } from '#/api/request';
import RbacPage from '../rbac/RbacPage.vue';
import { downloadXlsx } from '../oa/xlsx';
import DepartmentSelect from './DepartmentSelect.vue';
import MemberExchange from './MemberExchange.vue';
import OfficeOperations from './OfficeOperations.vue';
import OfficeMemberSelect from './OfficeMemberSelect.vue';
import OfficeAttachments from './OfficeAttachments.vue';
import OfficeDetail from './OfficeDetail.vue';
import OfficeMeetingCalendar from './OfficeMeetingCalendar.vue';
import { officePresentation, officeFieldLabel, officeStatusType } from './office-presentation';
import './office-ui.css';
import { salesViews, salesColumns, salesNouns } from './sales-presentation';
import { printQuote } from './quote-print';
import SalesPricePicker from './SalesPricePicker.vue';
import ProductPortfolioCards from './ProductPortfolioCards.vue';
import ProductRoadmapMap from './ProductRoadmapMap.vue';
import ProductResearchWorkspace from './ProductResearchWorkspace.vue';
import ProductDemandWorkspace from './ProductDemandWorkspace.vue';
import ProductDesignWorkspace from './ProductDesignWorkspace.vue';
import ProductDeliveryWorkspace from './ProductDeliveryWorkspace.vue';
import ProductLearningWorkspace from './ProductLearningWorkspace.vue';
import IterationPlanCalendar from './IterationPlanCalendar.vue';
import DocumentChapterEditor from './DocumentChapterEditor.vue';
import CompetitorComparisonWorkspace from './CompetitorComparisonWorkspace.vue';
import ComparisonRowsEditor from './ComparisonRowsEditor.vue';
import { productPortfolioStatusType } from './product-status';
import { customerService } from './customer-service';
import officeStatuses from './office-statuses.json';
const columnFilters = ref<ColumnFilter[]>([]);

interface EmbeddedIntent { intent?:'edit'|'action'; action?:string; actionLabel?:string }
const props = defineProps<{ moduleKey: string; researchDialog?: boolean; salesView?: string; serviceCategory?: '业务咨询' | '客户投诉' | '满意度回访' | '续约维护'; embedded?: EmbeddedIntent & { recordId?: string; customerId: string; create?: boolean; readOnly?: boolean; defaults?: Record<string,string> } }>();
const emit = defineEmits<{ changed: []; done: [] }>();
const CustomerPanel = defineAsyncComponent(() => import('./CustomerDetailDrawer.vue'));
const RelatedEditor = defineAsyncComponent(() => import('./ResearchRecordDialog.vue'));
const relatedEditor = ref<{show:(key:string,id:string,intent?:'edit')=>Promise<void>}>();
function canEditRelated(field:BusinessField,id:unknown) {
  return isResearch && ['relation','relations'].includes(field.kind) && typeof id==='string' && !!context.value?.relations[field.key]?.find(option=>option.id===id)?.editable;
}
function editableRelations(field:BusinessField,value:unknown) {
 const ids=Array.isArray(value)?value:[];return (context.value?.relations[field.key]||[]).filter(option=>ids.includes(option.id)&&canEditRelated(field,option.id));
}
async function editRelated(field:BusinessField,id:string) {
  if(field.target)await relatedEditor.value?.show(field.target,id,'edit');
}
async function relatedSaved() {
  context.value=await businessApi.context(module.key);
  if(detail.value)detail.value=viewRow(await businessApi.detail(module.key,detail.value.id));
  if(!props.embedded)await load();
  emit('changed');
}
async function removeRecord(row:BusinessRow) {
  try {
    await ElMessageBox.confirm(bt('确认删除“{name}”？',{name:row.name||''}),bt('删除确认'),{type:'warning',confirmButtonText:bt('删除'),cancelButtonText:bt('取消')});
    await businessApi.remove(module.key,row.id,row.version);
    ElMessage.success(bt('已删除'));detailOpen.value=false;
    if(props.embedded){emit('changed');emit('done');}else await load();
  } catch { /* cancellation or request error already displayed */ }
}
const customerPanel = ref<{show: (id: string, tab?: string) => Promise<void>}>();
async function openCustomer(link: {path: string}) {
  const id = new URL(link.path, 'http://local').searchParams.get('recordId');
  if (!id || !customerPanel.value) return;
  detailOpen.value = false;
  await customerPanel.value.show(id);
}
const editorSnapshot = ref('');
async function canLeave() {
  if(designRef.value && !(await designRef.value.canLeave()))return false;
  return confirmDiscard(editorOpen.value && JSON.stringify(values.value) !== editorSnapshot.value || actionOpen.value, saving.value);
}
async function cancelEdit() {
  if (!(await canLeave())) return;
  editorOpen.value = false;
  if (props.embedded) { if (detail.value && !props.embedded.intent) detailOpen.value = true; else emit('done'); }
}
defineExpose({ canLeave });
onBeforeRouteLeave(async () => props.embedded ? true : await canLeave());
async function closeAction(done?: () => void) {
  if (!(await confirmDiscard(!!actionNote.value || !!actionReference.value || JSON.stringify(researchConclusion.value) !== conclusionSnapshot.value, saving.value))) return;
  if (done) done(); else actionOpen.value = false;
  if(props.embedded?.intent==='action')emit('done');
}
const currentRoute = useRoute();
const ownPath = currentRoute.path;
const router = useRouter();
const module = businessModules.find((item) => item.key === props.moduleKey)!;
const isProduct = module.area==='product' || module.key==='requirements';
const isResearch = module.area==='research' || !!props.researchDialog || ownPath==='/business/research/research-intake';
const productSections = module.area==='product' ? [
  {title:'基本信息',fields:module.fields.filter(f=>!['textarea','members','files','assignments','comparisonRows'].includes(f.kind)&&!['assigneeId','createdBy'].includes(f.key)).map(f=>f.key)},
  {title:'业务内容',fields:module.fields.filter(f=>['textarea','comparisonRows'].includes(f.kind)&&f.key!=='notes').map(f=>f.key)},
  {title:'协作与附件',fields:['assigneeId','memberIds','notes','files']},
] : [];
const productOrder=productSections.flatMap(s=>s.fields);
const serviceCategory = module.key === 'customercare' ? props.serviceCategory : undefined;
const sales = props.salesView ? salesViews[props.salesView] : undefined;
const businessTabs = (['sales','product','research'].includes(module.area) && module.key !== 'iterations') || module.key==='requirements' || !!sales;
const pageTitle = sales?.title || serviceCategory || module.title;
const productCards = module.key === 'productportfolio';
const compactProductDetail = useMediaQuery('(max-width: 760px)');
const productMap = module.key === 'productroadmaps';
const researchWorkspace = ['userresearch','competitoranalyses'].includes(module.key);
const demandWorkspace = ['productfeedback','requirements'].includes(module.key) && !props.embedded;
const designWorkspace=['productdocs','productprototypes'].includes(module.key)&&!props.embedded;
const deliveryWorkspace=['productreviews','producthandoffs'].includes(module.key)&&!props.embedded;
const learningWorkspace=['productexperiments','productretrospectives'].includes(module.key)&&!props.embedded;
const designEditor=designWorkspace||deliveryWorkspace||learningWorkspace;
const designRef=ref<{canLeave:()=>Promise<boolean>}>();
const designFocusId=ref('');
const designFormSection=ref('basics');
const designFormTabs=computed(()=>[{key:'basics',label:'基本资料'},...fields.value.filter(field=>field.kind==='textarea').map(field=>({key:field.key,label:field.label})),...(fields.value.some(field=>field.kind==='files')?[{key:'files',label:'附件材料'}]:[])]);
function designFieldVisible(field:BusinessField){return designFormSection.value==='basics'?!['textarea','files'].includes(field.kind):field.key===designFormSection.value;}
const iterationWorkspace = module.key === 'iterations' && !props.embedded && !props.researchDialog;
const researchList = module.area==='research' && !props.embedded;
const productScopedWorkspace = researchList || iterationWorkspace || researchWorkspace || demandWorkspace || designWorkspace || deliveryWorkspace || learningWorkspace;
const researchProductId=ref(isResearch ? selectedResearchProduct.value : productScopedWorkspace && typeof currentRoute.query.productId === 'string' ? currentRoute.query.productId : '');
watch(researchProductId,id=>{if(isResearch&&!props.embedded)selectedResearchProduct.value=id;});
onActivated(()=>{if(isResearch&&!props.embedded&&context.value&&selectedResearchProduct.value!==researchProductId.value){researchProductId.value=selectedResearchProduct.value;changeScopedProduct();}});
const iterationProducts = computed(() => (context.value?.relations.productId || []).map(product => ({...product, count: (context.value?.productCounts||context.value?.iterationProductCounts)?.[product.id] || 0})));
const selectedIterationProduct = computed(() => iterationProducts.value.find(product => product.id === researchProductId.value));
const productGroups = ref<{id:string;count:number}[]>([]);
async function createProductStage(productId:string) {
  await edit();
  if (editorOpen.value && permitted.value.includes('productId')) {
    values.value.productId = productId;
    relationChanged('productId');
    editorSnapshot.value = JSON.stringify(values.value);
  }
}
function viewRow(row: BusinessRow): BusinessRow {
  if (!sales) return row;
  return {...row, _access: {...row._access, writable: sales.edit ? row._access.writable : [], transitions: row._access.transitions.filter(step => sales.steps?.includes(step.key))}};
}
const service = serviceCategory ? customerService[serviceCategory] : undefined;
const serviceOrder = service?.sections.flatMap(section => section.fields);
const rowService = (row?: BusinessRow) => module.key === 'customercare' ? customerService[row?.category || serviceCategory || ''] : undefined;
const statusLabel = (key: string, row?: BusinessRow) => bt(rowService(row)?.statuses[key] || context.value?.statuses[key] || '—');
const actionLabel = (step?: BusinessStep, row?: BusinessRow) => step ? bt((props.embedded?.action===step.key && props.embedded.actionLabel) || rowService(row)?.actions[step.key] || step.label) : '';
const isOffice = module.area === 'office';
const hasHub = ['customer','sales','product','research','delivery'].includes(module.area);
function rememberServiceOrigin() {
  customerListMemory.set(ownPath, JSON.parse(JSON.stringify({ query: query.value, status: status.value, businessFilters: businessFilters.value, page: page.value, department: department.value, includeChildren: includeChildren.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value, draft: filterDraft, detailId: detail.value?.id })));
}
function restoreServiceOrigin() {
  if (module.key !== 'customercare' || props.embedded) return;
  const saved = customerListMemory.get(ownPath);
  if (!saved) return;
  query.value=saved.query;status.value=saved.status;businessFilters.value=saved.businessFilters;page.value=saved.page;department.value=saved.department;includeChildren.value=saved.includeChildren;columnSort.value=saved.columnSort;Object.assign(filterDraft,saved.draft);
}
async function openReturnedCustomer() {
  if (module.key !== 'customercare' || props.embedded || currentRoute.path !== ownPath || !customerPanel.value) return;
  const returned = consumeCustomerReturn(ownPath);
  if (!returned) return;
  restoreServiceOrigin();
  const saved = customerListMemory.get(ownPath);
  if (saved?.detailId) { try { detail.value=await businessApi.detail(module.key,saved.detailId); } catch {detail.value=undefined;} }
  detailOpen.value=false;
  await customerPanel.value.show(returned.id,returned.tab);
}
watch(customerPanel, () => { void openReturnedCustomer(); });
onActivated(openReturnedCustomer);
const businessFilters = ref<Record<string,string>>({});
const searchRelatedContent = ['product', 'research'].includes(module.area);
const businessFilterFields = computed(() => hasHub ? module.fields.filter(f => !(searchRelatedContent && ['relation','relations'].includes(f.kind) && f.key !== 'productId') && !(productScopedWorkspace&&f.key==='productId') && (!serviceOrder || serviceOrder.includes(f.key)) && !(serviceCategory && f.key === 'category') && ['iterationId','designId','environmentId','buildId','taskId','productId','customerId','projectId','contractId','assigneeId','releaseId','requirementId','requirementType','stage','severity','leadId','activityType','category'].includes(f.key)) : []);
function businessFilterOptions(field: BusinessField) {
  if (iterationWorkspace && field.key === 'releaseId') return (context.value?.relations.releaseId || []).filter(option => option.productIds?.includes(researchProductId.value));
  if (field.kind === 'relation') return (context.value?.relations[field.key] || []).filter(option=> researchList ? !option.productIds?.length || option.productIds.includes(researchProductId.value) : !(demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace)||!researchProductId.value||!option.defaults?.productId||option.defaults.productId===researchProductId.value);
  if (field.kind === 'member') return context.value?.members || [];
  return (field.options || []).map(name => ({id:name,name}));
}
const calendarView=ref(module.key==='meetings'), calendarRevision=ref(0);
async function calendarReserve(roomId:string,date:string) { await edit(); if(editorOpen.value){values.value.roomId=roomId;values.value.startAt=`${date}T09:00:00+08:00`;values.value.endAt=`${date}T10:00:00+08:00`;} }
async function calendarOpen(id:string) {await showDetail({id} as BusinessRow);}
const officeMaster = ['suppliers','supplies','rooms','sealregister'].includes(module.key);
const pendingLabel = ['leads','salesactivities'].includes(module.key) ? '待跟进 / 执行' : module.key==='salestargets' ? '待审批' : module.key==='customercare' ? '待确认处理结果' : officeMaster ? '待启用' : module.key==='officedocuments' ? '待发布' : module.key==='assets' ? '待入账' : module.key === 'services' ? '待申请人确认' : ['meetings', 'handovers'].includes(module.key) ? '' : isOffice ? '待审批' : '待审批 / 验收';
const completedLabel = module.key==='leads' ? '已转商机' : module.key==='salestargets' ? '已批准' : officeMaster ? '已停用' : module.key==='officedocuments' ? '已发布' : module.key==='assets' ? '已报废' : '已完成';
const context = ref<BusinessContext>();
const rows = ref<BusinessRow[]>([]);
const total = ref(0);
const page = ref(1);
const size = useListPageSize();
const initialQuery = useRoute().query.q;
const query = ref(typeof initialQuery === 'string' ? initialQuery : '');
const status = ref('');
const statusCounts = ref<Record<string, number>>({});
const statusTabs = computed(() => [
  { key: '', label: '全部' },
  ...Object.entries(context.value?.statuses || {})
    .filter(([key]) => (!sales?.statuses || sales.statuses.includes(key)) && (module.key !== 'officedocuments' || ['draft', 'published'].includes(key)))
    .map(([key, label]) => ({ key, label: service?.statuses[key] || label })),
]);
function selectStatus(key: string) {
  status.value = key;
  filterDraft.status = key;
  search();
}
function navigateStatus(event: KeyboardEvent, index: number) {
  if ((!service && !businessTabs) || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const tabs = statusTabs.value;
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  selectStatus(tabs[next]!.key);
  const buttons = (event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  buttons?.[next]?.focus();
}
const department = ref('');
const includeChildren = ref(true);
const loading = ref(false);
const roadmapDirty = ref(false);
const roadmapRef = ref<InstanceType<typeof ProductRoadmapMap>>();
const roadmapFiltersOpen = ref(false);
const saving = ref(false);
const failure = ref('');
const summary = ref({ total: 0, pending: 0, completed: 0, amount: 0 });
const createRequestId = ref('');
const actionMembers = ref<string[]>([]);
const editorOpen = ref(false);
const editorTab = ref('main');
const editing = ref<BusinessRow>();
const values = ref<Record<string, any>>({});
const detail = ref<BusinessRow>();
const detailFields = computed(() => {
  const visible = module.fields.filter(field => field.kind !== 'files' && !['paymentSummary','seriesId'].includes(field.key) && detail.value && Object.hasOwn(detail.value,field.key));
  if (!productCards) return visible;
  const order = ['code','category','deptId','assigneeId','createdBy','positioning','targetUsers','problem','value','metrics','memberIds','notes','assignmentHistory'];
  return visible.filter(field=>!['name','assignmentHistory'].includes(field.key)).sort((a,b)=>order.indexOf(a.key)-order.indexOf(b.key));
});
const detailOpen = ref(false);
const actionOpen = ref(false);
const actionRow = ref<BusinessRow>();
const actionStep = ref<BusinessStep>();
const actionNote = ref('');
const researchSubmission = computed(() => (researchWorkspace || ['productreviews','productexperiments'].includes(module.key)) && actionStep.value?.key === 'submit');
const researchConclusion = ref<Record<string, any>>({});
const conclusionSnapshot = ref('{}');
const conclusionErrors = ref<Record<string, string>>({});
const conclusionFields = computed(() => module.fields.filter(field => (module.key==='productexperiments'?['actualValue','sampleSize','result','findings']:module.key==='productreviews'?['conclusion','actionItems']:['findings', 'evidence', 'recommendations', ...(module.key === 'userresearch' ? ['sampleSize'] : ['ourVersion','competitorVersion','comparisonRows'])]).includes(field.key)));
const deliveryConfirmed = ref(false);
const productArchive = computed(()=>productCards && actionStep.value?.key==='archive');
const actionNoteLabel = computed(()=>productArchive.value ? '验收及客户交付说明' : productCards && actionStep.value?.key==='rework' ? '返工原因' : productCards && actionStep.value?.key==='cancel' ? '作废原因' : productCards && actionStep.value?.key.startsWith('pause_') ? '暂停原因' : '办理说明');
const actionReference = ref('');
const formRef = ref<InstanceType<typeof ElForm>>();
const comparisonEditorError=ref('');
const uploadInput = ref<HTMLInputElement>();
const permitted = computed(
  () => editing.value?._access.writable || context.value?.create.writable || [],
);
const fields = computed(() =>
  module.fields.filter((field) => !(props.salesView==='invoice-requests' && field.key==='reference') && !field.readonly && permitted.value.includes(field.key) && (!serviceOrder || serviceOrder.includes(field.key)) && !(module.key==='requisitions' && field.key==='stockId' && values.value.category!=='办公用品')).sort((a, b) => {
    if(productOrder.length)return productOrder.indexOf(a.key)-productOrder.indexOf(b.key);
    if (serviceOrder) return serviceOrder.indexOf(a.key) - serviceOrder.indexOf(b.key);
    if (!isOffice) return 0;
    const order = officePresentation[module.key]?.order || [];
    const section = (f: BusinessField) => ['files','notes','reference'].includes(f.key) ? 2 : ['items','memberIds','checklist','purpose','comparison'].includes(f.key) ? 1 : 0;
    if (section(a) !== section(b)) return section(a) - section(b);
    return order.indexOf(a.key) - order.indexOf(b.key);
  }),
);
const office = officePresentation[module.key];
const fieldLabel = (field: BusinessField) => bt(service?.labels[field.key] || (isOffice ? officeFieldLabel(module.key, field) : field.label));
function serviceSection(key:string) { return (service?.sections || productSections).find(section => section.fields.find(field => fields.value.some(item => item.key===field))===key)?.title; }
const editorTitle = computed(() => bt(editing.value ? '编辑 {name}' : '新增 {name}', {name: bt(isOffice ? office?.noun : module.noun || salesNouns[module.key] || pageTitle)}));
const supplemental = (field: BusinessField) => ['files', 'notes', 'reference', 'comparison'].includes(field.key);
const visibleColumns = computed(() =>
  module.fields
    .filter(
      (field) =>
        !(iterationWorkspace && field.key === 'productId') && !['name', 'notes', 'files', 'deptId', 'memberIds'].includes(
          field.key,
        ) &&
        !['textarea', 'items', 'followups', 'assignments','snapshot','snapshots','acceptanceItems','comparisonRows','relations','reminders'].includes(field.kind) &&
        (!module.listColumns || module.listColumns.includes(field.key)) && (!isOffice || office?.columns.includes(field.key)) && (!service || service.columns.includes(field.key)) && (!salesColumns[module.key] || salesColumns[module.key]?.includes(field.key) || props.salesView==='quote-versions' && field.key==='previousQuoteId'),
    )
    .sort((a,b) => service ? service.columns.indexOf(a.key)-service.columns.indexOf(b.key) : isOffice ? (office?.columns.indexOf(a.key) ?? 0) - (office?.columns.indexOf(b.key) ?? 0) : 0)
    ,
);
const hasAmount = computed(() =>
  module.fields.some((field) => ['money', 'signedmoney', 'items'].includes(field.kind)),
);
const amountTotalLabel = computed(() => {
  if (module.key === 'salestargets') return '签约目标合计';
  if (!isOffice) return '可见金额合计';
  const label = module.fields.find((field) => field.key === 'amount')?.label;
  return `${label || (module.key === 'purchases' ? '采购金额' : '金额')}合计`;
});
const tableAmountTotal = computed(() => isOffice
  ? rows.value.reduce((sum, row) => sum + (
    typeof row.amount === 'number' && Number.isFinite(row.amount)
      ? Math.round(row.amount * 100) : 0
  ), 0) / 100
  : summary.value.amount);
const lineTotal = computed(
  () =>
    (values.value.items || []).reduce(
      (sum: number, item: any) =>
        sum +
        Math.round((Number(item.price) || 0) * 100) *
          (Number(item.quantity) || 0),
      0,
    ) / 100,
);
const needsReference = computed(() =>
  ['settle', 'issue', 'stamp', 'receive'].includes(actionStep.value?.key || ''),
);
const rules = computed(() =>
  Object.fromEntries(
    fields.value
      .filter((field) => field.required || service?.required?.includes(field.key) || ((demandWorkspace || isResearch && (!editing.value || !!editing.value.productId)) && field.key==='productId'))
      .map((field) => [
        field.key,
        [
          {
            required: true,
            message: bt('请填写{field}', {field: fieldLabel(field)}),
            trigger: ['blur', 'change'],
          },
        ],
      ]),
  ),
);
const filterParams = () => ({
  ...(sales?.query ? {salesView:sales.query} : {}),
  ...(hasHub ? {businessFilters:JSON.stringify({...businessFilters.value,...(serviceCategory ? {category:serviceCategory} : {}),...(productScopedWorkspace&&researchProductId.value?{productId:researchProductId.value}:{})})} : {}),
  columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
  q: query.value,
  status: status.value,
  deptId: department.value,
  includeChildren: includeChildren.value,
});
let requestId = 0;
async function load() {
  if (roadmapDirty.value && !(await roadmapRef.value?.canLeave())) return;
  if (props.embedded) return;
  const current = ++requestId;
  loading.value = true;
  failure.value = '';
  try {
    if ((iterationWorkspace || researchList) && !researchProductId.value) {
      rows.value = []; total.value = 0; summary.value = {total: 0, pending: 0, completed: 0, amount: 0};
      return;
    }
    const params = filterParams();
    if (iterationWorkspace) {
      const ordered = {...params, columnFilters: JSON.stringify(columnFilters.value), columnSort: JSON.stringify({keys:['startDate','dueDate','id'],order:'asc'}), size:100};
      const first = await businessApi.list(module.key, {...ordered, page:1});
      if (current !== requestId) return;
      const items = [...first.items];
      const pages = Math.ceil(first.total / 100);
      // Read every authorized page so long-running iterations never disappear at a page boundary.
      for (let next = 2; next <= pages; next += 4) {
        const batch = await Promise.all(Array.from({length:Math.min(4,pages-next+1)},(_,offset)=>businessApi.list(module.key,{...ordered,page:next+offset})));
        if (current !== requestId) return;
        items.push(...batch.flatMap(result=>result.items));
      }
      rows.value = [...new Map(items.map(row=>[row.id,viewRow(row)])).values()];
      total.value = rows.value.length;
      return;
    }
    const result = await businessApi.list(module.key, {
      ...params,
      page: page.value,
      size: size.value,
      ...(productMap ? {groupBy:'product'} : {}),
    });
    if (productMap && !result.productGroups) throw new Error('产品设计图分组不可用');
    if(current!==requestId)return;
    if(productScopedWorkspace&&!researchProductId.value){
      const options=context.value?.relations.productId||[];
      const initial=result.items.find(row=>options.some(option=>option.id===row.productId))?.productId || options[0]?.id;
      if(initial){researchProductId.value=initial;await load();return;}
    }
    if (sales?.query && result.salesView !== sales.query) {
      if(current===requestId){rows.value=[];total.value=0;statusCounts.value={};failure.value='此业务入口需要更新后台服务后使用。';}
      return;
    }
    // Older running servers do not return grouped counts yet. Their paginated
    // totals provide the same authorized counts without downloading all rows.
    let counts = result.statusCounts;
    if ((isOffice || service || businessTabs) && !counts) {
      const entries = await Promise.all(statusTabs.value.map(async (tab) => {
        const count = tab.key === params.status ? result : await businessApi.list(module.key, {
          ...params, status: tab.key, page: 1, size: 1,
        });
        return [tab.key || 'all', count.total] as const;
      }));
      counts = Object.fromEntries(entries);
    }
    if (current !== requestId) return;
    rows.value = result.items.map(viewRow);
    if(module.key==='competitoranalyses'&&context.value){
      const versions=[...(context.value.comparisonVersions||[]),...rows.value.filter(row=>row.productId&&row.ourVersion&&row.ourVersion!=='***').map(row=>({productId:row.productId,version:row.ourVersion}))];
      context.value.comparisonVersions=[...new Map(versions.map(item=>[`${item.productId}:${item.version}`,item])).values()];
    }
    productGroups.value = result.productGroups || [];
    if (productMap) page.value = Math.max(1,Math.min(page.value,productGroups.value.length));
    total.value = result.total;
    summary.value = result.summary;
    statusCounts.value = counts || {};
  } catch {
    if (current === requestId) {
      rows.value = [];
      productGroups.value = [];
      total.value = 0;
      statusCounts.value = {};
      failure.value = '加载失败，请刷新重试。';
    }
  } finally {
    if (current === requestId) loading.value = false;
  }
}
async function refresh() {
  if (module.key === 'meetings') calendarRevision.value++;
  failure.value = '';
  loading.value = true;
  try {
    const nextContext = await businessApi.context(module.key);
    const labels = (officeStatuses as Record<string, Record<string, string>>)[module.key];
    context.value = labels ? { ...nextContext, statuses: labels } : nextContext;
    if (productScopedWorkspace && !props.embedded && researchProductId.value!=='__unassigned__' && !iterationProducts.value.some(product => product.id === researchProductId.value)) {
      researchProductId.value = iterationProducts.value.find(product => product.count > 0)?.id || iterationProducts.value[0]?.id || '';
    }
    await load();
  } catch {
    failure.value = '业务信息加载失败，请检查连接后重试。';
  } finally {
    loading.value = false;
  }
}
let searchTimer: ReturnType<typeof setTimeout> | undefined;

onBeforeUnmount(() => clearTimeout(searchTimer));
function changeScopedProduct() {
  if (iterationWorkspace) { rows.value = []; detailOpen.value = false; }
  for(const key of ['ourVersion',...module.fields.filter(field=>['relation','relations'].includes(field.kind)).map(field=>field.key)]){delete businessFilters.value[key];delete filterDraft.businessFilters[key];}
  search();
}
function search() {
  clearTimeout(searchTimer);
  page.value = 1;
  void load();
}
function display(field: BusinessField, value: any, row?: BusinessRow): string {
  if (value === undefined || value === null || value === '') return '—';
  if (value === '***') return bt('已脱敏');
  if (field.kind === 'member') return row?._memberNames?.[value] || context.value?.members.find(u => u.id === value)?.name || bt('关联人员');
  if (field.kind === 'reminders') return Array.isArray(value)?value.map(r=>`${r.at} · ${r.actor} · ${r.contact}\n${r.note}`).join('\n\n') || '暂无催收记录':'—';
  if (field.kind === 'relations') return Array.isArray(value) ? value.map(id => context.value?.relations[field.key]?.find(r=>r.id===id)?.name || bt('关联记录不可见')).join('、') || '—' : '—';
  if (field.kind === 'comparisonRows') return Array.isArray(value) ? value.map(i=>`${i.dimension}：我们的产品 ${i.ours||'待补充'}；竞品 ${i.theirs||'待补充'}；依据 ${i.ourEvidence||''} ${i.theirEvidence||''}`).join('\n') : '待补充';
  if (field.kind === 'acceptanceItems') return Array.isArray(value) ? value.map(i=>`${i.name}：${i.result}\n标准：${i.criteria}${i.rectification ? `\n整改：${i.rectification}` : ''}`).join('\n\n') : '—';
  if (field.kind === 'snapshot') {
    const labels: Record<string,string> = {scope:'交付范围',startDate:'开始日期',endDate:'结束日期',budget:'预算',name:'用例名称',steps:'测试步骤',expected:'预期结果',version:'版本',requirementId:'需求编号',id:'用例编号',ready:'条件已满足',reason:'付款条件',receivable:'已记账应收',paid:'实收净额',remaining:'未收金额',generated:'已生成应收',at:'确认时间',actor:'确认人',note:'确认依据',amount:'金额',status:'原状态'};
    return Object.entries(value || {}).map(([key,item])=>`${bt(labels[key] || key)}: ${item}`).join('\n');
  }
  if (field.kind === 'snapshots') return Array.isArray(value) ? value.map(r=>`${r.at} · ${r.actor} · ${r.result}\n${(r.items || []).map((i:any)=>`${i.name}：${i.result}${i.rectification ? '，整改：'+i.rectification : ''}`).join('\n')}\n${r.customerContact || ''} ${r.confirmedDate || ''}`).join('\n\n') : '—';
  if (field.kind === 'assignments') return Array.isArray(value) ? value.map(entry => `${entry.at} · ${entry.actor}：${entry.fromName} → ${entry.toName}`).join('\n') || bt('暂无转交记录') : '—';
  if (field.kind === 'department')
    return (
      context.value?.departments.find((item) => item.id === value)?.name ||
      bt('已停用部门')
    );
  if (field.kind === 'followups') return Array.isArray(value) ? value.map(entry => `${entry.at} · ${entry.actor} · ${entry.contact}\n${entry.content}\n下次跟进：${entry.nextFollowUpDate}`).join('\n\n') || '暂无跟进' : '—';
  if (field.kind === 'relation')
    return (
      context.value?.relations[field.key]?.find((item) => item.id === value)
        ?.name || bt('关联记录不可见')
    );
  if (field.kind === 'members')
    return Array.isArray(value)
      ? value
          .map(
            (id) =>
              row?._memberNames?.[id] ||
              context.value?.members.find((item) => item.id === id)?.name ||
              bt('不可见成员'),
          )
          .join('、') || '—'
      : '—';
  if (field.kind === 'money')
    return Number(value).toLocaleString(businessLocale.value, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  if (field.kind === 'datetime')
    return new Date(value).toLocaleString(businessLocale.value, {
      timeZone: 'Asia/Shanghai',
      hour12: false,
    });
  if (field.kind === 'items')
    return Array.isArray(value)
      ? value
          .map((item) => `${item.name} × ${item.quantity} = ${item.total}`)
          .join('；')
      : '—';
  if (field.kind === 'files')
    return Array.isArray(value)
      ? value.map((item) => item.name).join('；')
      : '—';
  if (field.kind === 'select') return bt(String(value));
  return String(value);
}
function safeProductLink(field:BusinessField,value:unknown) {
  if(!isProduct||!['prototypeUrl','sourceUrl'].includes(field.key)||typeof value!=='string')return '';
  try {const url=new URL(value);return ['https:','http:'].includes(url.protocol)?url.href:'';}catch{return '';}
}
function relationChanged(fieldKey: string) {
  if(isResearch && fieldKey==='productId')for(const field of module.fields.filter(f=>['relation','relations'].includes(f.kind)&&f.key!=='productId')){
    const allowed=new Set(relationOptions(field).map(option=>option.id));
    if(Array.isArray(values.value[field.key]))values.value[field.key]=values.value[field.key].filter((id:string)=>allowed.has(id));
    else if(values.value[field.key]&&!allowed.has(values.value[field.key]))values.value[field.key]='';
  }
  if (module.key === 'iterations' && fieldKey === 'productId' && !(context.value?.relations.releaseId || []).some(option => option.id === values.value.releaseId && option.productIds?.includes(values.value.productId))) values.value.releaseId = '';
  const selected = context.value?.relations[fieldKey]?.find(r => r.id === values.value[fieldKey]);
  for (const [key, value] of Object.entries(selected?.defaults || {})) {
    if (permitted.value.includes(key) && module.fields.some(f => f.key === key)) values.value[key] = value;
  }
}
function relationOptions(field:BusinessField) {
  const options=context.value?.relations[field.key]||[];

  if (module.key === 'iterations' && field.key === 'releaseId') return options.filter(option => option.productIds?.includes(values.value.productId));
  if(isResearch && field.key!=='productId')return options.filter(option=>option.id!==editing.value?.id&&(!values.value.productId||!option.productIds?.length||option.productIds.includes(values.value.productId)));
  if(module.area==='delivery')return options.filter(option=>option.id!==editing.value?.id&&(!values.value.projectId||!option.defaults?.projectId||option.defaults.projectId===values.value.projectId));
  if(!isProduct||field.key==='productId')return options;
  return options.filter(option=>(!values.value.productId||!option.defaults?.productId||option.defaults.productId===values.value.productId)&&(!values.value.requirementId||!option.defaults?.requirementId||option.defaults.requirementId===values.value.requirementId));
}
async function edit(row?: BusinessRow) {
  if (roadmapDirty.value && !(await roadmapRef.value?.canLeave())) return;
  try {
    await refresh();
    if (!context.value || failure.value) return;
    editing.value = row
      ? await businessApi.detail(module.key, row.id)
      : undefined;
    if(row && !editing.value?._access.writable.length){
      ElMessage.warning(bt('当前状态或权限不允许编辑，请刷新后重试'));
      if(props.embedded?.intent==='edit')emit('done');
      return;
    }
    if(row && productCards && editing.value?.status!=='draft'){
      ElMessage.warning(bt('只有规划中的产品档案允许编辑'));
      return;
    }
    const result: Record<string, any> = {};
    for (const field of module.fields.filter(f => !f.readonly)) {
      result[field.key] =
        editing.value && Object.hasOwn(editing.value, field.key)
          ? JSON.parse(JSON.stringify(editing.value[field.key]))
          : module.key==='productexperiments' && ['actualValue','sampleSize','result'].includes(field.key)
            ? field.key==='result' ? '' : undefined
          : field.kind === 'department'
            ? context.value.me.deptId
            : ['files', 'items', 'members','relations','acceptanceItems','comparisonRows'].includes(field.kind)
              ? []
              : ['money', 'signedmoney', 'number', 'quantity', 'hours', 'percent'].includes(field.kind)
                ? field.kind === 'number'
                  ? 1
                  : 0
                : field.kind === 'select'
                  ? field.options?.[0] || ''
                  : field.key === 'assigneeId' ? context.value.me.id : '';
    }
    values.value = result;
    if (!row) {
      if (serviceCategory && permitted.value.includes('category')) values.value.category = serviceCategory;
      for (const field of module.fields.filter(f => ['relation','relations'].includes(f.kind) && permitted.value.includes(f.key))) {
        const id = props.embedded ? (field.key === 'customerId' ? props.embedded.customerId : props.embedded.defaults?.[field.key]) : currentRoute.query[field.key];
        if (typeof id === 'string' && context.value.relations[field.key]?.some(r => r.id === id)) {
          values.value[field.key] = field.kind === 'relations' ? [id] : id;
          if (field.kind === 'relation') relationChanged(field.key);
        }
      }
      if (values.value.projectId && module.key === 'requirements' && permitted.value.includes('requirementType')) values.value.requirementType = '客户项目需求';
    }
    editorTab.value = 'main';
    designFormSection.value='basics';
    comparisonEditorError.value='';
    if(!row && productScopedWorkspace && researchProductId.value && researchProductId.value!=='__unassigned__' && permitted.value.includes('productId'))values.value.productId=researchProductId.value;
    if(!row && module.key==='competitoranalyses' && permitted.value.includes('comparisonRows'))values.value.comparisonRows=['目标用户','核心功能','使用体验','差异化能力'].map(dimension=>({dimension,ours:'',theirs:'',ourEvidence:'',theirEvidence:''}));
    createRequestId.value = crypto.randomUUID();
    editorSnapshot.value = JSON.stringify(values.value);
    if (props.embedded) detailOpen.value = false;
    editorOpen.value = true;
  } catch {
    /* Request client displays the error. */
  }
}
async function createQuoteRevision(row: BusinessRow) {
  const original = await businessApi.detail(module.key,row.id);
  await edit();
  if (!editorOpen.value) return;
  for (const key of permitted.value) if (!['files','previousQuoteId'].includes(key) && Object.hasOwn(original,key)) values.value[key]=JSON.parse(JSON.stringify(original[key]));
  values.value.files=[];values.value.previousQuoteId=original.id;
  editorSnapshot.value=JSON.stringify(values.value);
}
async function save() {
  if(saving.value)return;
  if(module.key==='competitoranalyses'&&permitted.value.includes('comparisonRows')){
    const rows=values.value.comparisonRows||[];
    comparisonEditorError.value=rows.some((row:any)=>!row.dimension?.trim())?'请填写每一项的对比维度':new Set(rows.map((row:any)=>row.dimension.trim().toLowerCase())).size!==rows.length?'对比维度不能重复':'';
    if(comparisonEditorError.value)return;
  }
  if (!(await formRef.value?.validate().catch((errors) => { if(designEditor){const key=Object.keys(errors||{})[0];const field=fields.value.find(field=>field.key===key);designFormSection.value=field&&['textarea','files'].includes(field.kind)?field.key:'basics';} if (isOffice && Object.keys(errors || {}).some(key => fields.value.some(f => f.key === key && supplemental(f)))) editorTab.value = 'extra'; else editorTab.value = 'main'; return false; }))) return;
  saving.value = true;
  try {
    const body: Record<string, unknown> = Object.fromEntries(
      permitted.value.map((key) => [key, values.value[key]]),
    );
    if (editing.value) body.version = editing.value.version;
    else body.requestId = createRequestId.value;
    const saved = await businessApi.save(module.key, editing.value?.id, body);
    editorOpen.value = false;
    ElMessage.success(bt('已保存'));
    if (props.embedded) { emit('changed'); emit('done'); return; }
    if (props.researchDialog) emit('changed');
    if (iterationWorkspace) await refresh(); else await load();
    if(designEditor)designFocusId.value=saved.id;
    if(productScopedWorkspace)return;
    if (hasHub && module.key !== 'customercare') {
      detail.value = saved;
      detailOpen.value = true;
      if (!isProduct && !isResearch && !productMap) await router.replace({path:currentRoute.path,query:{recordId:saved.id}});
    }
  } catch {
    /* Preserve the editor for correction or retry. */
  } finally {
    saving.value = false;
  }
}
async function showDetail(row: BusinessRow) {
  try {
    detail.value = viewRow(await businessApi.detail(module.key, row.id));
    detailOpen.value = true;
  } catch {
    if (props.embedded) failure.value = '关联记录不存在或已无权查看，请返回后刷新。';
  }
}
async function officeChanged() {
  calendarRevision.value++;
  context.value = await businessApi.context(module.key);
  if (detail.value) detail.value = viewRow(await businessApi.detail(module.key, detail.value.id));
  await load();
  if (props.researchDialog) emit('changed');
}
async function syncHandovers() {
  saving.value=true;
  try { const result=await requestClient.post<{created:number}>('/business/handovers/sync',{});ElMessage.success(`已生成 ${result.created} 条交接事项，已存在的事项不会重复生成`);await load(); } finally {saving.value=false;}
}
function selectRowAction(row: BusinessRow, key: string) {
  const step = row._access.transitions.find(step => step.key === key);
  if (step) startAction(row, step);
}
function startAction(row: BusinessRow, step: BusinessStep) {
  actionMembers.value = Array.isArray(row.memberIds) ? [...row.memberIds] : [];
  actionRow.value = row;
  actionStep.value = step;
  actionNote.value = '';
  researchConclusion.value = Object.fromEntries(conclusionFields.value.map(field => [field.key, Array.isArray(row[field.key]) ? row[field.key].map((item:any)=>({...item})) : row[field.key] ?? (field.kind === 'comparisonRows' ? [] : ['quantity','hours'].includes(field.kind) ? undefined : '')]));
  conclusionSnapshot.value = JSON.stringify(researchConclusion.value);
  conclusionErrors.value = {};
  deliveryConfirmed.value = false;
  actionReference.value = '';
  actionOpen.value = true;
}
async function performAction() {
  if (saving.value) return;
  if (researchSubmission.value) {
    conclusionErrors.value = {};
    for (const field of conclusionFields.value) {
      const value = researchConclusion.value[field.key];
      if(field.kind==='comparisonRows'){
        if(!Array.isArray(value)||!value.length||value.some((item:any)=>!item.dimension?.trim()||!item.ours?.trim()||!item.theirs?.trim()))conclusionErrors.value[field.key]='请完成双方逐项对比；未知内容请填写待核实';
        else if(new Set(value.map((item:any)=>item.dimension.trim().toLowerCase())).size!==value.length)conclusionErrors.value[field.key]='对比维度不能重复';
        continue;
      }
      if(module.key==='productexperiments'&&['actualValue','sampleSize'].includes(field.key)){
        const optional=researchConclusion.value.result==='样本不足';
        if(optional&&(value===undefined||value===null))continue;
        if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1000000||(field.key==='sampleSize'&&(!Number.isInteger(value)||value>1000000||(!optional&&value===0))))conclusionErrors.value[field.key]=field.key==='sampleSize'?'请填写有效样本数（大于 0 的整数；样本不足时可填 0）':'请填写观测值（0～1000000，最多两位小数）';
        continue;
      }
      if (field.key === 'sampleSize' ? !Number.isInteger(value) || value < 1 || value > 1000000 : typeof value !== 'string' || !value.trim() || value === '***') {
        conclusionErrors.value[field.key] = actionRow.value?._access.writable.includes(field.key) ? `请填写${field.label}${field.key === 'sampleSize' ? '（大于 0 的整数）' : ''}` : `请由有编辑权限的人员补充${field.label}`;
      }
    }
    if (Object.keys(conclusionErrors.value).length) return;
  }
  if (
    (!researchSubmission.value && !actionNote.value.trim()) ||
    (needsReference.value && !actionReference.value.trim())
  ) {
    ElMessage.warning(bt(needsReference.value ? '请填写办理说明及凭证信息' : '请填写办理说明'));
    return;
  }
  if (!actionRow.value || !actionStep.value) return;
  if(productArchive.value && !deliveryConfirmed.value){ElMessage.warning(bt('请确认产品已通过验收并完成客户交付'));return;}
  saving.value = true;
  try {
    const result = await businessApi.transition(
      module.key,
      actionRow.value.id,
      {
        version: actionRow.value.version,
        action: actionStep.value.key,
        note: actionNote.value.trim() || actionStep.value.label,
        ...(researchSubmission.value ? { conclusion: Object.fromEntries(conclusionFields.value.filter(field => actionRow.value?._access.writable.includes(field.key)).map(field => [field.key, typeof researchConclusion.value[field.key] === 'string' ? researchConclusion.value[field.key].trim() : researchConclusion.value[field.key]])) } : {}),
        ...(productArchive.value ? {deliveryConfirmed:deliveryConfirmed.value} : {}),
        ...(module.key === 'assets' && actionStep.value.key === 'checkout'
          ? { memberIds: actionMembers.value }
          : {}),
        ...(needsReference.value
          ? { reference: actionReference.value.trim() }
          : {}),
      },
    );
    if (detail.value?.id === result.id) detail.value = viewRow(result);
    actionOpen.value = false;
    ElMessage.success(bt('办理成功'));
    if (props.embedded) { emit('changed'); if(props.embedded.intent==='action'){emit('done');return;} }
    else if (props.researchDialog) emit('changed');
    await load();
  } catch {
    /* handled */
  } finally {
    saving.value = false;
  }
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  input.value = '';
  if (
    (values.value.files?.length || 0) + files.length > 100 ||
    files.some(
      (file) =>
        !file.size ||
        file.size > 50 * 1024 * 1024 ||
        !/\.(pdf|png|jpe?g|webp|docx|xlsx|txt|csv)$/i.test(file.name),
    )
  ) {
    ElMessage.warning(bt('单个附件不超过 50MB，每单最多 100 个文件'));
    return;
  }
  saving.value = true;
  try {
    for (const file of files) {
      const result = await businessApi.upload(file);
      values.value.files.push({
        name: file.name,
        size: file.size,
        uploadId: result.uploadId,
      });
    }
  } catch {
    /* Retain successfully uploaded files for retry. */
  } finally {
    saving.value = false;
  }
}
async function download(file: BusinessFile) {
  if (!detail.value || !file.id) return;
  try {
    const result = await businessApi.file(module.key, detail.value.id, file.id);
    const bytes = Uint8Array.from(atob(result.data || ''), (char) =>
      char.charCodeAt(0),
    );
    const url = URL.createObjectURL(
      new Blob([bytes], { type: 'application/octet-stream' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = result.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    /* handled */
  }
}
async function exportRows() {
  try {
    const data = await businessApi.export(module.key, filterParams());
    const columns = module.fields.filter((field) =>
      data.some((row) => Object.hasOwn(row, field.key)),
    );
    const statusVisible = data.some((row) => Object.hasOwn(row, 'status'));
    downloadXlsx(
      bt(pageTitle),
      bt(pageTitle),
      [
        ...columns.map((field) => fieldLabel(field)),
        ...(statusVisible ? [bt('状态')] : []),
      ],
      data.map((row) => [
        ...columns.map((field) => display(field, row[field.key], row)),
        ...(statusVisible
          ? [statusLabel(row.status || '', row)]
          : []),
      ]),
    );
    ElMessage.success(bt('已导出 {count} 条授权记录', {count:data.length}));
  } catch {
    /* handled */
  }
}
async function openLinkedRecord() {
  if (props.embedded || props.researchDialog || currentRoute.path!==ownPath) return;
  const id = currentRoute.query.recordId;
  if (typeof id === 'string') {
    detailOpen.value = false;
    detail.value = undefined;
    try {
      const record = await businessApi.detail(module.key, id);
      if (iterationWorkspace && record.productId !== researchProductId.value && iterationProducts.value.some(product => product.id === record.productId)) {
        researchProductId.value = record.productId;
        changeScopedProduct();
      }
      if (currentRoute.query.recordId === id) { detail.value = viewRow(record); detailOpen.value = true; }
    } catch { /* request client reports inaccessible records */ }
  }
}
watch(() => currentRoute.query.recordId, () => { void openLinkedRecord(); });
watch(() => currentRoute.fullPath, () => {
  if (props.embedded || props.researchDialog || currentRoute.path!==ownPath) return;
  if (currentRoute.meta.businessModule === module.key && currentRoute.query.create === '1') void edit();
});
onMounted(async () => {
  restoreServiceOrigin();
  await refresh();
  if (props.embedded) {
    if (props.embedded.recordId && props.embedded.intent) {
      try {
        const row=await businessApi.detail(module.key,props.embedded.recordId);
        if(props.embedded.intent==='edit')await edit(row);
        else {
          const step=row._access.transitions.find(item=>item.key===props.embedded?.action);
          if(step)startAction(row,step);
          else {ElMessage.warning(bt('当前状态或权限已变化，请刷新后重试'));emit('changed');emit('done');}
        }
      } catch {emit('done');}
    }
    else if (props.embedded.recordId) await showDetail({ id: props.embedded.recordId } as BusinessRow);
    else if (props.embedded.create && context.value?.create.allowed) await edit();
    else failure.value = '当前没有新建此业务的权限，请返回后刷新。';
    return;
  }
  if (props.researchDialog) return;
  await openLinkedRecord(); if (currentRoute.query.create === '1' && context.value?.create.allowed) await edit();
});

const columnSort = ref('');
function onColumnSort(sort: ColumnSort | null) { columnSort.value = sort ? JSON.stringify(sort) : ''; page.value = 1; void load(); }
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ query, status, businessFilters, department, includeChildren });
</script>

<template>
  <component :is="embedded ? DialogsOnly : RbacPage"
    :class="{ 'iteration-plan-page': iterationWorkspace }"
    :style="iterationWorkspace ? { '--iteration-footer-height': `${preferences.footer.enable ? preferences.footer.height : 0}px` } : undefined"
    :title="bt(pageTitle)"
    :description="bt(module.description)"
    :show-description="false"
    :loading="loading"
    :error="bt(failure)"
    @refresh="refresh"
  >
    <template #actions>
      <CustomerReturnLink /><ElButton v-if="productMap" :aria-expanded="roadmapFiltersOpen" @click="roadmapFiltersOpen=!roadmapFiltersOpen">{{roadmapFiltersOpen?bt('收起筛选'):bt('筛选路线图')}}{{status || query || department || Object.values(businessFilters).some(Boolean) ? bt(' · 已筛选') : ''}}</ElButton>
      <ElButton v-if="module.key==='meetings'" @click="calendarView=!calendarView">{{calendarView?bt('全部记录'):bt('日历预约')}}</ElButton><ElButton :icon="actionIcons.download"
        v-if="rows.some((row) => row._access.export)"
        @click="exportRows"
        >{{ bt("导出数据") }}</ElButton
      ><ElButton :icon="actionIcons.add" v-if="context?.create.allowed && (!sales || sales.create)" :disabled="iterationWorkspace && (!selectedIterationProduct || selectedIterationProduct.disabled)" type="primary" @click="edit()"
        >{{ bt('新增 {name}', {name: bt(isOffice ? office?.noun : module.noun || salesNouns[module.key] || pageTitle)}) }}</ElButton
      ><ElButton v-if="module.key==='handovers' && context?.officeManagement" :loading="saving" @click="syncHandovers">{{ bt("从人事档案生成") }}</ElButton
      ></template
    >
    <div v-if="!iterationWorkspace && !service && !businessTabs && (!isOffice || hasAmount)" v-show="!calendarView" class="business-summary">
      <div v-if="!isOffice">
        <span>{{ bt("筛选结果") }}</span><strong>{{ summary.total }}</strong>
      </div>
      <div v-if="!isOffice && pendingLabel">
        <span>{{ bt(pendingLabel) }}</span><strong>{{ summary.pending }}</strong>
      </div>
      <div v-if="!isOffice">
        <span>{{ bt(completedLabel) }}</span><strong>{{ summary.completed }}</strong>
      </div>
      <div v-if="hasAmount">
        <span>{{ bt(amountTotalLabel) }}</span
        ><strong
          >¥
          {{
            tableAmountTotal.toLocaleString(businessLocale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          }}</strong
        >
      </div>
    </div>

    <div v-show="!calendarView && (!productMap || roadmapFiltersOpen)" class="toolbar office-list-toolbar">
      <div v-if="productCards || productMap || researchWorkspace || demandWorkspace || designWorkspace || deliveryWorkspace || learningWorkspace || iterationWorkspace" class="filters people-office-query-bar">
<div class="people-office-query-fields"><ElSelect v-if="productScopedWorkspace" v-model="researchProductId" filterable :aria-label="module.key==='competitoranalyses'?bt('选择我们的产品'):(isResearch||iterationWorkspace||demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace)?bt('选择产品'):bt('选择研究产品')" :placeholder="bt('选择产品')" :style="{width:module.key==='competitoranalyses'||demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace?'220px':'260px'}" @change="changeScopedProduct"><ElOption v-for="product in context?.relations.productId||[]" :key="product.id" :value="product.id" :label="product.name" /><ElOption v-if="researchList" value="__unassigned__" :label="bt('未归属产品 / 共享环境')" /></ElSelect><ElSelect v-if="module.key==='competitoranalyses'" v-model="filterDraft.businessFilters.ourVersion" clearable :placeholder="bt('我们的版本')" :aria-label="bt('筛选我们的版本')" style="width:140px"><ElOption v-for="version in [...new Set((context?.comparisonVersions||[]).filter(item=>item.productId===researchProductId).map(item=>item.version))]" :key="version" :label="version" :value="version" /></ElSelect><ElInput :prefix-icon="actionIcons.search"
          v-model="filterDraft.query"
          :title="searchRelatedContent ? bt('支持搜索名称、编号、正文及关联需求、项目、迭代、版本等名称') : undefined"
          :placeholder="bt(searchRelatedContent ? '搜索名称 / 编号 / 关联内容' : module.key==='userresearch'?'搜索调研主题 / 内容':module.key==='productfeedback'?'搜索反馈 / 问题':module.key==='requirements'?'搜索需求 / 验收标准':'搜索名称 / 编号 / 内容')"
          clearable
          :style="{width:module.key==='competitoranalyses'||demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace?'200px':'260px'}"
          @keyup.enter="applyFilterDraft(); search()"
        /><ElSelect
          v-if="!iterationWorkspace && !isOffice && !service && !businessTabs"
          v-model="filterDraft.status"
          :placeholder="bt('全部状态')"
          clearable
          style="width: 140px"
          ><ElOption
            v-for="key in Object.keys(context?.statuses || {})"
            :key="key"
            :label="statusLabel(key)"
            :value="key"
        /></ElSelect>
        <ElSelect v-for="field in businessFilterFields" :key="field.key" v-model="filterDraft.businessFilters[field.key]" :placeholder="bt('全部{field}', {field: fieldLabel(field)})" :aria-label="bt('筛选{field}', {field: fieldLabel(field)})" clearable filterable :style="{width:(demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace)?'130px':module.key==='competitoranalyses'?'140px':'170px'}">
          <ElOption v-for="option in businessFilterOptions(field)" :key="option.id" :label="field.kind === 'select' ? bt(option.name) : option.name" :value="option.id" />
        </ElSelect>
        <div :style="{width:(demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace)?'140px':module.key==='competitoranalyses'?'150px':'190px'}">
          <DepartmentFilter
            v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren"
            :departments="context?.departments || []"
            :placeholder="bt('全部部门')"
          />
        </div>

</div>
<QueryActions :loading="loading" @search="applyFilterDraft(); search()" @reset="query = ''; status = ''; department = ''; includeChildren = true; businessFilters = {}; search(); resetFilterDraft()" />
</div>
      <div v-if="isOffice || service || businessTabs" class="office-status-tabs" :role="service || businessTabs ? 'tablist' : 'group'" :aria-label="`筛选${pageTitle}状态`">
        <button v-for="(tab, index) in statusTabs" :key="tab.key" type="button"
          :role="service || businessTabs ? 'tab' : undefined" :aria-selected="service || businessTabs ? status === tab.key : undefined"
          :aria-pressed="service || businessTabs ? undefined : status === tab.key" :tabindex="(service || businessTabs) && status !== tab.key ? -1 : 0"
          :class="{ selected: status === tab.key }"
          @click="selectStatus(tab.key)" @keydown="navigateStatus($event, index)">
          {{ bt(tab.label) }} <span>{{ statusCounts[tab.key || 'all'] ?? 0 }}</span>
        </button>
      </div>
    </div>
    <OfficeMeetingCalendar v-if="calendarView" :can-create="!!context?.create.allowed" :revision="calendarRevision" @open="calendarOpen" @reserve="calendarReserve" />
    <ProductPortfolioCards v-if="productCards" v-loading="loading" :rows="rows" :context="context" :page="page" :size="size" :total="total" @open="showDetail" @edit="edit" @action="startAction" @page-change="page=$event;load()" @size-change="size=$event;page=1;load()" />
    <ProductRoadmapMap v-else-if="productMap" ref="roadmapRef" v-loading="loading" :rows="rows" :context="context" :groups="productGroups" :page="page" :can-create="!!context?.create.allowed" @dirty="roadmapDirty=$event" @saved="(saved) => { rows = rows.map(row => row.id === saved.id ? saved : row); roadmapDirty=false; }" @open="showDetail" @edit="edit" @action="startAction" @select="page=$event+1;load()" @create="createProductStage" />
    <CompetitorComparisonWorkspace v-else-if="module.key==='competitoranalyses'" v-loading="loading" :rows="rows" :product-id="researchProductId" :context="context" :page="page" :size="size" :total="total" @edit="edit" @action="startAction" @page-change="page=$event;load()" @size-change="size=$event;page=1;load()" />
    <ProductLearningWorkspace v-else-if="learningWorkspace" v-loading="loading" :module-key="module.key" :rows="rows" :focus-id="designFocusId" :context="context" :page="page" :size="size" :total="total" @edit="edit" @action="startAction" @page-change="page=$event;load()" @size-change="size=$event;page=1;load()" />
    <ProductDeliveryWorkspace v-else-if="deliveryWorkspace" v-loading="loading" :module-key="module.key" :rows="rows" :focus-id="designFocusId" :context="context" :page="page" :size="size" :total="total" @edit="edit" @action="startAction" @page-change="page=$event;load()" @size-change="size=$event;page=1;load()" />
    <ProductDesignWorkspace v-else-if="designWorkspace" ref="designRef" v-loading="loading" :module-key="module.key" :rows="rows" :product-id="researchProductId" :focus-id="designFocusId" :context="context" :page="page" :size="size" :total="total" @edit="edit" @action="startAction" @open="showDetail" @saved="saved=>{rows=rows.map(row=>row.id===saved.id?saved:row)}" @page-change="page=$event;load()" @size-change="size=$event;page=1;load()" />
    <ProductDemandWorkspace v-else-if="demandWorkspace" v-loading="loading" :module-key="module.key" :rows="rows" :product-id="researchProductId" :context="context" :page="page" :size="size" :total="total" @edit="edit" @action="startAction" @open="showDetail" @saved="saved=>{rows=rows.map(row=>row.id===saved.id?saved:row)}" @refresh="load" @page-change="page=$event;load()" @size-change="size=$event;page=1;load()" />
    <ProductResearchWorkspace v-else-if="researchWorkspace" v-loading="loading" :module-key="module.key" :rows="rows" :context="context" :page="page" :size="size" :total="total" @edit="edit" @action="startAction" @page-change="page=$event;load()" @size-change="size=$event;page=1;load()" />
    <IterationPlanCalendar v-else-if="iterationWorkspace" v-loading="loading" :rows="rows" :context="context" :product-id="researchProductId" @open="showDetail" @edit="edit" @action="startAction" />
    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" v-else v-loading="loading" v-show="!calendarView" v-model:page="page" v-model:page-size="size" :remote-total="total" @page-change="load" @size-change="load" :table-key="iterationWorkspace ? 'ProductIterations' : 'BusinessRecords-1'" remote-sort @column-sort="onColumnSort"
      :data="rows"
      row-key="id"
      border
      stripe
      :empty-text="bt(iterationWorkspace ? '当前产品暂无符合条件的迭代计划' : '暂无记录，可新增业务单据')"
      style="width: 100%"
     @filters-apply="applyFilterDraft(); search()" @filters-reset="query = ''; status = ''; department = ''; includeChildren = true; businessFilters = {}; search(); resetFilterDraft()">
<template #filter-prefix><ElSelect data-filter-key="productId" v-if="productScopedWorkspace" v-model="researchProductId" filterable :aria-label="module.key==='competitoranalyses'?bt('选择我们的产品'):(isResearch||iterationWorkspace||demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace)?bt('选择产品'):bt('选择研究产品')" :placeholder="bt('选择产品')" :style="{width:module.key==='competitoranalyses'||demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace?'220px':'260px'}" @change="changeScopedProduct"><ElOption v-for="product in context?.relations.productId||[]" :key="product.id" :value="product.id" :label="product.name" /><ElOption v-if="researchList" value="__unassigned__" :label="bt('未归属产品 / 共享环境')" /></ElSelect>
<ElSelect data-filter-key="ourVersion" v-if="module.key==='competitoranalyses'" v-model="filterDraft.businessFilters.ourVersion" clearable :placeholder="bt('我们的版本')" :aria-label="bt('筛选我们的版本')" style="width:140px"><ElOption v-for="version in [...new Set((context?.comparisonVersions||[]).filter(item=>item.productId===researchProductId).map(item=>item.version))]" :key="version" :label="version" :value="version" /></ElSelect>
<ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
          v-model="filterDraft.query"
          :title="searchRelatedContent ? bt('支持搜索名称、编号、正文及关联需求、项目、迭代、版本等名称') : undefined"
          :placeholder="bt(searchRelatedContent ? '搜索名称 / 编号 / 关联内容' : module.key==='userresearch'?'搜索调研主题 / 内容':module.key==='productfeedback'?'搜索反馈 / 问题':module.key==='requirements'?'搜索需求 / 验收标准':'搜索名称 / 编号 / 内容')"
          clearable
          :style="{width:module.key==='competitoranalyses'||demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace?'200px':'260px'}"
          @keyup.enter="applyFilterDraft(); search()"
        />
<ElSelect data-filter-key="status"
          v-if="!iterationWorkspace && !isOffice && !service && !businessTabs"
          v-model="filterDraft.status"
          :placeholder="bt('全部状态')"
          clearable
          style="width: 140px"
          ><ElOption
            v-for="key in Object.keys(context?.statuses || {})"
            :key="key"
            :label="statusLabel(key)"
            :value="key"
        /></ElSelect>
<ElSelect :data-filter-key="field.key" v-for="field in businessFilterFields" :key="field.key" v-model="filterDraft.businessFilters[field.key]" :placeholder="bt('全部{field}', {field: fieldLabel(field)})" :aria-label="bt('筛选{field}', {field: fieldLabel(field)})" clearable filterable :style="{width:(demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace)?'130px':module.key==='competitoranalyses'?'140px':'170px'}">
          <ElOption v-for="option in businessFilterOptions(field)" :key="option.id" :label="field.kind === 'select' ? bt(option.name) : option.name" :value="option.id" />
        </ElSelect>
<div data-filter-key="deptId" :style="{width:(demandWorkspace||designWorkspace||deliveryWorkspace||learningWorkspace)?'140px':module.key==='competitoranalyses'?'150px':'190px'}">
          <DepartmentFilter
            v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren"
            :departments="context?.departments || []"
            :placeholder="bt('全部部门')"
          />
        </div></template>

      <template v-if="iterationWorkspace" #empty>{{ bt('当前产品暂无符合条件的迭代计划') }}</template>
      <ElTableColumn :sort-keys="['name']" :label="isOffice || service || businessTabs ? fieldLabel(module.fields.find(f => f.key === 'name')!) : bt('标题')" min-width="240" fixed
        ><template #default="{ row }"
          ><ElButton
            link
            type="primary"
            @click="showDetail(row as BusinessRow)"
            >{{ row.name || bt('查看记录') }}</ElButton
          ><small v-if="isOffice && ['officecontracts','assets'].includes(module.key) && row.code" class="office-identity-meta">{{ row.code }}<template v-if="module.key === 'officecontracts' && row.category"> · {{ row.category }}</template></small></template
        ></ElTableColumn
      >
      <ElTableColumn
        v-for="field in visibleColumns"
        :key="field.key" :prop="field.key" :filter-departments="field.kind === 'department' ? context?.departments || [] : undefined" :filter-kind="field.kind" :filter-options="field.options?.map(value => ({value,label:bt(value)}))" :sort-labels="Object.fromEntries((field.kind === 'department' ? context?.departments || [] : ['member','members'].includes(field.kind) ? context?.members || [] : context?.relations[field.key] || []).map(item => [item.id,item.name]))"
        :label="fieldLabel(field)"
        :align="['money', 'number', 'quantity'].includes(field.kind) ? 'right' : 'left'"
        :min-width="field.kind === 'datetime' ? 180 : field.kind === 'relation' ? 180 : field.kind === 'member' || field.kind === 'select' ? 120 : ['number','quantity'].includes(field.kind) ? 120 : field.kind === 'date' ? 130 : 150"
        show-overflow-tooltip
        ><template #default="{ row }"><ElTag v-if="isOffice && field.key === 'stock' && typeof row.stock === 'number' && typeof row.minimum === 'number' && row.status === 'active' && row.stock < row.minimum" type="warning">{{ row.stock }}{{ bt("· 库存不足") }}</ElTag><ElTag v-else-if="isOffice && field.key === 'daysRemaining' && typeof row.daysRemaining === 'number' && row.status === 'approved' && row.daysRemaining <= (row.remindDays ?? 30)" :type="row.daysRemaining < 0 ? 'danger' : 'warning'">{{ row.daysRemaining < 0 ? `已过期 ${-row.daysRemaining} 天` : `${row.daysRemaining} 天后到期` }}</ElTag><template v-else>{{
          display(field, row[field.key], row)
        }}</template></template></ElTableColumn
      >
      <ElTableColumn v-if="isOffice && ['officedocuments','officecontracts'].includes(module.key) && rows.some(r => Array.isArray(r.files))" :filter-keys="['files']" :label="bt('附件')" width="110"><template #default="{ row }"><OfficeAttachments :files="row.files || []" :module-key="module.key" :record-id="row.id" compact /></template></ElTableColumn>
      <ElTableColumn v-if="!isOffice && !service && !iterationWorkspace" :sort-keys="['deptId']" :filter-departments="context?.departments || []" :sort-labels="Object.fromEntries((context?.departments || []).map(d => [d.id,d.name]))" :label="bt('所属部门')" min-width="130"
        ><template #default="{ row }">{{
          display(
            { key: 'deptId', label: bt('部门'), kind: 'department' },
            row.deptId,
          )
        }}</template></ElTableColumn
      >
      <ElTableColumn :sort-keys="['status']" :sort-labels="service ? {...context?.statuses,...service.statuses} : context?.statuses" :label="bt('状态')" :width="isOffice ? 96 : service ? 150 : 110"
        ><template #default="{ row }"
          ><ElTag
            :type="
              productCards ? productPortfolioStatusType(row.status) : officeStatusType(row.status)
            "
            >{{ statusLabel(row.status, row) }}</ElTag
          ></template
        ></ElTableColumn
      >
      <ElTableColumn v-if="sales?.query==='ledger' || sales?.query==='overdue'" :filter-keys="['settlementSummary']" filter-kind="number" :label="bt('实收 / 未收')" min-width="190"><template #default="{row}">¥ {{ row.settlementSummary?.paid?.toFixed(2) ?? '—' }} / ¥ {{ typeof row.amount==='number' && typeof row.settlementSummary?.paid==='number' ? Math.max(0,row.amount-row.settlementSummary.paid).toFixed(2) : '—' }}</template></ElTableColumn>
      <ElTableColumn :label="bt('操作')" :min-width="businessLocale === 'en-US' ? 420 : isOffice ? 230 : 320" fixed="right"
        ><template #default="{ row }"
          ><ElButton :icon="actionIcons.view" link type="primary" @click="showDetail(row as BusinessRow)">{{ bt("查看详情") }}</ElButton
          ><ElButton :icon="actionIcons.edit"
            v-if="row._access.writable.length"
            link
            type="primary"
            @click="edit(row as BusinessRow)"
            >{{ bt("编辑") }}</ElButton
          ><ElButton
            v-for="step in (isOffice ? row._access.transitions : row._access.transitions.slice(0, 1))"
            :key="step.key"
            link
            :type="step.key === 'cancel' ? 'danger' : 'primary'"
            @click="startAction(row as BusinessRow, step)"
            >{{ actionLabel(step, row) }}</ElButton
          ><ElButton v-if="isResearch && row._access.deletable" link type="danger" @click="removeRecord(row)">{{bt('删除')}}</ElButton><ElDropdown v-if="!isOffice && row._access.transitions.length > 1" trigger="click" class="row-more-actions" @command="(key: string) => selectRowAction(row as BusinessRow, key)">
            <ElButton link type="primary" :aria-label="bt('更多业务操作')">{{ bt("更多") }}</ElButton>
            <template #dropdown><ElDropdownMenu><ElDropdownItem v-for="step in row._access.transitions.slice(1)" :key="step.key" :command="step.key" :class="{ 'danger-action': step.key === 'cancel' }">{{ actionLabel(step, row) }}</ElDropdownItem></ElDropdownMenu></template>
          </ElDropdown></template
        ></ElTableColumn
      >
    </ListTable>

    <template #dialogs>
      <RelatedEditor v-if="isResearch" ref="relatedEditor" @changed="relatedSaved" />
      <CustomerPanel v-if="module.key === 'customercare' && !embedded" ref="customerPanel" @closed="detailOpen = !!detail" @changed="officeChanged" @leaving="rememberServiceOrigin" />
      <component :is="embedded ? InlineRecordPanel : ElDialog"
        v-if="(!isResearch && !iterationWorkspace) || editorOpen"
        v-model="editorOpen"
        :title="editorTitle"
        :width="designEditor ? 'min(1180px,96vw)' : isOffice ? 'min(960px, 94vw)' : 'min(960px, 96vw)'"
        :top="isOffice ? '5vh' : '4vh'"
        :class="{ 'office-dialog': isOffice, 'people-office-dialog': isOffice, 'service-dialog': !!service }"
        :show-close="!saving"
        :close-on-press-escape="!saving"
        :close-on-click-modal="false"
        :before-close="async (done: () => void) => { if (await canLeave()) done(); }"
        destroy-on-close
      >
        <ElTabs v-if="isOffice" v-model="editorTab" class="office-editor-tabs"><ElTabPane :label="bt('基本信息')" name="main" /><ElTabPane :label="`说明与附件${values.files?.length ? `（${values.files.length}）` : ''}`" name="extra" /></ElTabs>
        <div :class="{'design-editor-layout':designEditor}"><nav v-if="designEditor" :aria-label="bt('编辑章节')"><button v-for="tab in designFormTabs" :key="tab.key" type="button" :class="{active:designFormSection===tab.key}" @click="designFormSection=tab.key">{{bt(tab.label)}}</button></nav>
        <ElForm
          ref="formRef"
          :model="values"
          :rules="rules"
          label-position="top"
          class="business-form"
          :class="{ 'office-form': isOffice, 'office-meeting-form': isOffice && module.key === 'meetings' }"
        >
          <template v-for="field in fields" :key="field.key">
          <h3 v-if="!designEditor && serviceSection(field.key)" class="service-form-section">{{ bt(serviceSection(field.key)) }}</h3>
          <ElFormItem
            v-show="designEditor ? designFieldVisible(field) : !isOffice || (supplemental(field) ? editorTab === 'extra' : editorTab === 'main')"
            :label="isOffice && field.kind === 'files' ? '' : fieldLabel(field)"
            :prop="field.key"
            :data-field="field.key"
            :error="field.kind==='comparisonRows'?comparisonEditorError:undefined"
            :class="{
              'full-field': ['textarea', 'members', 'items', 'files','acceptanceItems','comparisonRows'].includes(
                field.kind,
              ),
              'office-span-two': isOffice && field.key === 'name',
              'office-room': isOffice && field.key === 'roomId',
              'office-short': isOffice && ['deptId','attendeeCount'].includes(field.key),
            }"
          >
            <DepartmentSelect
              v-if="field.kind === 'department'"
              v-model="values[field.key]"
              :departments="context?.departments || []"
            />
            <OfficeMemberSelect v-else-if="['members','member'].includes(field.kind)" v-model="values[field.key]" :members="context?.members || []" :departments="context?.departments || []" :multiple="field.kind === 'members'" :placeholder="bt('选择{field}', {field: fieldLabel(field)})" :disabled="saving" />
            <ElTimePicker v-else-if="isOffice && field.kind === 'time'" v-model="values[field.key]" value-format="HH:mm" format="HH:mm" :placeholder="bt('选择{field}', {field: fieldLabel(field)})" />
            <ElInput v-else-if="field.kind === 'time'" v-model="values[field.key]" type="time" />
            <ElSelect
              v-else-if="['relation','relations'].includes(field.kind)"
              v-model="values[field.key]"
              :multiple="field.kind === 'relations'"
              :disabled="!!embedded && field.key === 'customerId' || iterationWorkspace && field.key === 'productId'"
              @change="field.kind === 'relation' && relationChanged(field.key)"
              filterable
              clearable
              :placeholder="bt('选择{field}', {field: fieldLabel(field)})"
              style="width: 100%"
              ><ElOption
                v-for="option in relationOptions(field)"
                :key="option.id"
                :label="field.kind === 'select' ? bt(option.name) : option.name"
                :value="option.id"
                :disabled="option.disabled"
            ><div v-if="isOffice" class="office-option"><span>{{ option.name }}</span><small>{{ option.disabled ? bt('未启用') : option.description }}</small></div></ElOption></ElSelect>
            <ElSelect
              v-else-if="field.kind === 'select'"
              v-model="values[field.key]"
              :disabled="!!serviceCategory && field.key === 'category' || !!editing && field.key === 'previousQuoteId'"
              style="width: 100%"
              ><ElOption
                v-for="option in field.options"
                :key="option"
                :label="bt(option)"
                :value="option"
            /></ElSelect>
            <ElDatePicker
              v-else-if="field.kind === 'date' || module.key === 'salestargets' && field.key === 'period'"
              v-model="values[field.key]"
              :type="field.key === 'period' ? 'month' : 'date'"
              :placeholder="bt('选择{field}', {field: fieldLabel(field)})"
              :value-format="field.key === 'period' ? 'YYYY-MM' : 'YYYY-MM-DD'"
              style="width: 100%"
            />
            <ElDatePicker
              v-else-if="field.kind === 'datetime'"
              v-model="values[field.key]"
              type="datetime"
              :placeholder="bt('选择{field}', {field: fieldLabel(field)})"
              value-format="YYYY-MM-DDTHH:mm:ssZ"
              style="width: 100%"
            />
            <AcceptanceItems v-else-if="field.kind === 'acceptanceItems'" v-model="values[field.key]" />
            <ComparisonRowsEditor v-else-if="field.kind === 'comparisonRows'" v-model="values[field.key]" :disabled="saving" @update:model-value="comparisonEditorError=''" />
            <ElInputNumber
              v-else-if="['money', 'signedmoney', 'number', 'quantity', 'hours', 'percent'].includes(field.kind)"
              v-model="values[field.key]"
              :precision="['money','signedmoney','hours','percent'].includes(field.kind) ? 2 : 0"
              :min="field.kind === 'signedmoney' ? -1e10 : field.kind === 'number' ? 1 : 0"
              :max="field.kind === 'percent' ? 100 : ['money','signedmoney'].includes(field.kind) ? 1e10 : 1000000"
              controls-position="right"
              style="width: 100%"
            />
            <div v-else-if="field.kind === 'items'" class="line-editor"><SalesPricePicker v-if="module.key==='quotes'" @pick="item => values.items.push(item)" />
              <ElTable table-key="BusinessRecords-2" :data="values.items" :max-height="isOffice ? 180 : undefined" border
                ><ElTableColumn :sort-keys="['name']" :label="bt('明细名称')" min-width="180"
                  ><template #default="{ row }"
                    ><ElInput
                      v-model="row.name"
                      maxlength="200"
                      :placeholder="bt('商品 / 费用名称')" /></template></ElTableColumn
                ><ElTableColumn :sort-keys="['quantity']" :label="bt('数量')" width="145"
                  ><template #default="{ row }"
                    ><ElInputNumber
                      v-model="row.quantity"
                      :min="1"
                      :max="1000000"
                      :precision="0"
                      controls-position="right"
                      style="width: 120px" /></template></ElTableColumn
                ><ElTableColumn :sort-keys="['price']" :label="module.key==='quotes' ? bt('含税单价') : bt('单价')" width="165"
                  ><template #default="{ row }"
                    ><ElInputNumber
                      v-model="row.price"
                      :min="0"
                      :max="1e10"
                      :precision="2"
                      controls-position="right"
                      style="width: 140px" /></template></ElTableColumn
                ><ElTableColumn :sort-value="row => Math.round((row.price || 0) * 100) * (row.quantity || 0) / 100" :label="bt('金额')" width="120"
                  ><template #default="{ row }">{{
                    (
                      (Math.round((row.price || 0) * 100) *
                        (row.quantity || 0)) /
                      100
                    ).toFixed(2)
                  }}</template></ElTableColumn
                ><ElTableColumn width="70"
                  ><template #default="{ row }"
                    ><ElButton :icon="actionIcons.remove"
                      link
                      type="danger"
                      @click="values.items.splice(values.items.indexOf(row), 1)"
                      >{{ bt("删除") }}</ElButton
                    ></template
                  ></ElTableColumn
                ></ElTable
              >
              <div class="line-footer">
                <ElButton :icon="actionIcons.add"
                  :disabled="values.items.length >= 100"
                  @click="
                    values.items.push({ name: '', quantity: 1, price: 0 })
                  "
                  >{{ bt("添加明细") }}</ElButton
                ><strong>{{ bt("合计：¥") }}{{ lineTotal.toFixed(2) }}</strong>
              </div>
            </div>
            <div v-else-if="field.kind === 'files'" class="file-editor">
              <OfficeAttachments v-if="isOffice" :files="values.files" :required="field.required" editable :busy="saving" :module-key="module.key" :record-id="editing?.id" @add="uploadInput?.click()" @remove="values.files.splice($event, 1)" />
              <ElButton :icon="actionIcons.add" v-else :loading="saving" @click="uploadInput?.click()"
                >{{ bt("添加附件") }}</ElButton
              >
              <input
                :ref="
                  (el) => {
                    uploadInput = el as HTMLInputElement;
                  }
                "
                hidden
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.txt,.csv"
                :disabled="saving"
                :aria-label="bt('添加业务附件')"
                @change="upload"
              />
              <p v-if="!isOffice && !service && !isProduct" class="muted">{{ bt("单个不超过 50MB，每单最多 100 个文件；支持 PDF、图片、Office、TXT、CSV。附件随单据保存。") }}</p>
              <div
                v-for="(file, index) in (isOffice ? [] : values.files)"
                :key="file.id || index"
                class="file-row"
              >
                <span
                  >{{ file.name }}（{{ Math.ceil(file.size / 1024) }} KB）</span
                ><ElButton
                  link
                  type="danger"
                  @click="values.files.splice(index, 1)"
                  >{{ bt("移除") }}</ElButton
                >
              </div>
            </div>
            <DocumentChapterEditor v-else-if="designEditor && field.kind==='textarea'" v-model="values[field.key]" :label="fieldLabel(field)" :module-key="module.key" :record-id="editing?.id" :files="values.files" />
            <ElInput
              v-else
              v-model="values[field.key]"
              :type="field.kind === 'textarea' ? 'textarea' : 'text'"
              :rows="isOffice ? 2 : 3"
              :resize="isOffice ? 'none' : undefined"
              :maxlength="field.kind === 'textarea' ? 10000 : 200"
              show-word-limit
              :placeholder="bt('填写{field}', {field: fieldLabel(field)})"
            />
          <ElButton v-if="canEditRelated(field,values[field.key])" link type="primary" @click="editRelated(field,values[field.key])">{{bt('编辑')}}{{fieldLabel(field)}}</ElButton><ElButton v-for="item in editableRelations(field,values[field.key])" :key="item.id" link type="primary" @click="editRelated(field,item.id)">{{bt('编辑')}} · {{item.name}}</ElButton></ElFormItem></template> </ElForm
        ></div><template #footer
          ><div :class="{ 'office-footer': isOffice }"><div><ElButton :disabled="saving" @click="cancelEdit"
            >{{ bt("取消") }}</ElButton
          ><ElButton :icon="actionIcons.save" type="primary" :loading="saving" @click="save"
            >{{ bt("保存") }}</ElButton
          ></div></div></template
        >
      </component>
      <OfficeDetail v-if="isOffice" v-model="detailOpen" :record="detail" :module="module" :context="context" @changed="officeChanged" />
      <component :is="embedded ? InlineRecordPanel : isProduct || isResearch ? ElDialog : ElDrawer" read-only
        v-else
        v-model="detailOpen"
        :title="detail?.name || bt('业务详情')"
        :class="{'product-portfolio-dialog':productCards && !embedded}"
        :width="isProduct || isResearch ? 'min(1120px, 96vw)' : undefined"
        :top="productCards ? '4vh' : undefined"
        :append-to-body="isProduct || isResearch"
        :destroy-on-close="isProduct || isResearch"
        :size="hasHub ? 'min(1120px, 96vw)' : 'min(760px, 96vw)'"
        :before-close="async (done:()=>void)=>{if(await canLeave())done();}"
      >
        <template v-if="detail"
          ><component :is="isProduct || isResearch || embedded ? InlineRecordPanel : hasHub ? BusinessHub : 'div'" :source="module.key" :record-id="detail.id" :revision="detail.version+calendarRevision" :local-customer-parents="module.key === 'customercare'" @open="openCustomer" @refresh="officeChanged">
          <template v-if="!embedded?.readOnly" #actions>
            <div class="detail-actions">
              <ElButton v-if="module.key==='quotes' && context?.create.allowed && Array.isArray(detail.items)" @click="createQuoteRevision(detail)">{{ bt("创建新版") }}</ElButton>
              <ElButton v-if="module.key==='quotes' && detail._access.export && Array.isArray(detail.items)" @click="printQuote(detail, context) || ElMessage.warning(bt('请允许打开报价打印窗口'))">{{ bt("打印报价") }}</ElButton>
              <ElButton :icon="actionIcons.edit" v-if="detail._access.writable.length" @click="edit(detail)">{{ bt("编辑资料") }}</ElButton>
              <ElButton v-if="isResearch && detail._access.deletable" type="danger" plain @click="removeRecord(detail)">{{bt('删除')}}</ElButton><ElButton v-for="step in detail._access.transitions" :key="step.key" :type="step.key === 'cancel' ? 'danger' : 'primary'" plain @click="startAction(detail, step)">{{ actionLabel(step, detail) }}</ElButton>
            </div>
            <CrmLeadActions v-if="module.key === 'leads'" :record="detail" :context="context" @changed="officeChanged" />
            <LegalReview v-if="['contracts','contractamendments'].includes(module.key)" :module-key="module.key" :record="detail" @changed="officeChanged" />
            <CommercialActions v-if="!sales && ['contracts','opportunities'].includes(module.key)" :module-key="module.key" :record="detail" :context="context" @changed="officeChanged" />
          </template>
          <template #payments><ContractPayments v-if="module.key==='contracts' && detail.paymentSummary?.available" :contract-id="detail.id" /></template>
          <OfficeOperations v-if="isOffice" :module-key="module.key" :record-id="detail.id" :version="detail.version" @changed="officeChanged" />
          <CollectionActions v-if="module.key==='collections' && !embedded?.readOnly && !sales?.readOnly" :record="detail" @changed="officeChanged" />
          <ElDescriptions :column="productCards && !compactProductDetail ? 2 : 1" border
            ><ElDescriptionsItem :label="bt('状态')">{{
              statusLabel(detail.status || '', detail)
            }}</ElDescriptionsItem
            ><ElDescriptionsItem
              v-for="field in detailFields"
              :key="field.key"
              :span="productCards && !compactProductDetail && ['metrics','memberIds','notes','assignmentHistory'].includes(field.key) ? 2 : 1"
              :label="bt(rowService(detail)?.labels[field.key] || field.label)"
              ><a v-if="safeProductLink(field,detail[field.key])" :href="safeProductLink(field,detail[field.key])" target="_blank" rel="noopener noreferrer" class="text-primary">{{ field.key==='prototypeUrl'?bt('打开原型'):bt('查看资料') }}</a><span v-else style="white-space: pre-wrap">{{
                display(field, detail[field.key], detail)
              }}</span><ElButton v-if="canEditRelated(field,detail[field.key])" link type="primary" class="ml-3" @click="editRelated(field,detail[field.key])">{{bt('编辑')}}</ElButton><ElButton v-for="item in editableRelations(field,detail[field.key])" :key="item.id" link type="primary" @click="editRelated(field,item.id)">{{bt('编辑')}} · {{item.name}}</ElButton></ElDescriptionsItem
            ><ElDescriptionsItem
              v-if="typeof detail.amount === 'number'"
              :label="bt('金额合计')"
              >¥ {{ detail.amount.toFixed(2) }}</ElDescriptionsItem
            ></ElDescriptions
          >
          <ElAlert
            v-if="typeof detail.execution?.spent === 'number' && typeof detail.execution?.remaining === 'number'"
            class="mt-4"
            :closable="false"
            :title="`已执行 ¥ ${detail.execution.spent.toFixed(2)}，结余 ¥ ${detail.execution.remaining.toFixed(2)}`"
            :description="detail.execution.scope"
          />
          <h3 v-if="!productCards || detail.files?.length" class="section-title">{{ bt("附件") }}</h3>
          <template v-if="Array.isArray(detail.files) && detail.files.length"
            ><div v-for="file in detail.files" :key="file.id">
              <FilePreviewButton :name="file.name" :load="async () => fileBlob(await businessApi.file(module.key, detail!.id, file.id))" /><ElButton link type="primary" @click="download(file)">{{
                file.name
              }}</ElButton>
            </div></template
          ><ElEmpty v-else-if="!productCards" :image-size="45" :description="bt('暂无可见附件')" />
          <section v-if="Array.isArray(detail.acceptanceRounds)">
            <template v-for="(round,index) in detail.acceptanceRounds" :key="index">
              <template v-if="round.files?.length"><h3 class="section-title">{{ bt("第") }}{{ index + 1 }}{{ bt("次验收材料") }}</h3>
                <div v-for="file in round.files" :key="file.id"><FilePreviewButton :name="file.name" :load="async () => fileBlob(await businessApi.file(module.key, detail!.id, file.id))" /><ElButton link @click="download(file)">{{ file.name }}</ElButton></div>
              </template>
            </template>
          </section>
          <ProductHistory v-if="productCards" :record="detail" />
          <template v-else><h3 class="section-title">{{ bt("办理记录") }}</h3>
          <ElTimeline
            ><ElTimelineItem
              v-for="(entry, index) in detail.history"
              :key="index"
              :timestamp="new Date(entry.at).toLocaleString(businessLocale)"
              ><strong>{{ entry.actor }} · {{ bt(entry.action) }}</strong>
              <p style="white-space: pre-wrap">
                {{ entry.note }}
              </p></ElTimelineItem
            ></ElTimeline
          ></template>
          <div v-if="!hasHub" class="detail-actions">
            <ElButton
              v-for="step in detail._access.transitions"
              :key="step.key"
              :type="step.key === 'cancel' ? 'danger' : 'primary'"
              plain
              @click="startAction(detail, step)"
              >{{ bt(step.label) }}</ElButton
            >
          </div>
        </component></template>
      </component>
      <ElDialog
        v-model="actionOpen"
        :before-close="closeAction"
        :title="actionLabel(actionStep, actionRow)"
        :width="researchSubmission ? module.key==='competitoranalyses' ? 'min(960px, 94vw)' : 'min(680px, 94vw)' : 'min(520px, 94vw)'"
        :close-on-click-modal="false"
        ><p class="mb-4">{{ actionRow?.name || bt('当前单据') }}</p>
        <ElForm label-position="top" :disabled="saving">
          <template v-if="researchSubmission">
            <ElFormItem v-for="field in conclusionFields" :key="field.key" :label="bt(field.label)" :required="!(module.key==='productexperiments' && researchConclusion.result==='样本不足' && ['actualValue','sampleSize'].includes(field.key))" :error="conclusionErrors[field.key]">
              <ComparisonRowsEditor v-if="field.kind==='comparisonRows'" v-model="researchConclusion[field.key]" :disabled="saving||!actionRow?._access.writable.includes(field.key)" @update:model-value="delete conclusionErrors[field.key]" />
              <ElSelect v-else-if="field.kind==='select'" v-model="researchConclusion[field.key]" :aria-label="bt(field.label)" :disabled="!actionRow?._access.writable.includes(field.key)" @change="delete conclusionErrors[field.key]"><ElOption v-for="option in field.options||[]" :key="option" :label="bt(option)" :value="option" /></ElSelect>
              <ElInputNumber v-else-if="field.kind==='hours'" v-model="researchConclusion[field.key]" :min="0" :max="1000000" :precision="2" :aria-label="bt(field.label)" :disabled="!actionRow?._access.writable.includes(field.key)" @change="delete conclusionErrors[field.key]" />
              <ElInput v-else-if="field.kind==='text'" v-model="researchConclusion[field.key]" maxlength="200" :aria-label="field.label" :placeholder="bt(`填写${field.label}`)" :disabled="!actionRow?._access.writable.includes(field.key)" @input="delete conclusionErrors[field.key]" />
              <ElInputNumber v-else-if="field.key === 'sampleSize'" v-model="researchConclusion[field.key]" :min="0" :max="1000000" :precision="0" :disabled="!actionRow?._access.writable.includes(field.key)" :aria-label="bt('有效样本数')" @change="delete conclusionErrors[field.key]" />
              <ElInput v-else v-model="researchConclusion[field.key]" type="textarea" :rows="2" maxlength="10000" show-word-limit :aria-label="field.label" :disabled="!actionRow?._access.writable.includes(field.key)" :placeholder="bt(`填写${field.label}`)" @input="delete conclusionErrors[field.key]" />
            </ElFormItem>
          </template>
          <ElFormItem
            v-if="module.key === 'assets' && actionStep?.key === 'checkout'"
            :label="bt('领用人员')"
            required
            ><MemberExchange
              v-model="actionMembers"
              :members="context?.members || []" /></ElFormItem
          ><ElFormItem
            v-if="needsReference"
            :label="bt('办理凭证号 / 发票号码')"
            required
            ><ElInput v-model="actionReference" maxlength="200" /></ElFormItem
          ><ElFormItem :label="bt(researchSubmission ? '提交说明（选填）' : actionNoteLabel)" :required="!researchSubmission"
            ><ElInput
              v-model="actionNote"
              type="textarea"
              :rows="researchSubmission ? 2 : 4"
              maxlength="2000"
              show-word-limit
              :placeholder="bt(productArchive ? '记录验收结论、交付客户、交付日期及交付材料位置' : productCards && actionStep?.key==='rework' ? '说明返工原因；确认后回到规划中，可重新编辑产品档案' : productCards && actionStep?.key==='cancel' ? '记录终止产品的原因' : '记录审批意见、办理结果或变更原因')" /></ElFormItem>
          <ElFormItem v-if="productArchive"><ElCheckbox v-model="deliveryConfirmed">{{ bt("产品已通过验收，并已完成客户交付") }}</ElCheckbox></ElFormItem></ElForm
        ><template #footer
          ><ElButton :disabled="saving" @click="closeAction()"
            >{{ bt("取消") }}</ElButton
          ><ElButton type="primary" :loading="saving" @click="performAction"
            >{{ actionLabel(actionStep, actionRow) }}</ElButton
          ></template
        ></ElDialog
      >
    </template>
  </component>
</template>
<style>
.people-office-dialog.product-portfolio-dialog.el-dialog { height:90dvh; }
.people-office-dialog.product-portfolio-dialog.el-dialog > .el-dialog__header { padding:2px 12px 10px; }
.people-office-dialog.product-portfolio-dialog.el-dialog > .el-dialog__body { padding:10px 12px !important; }
.product-portfolio-dialog .el-descriptions__table { table-layout:fixed; }
.product-portfolio-dialog .el-descriptions__label { width:112px; }
.product-portfolio-dialog .el-descriptions__content { overflow-wrap:anywhere;line-height:1.6; }
.product-portfolio-dialog .el-descriptions__table .el-descriptions__cell { padding:8px 12px; }
.product-portfolio-dialog .product-dossier .detail-actions { margin:0;gap:6px; }
.product-portfolio-dialog .hub-records { grid-template-columns:repeat(2,minmax(0,1fr)); }
.product-portfolio-dialog .hub-record>div:first-child { min-width:0; }
.product-portfolio-dialog .hub-record .el-button { max-width:100%;height:auto; }
.product-portfolio-dialog .hub-record .el-button>span { white-space:normal;text-align:left;line-height:1.7; }
@media(max-width:900px){.product-portfolio-dialog .hub-records{grid-template-columns:1fr}}
@media(max-width:760px){.product-portfolio-dialog .el-descriptions__label{width:100px}}
</style>
<style scoped>
.service-dialog :deep(.el-dialog__footer) { background:var(--el-bg-color); }
.service-form-section { grid-column:1/-1; margin:8px 0 16px; padding-bottom:8px; border-bottom:1px solid var(--el-border-color-lighter); font-size:14px; font-weight:600; }
.office-identity-meta { display: block; color: var(--el-text-color-secondary); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-more-actions { margin-left: 8px; vertical-align: middle; }
.danger-action { color: var(--el-color-danger); }
.iteration-plan-page { display:flex; flex-direction:column; min-height:calc(var(--vben-viewport-height,100dvh) - var(--vben-header-height,88px) - var(--iteration-footer-height,0px)); }
.iteration-plan-page :deep(.main-card) { display:flex; flex-direction:column; flex:1; border:0; background:transparent; }
.iteration-plan-page :deep(.main-card > .el-card__body) { display:flex; flex-direction:column; flex:1; padding:0; }
.iteration-plan-page .office-list-toolbar { padding: 10px 14px; border:1px solid var(--el-border-color-lighter); border-radius:14px 14px 0 0; background:var(--el-bg-color); margin-bottom:0; }
.iteration-plan-page .people-office-query-fields { display:grid; grid-template-columns:minmax(160px,1.35fr) minmax(160px,1.4fr) repeat(3,minmax(100px,1fr)); }
.iteration-plan-page .people-office-query-fields > * { width:100%!important; min-width:0; }
.iteration-plan-page .people-office-query-fields :deep(.el-select__wrapper),.iteration-plan-page .people-office-query-fields :deep(.el-input__wrapper) { border-radius:6px; min-height:28px; padding-top:2px; padding-bottom:2px; }
.iteration-plan-page .people-office-query-fields :deep(.el-input) { height:28px; }
.iteration-plan-page .office-list-toolbar :deep(.el-button) { height:28px; padding:5px 12px; }
@media(max-width:1100px) { .iteration-plan-page .people-office-query-fields { grid-template-columns:repeat(3,minmax(130px,1fr)); } }
@media(max-width:760px) { .iteration-plan-page .people-office-query-fields { grid-template-columns:repeat(2,minmax(120px,1fr)); } }
.business-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 24px; padding: 10px 12px; margin-bottom: 12px; background: var(--el-fill-color-light); border-radius: 6px; }
.business-summary > div { display: flex; align-items: baseline; gap: 8px; }
.business-summary span { font-size: 12px; color: var(--el-text-color-secondary); }
.business-summary strong { font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; }
.business-form {
  max-height: none;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.full-field {
  grid-column: 1 / -1;
}
.line-editor,
.file-editor {
  width: 100%;
}
.line-footer,
.file-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
}
.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 20px;
}
.detail-actions :deep(.el-button) {
  margin-left: 0;
}
.inline-record-panel > .detail-actions {
  margin: 0 0 16px;
}
@media (max-width: 700px) {
  .business-form {
    grid-template-columns: 1fr;
  }
  .business-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<style scoped>
.design-editor-layout{display:grid;grid-template-columns:200px minmax(0,1fr);gap:24px;min-height:430px}.design-editor-layout>nav{max-height:62vh;overflow:auto;border-right:1px solid var(--el-border-color-lighter);padding-right:12px}.design-editor-layout>nav button{display:block;width:100%;text-align:left;font-size:12px;padding:10px 12px;line-height:1.6;border-radius:6px}.design-editor-layout>nav button.active{background:var(--el-color-primary-light-9);color:var(--el-color-primary);font-weight:600}.design-editor-layout>.business-form{max-height:62vh;overflow:auto;align-content:start;padding-right:8px}@media(max-width:700px){.design-editor-layout{grid-template-columns:1fr}.design-editor-layout>nav{display:flex;max-height:none;overflow:auto;border:0}.design-editor-layout>nav button{flex:0 0 140px}}
</style>
