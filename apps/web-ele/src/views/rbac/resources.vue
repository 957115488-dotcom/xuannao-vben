<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import ElDrawer from '#/components/people-office/PeopleOfficeDrawer';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';

import CustomerOwnership from '../business/CustomerOwnership.vue';
import CustomerContacts from '../business/CustomerContacts.vue';
import CustomerContactSummary from '../business/CustomerContactSummary.vue';
import CustomerDetailDrawer from '../business/CustomerDetailDrawer.vue';
import CustomerReturnLink from '../business/CustomerReturnLink.vue';
import { confirmDiscard } from '../business/confirm-discard';
import { captureListScroll, consumeCustomerReturn, customerListMemory, restoreListScroll } from '../business/customer-navigation';
import { customerCategory, customerCategoryFilters } from '../business/customer-categories';
import BusinessHub from '../business/BusinessHub.vue';
import ProjectExecution from '../business/ProjectExecution.vue';
import ContractPayments from '../business/ContractPayments.vue';
import resourceFields from '#/api/resource-fields.json';
import { requestClient } from '#/api/request';
import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import type { ColumnSort } from '#/components/dense-table/context';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import DepartmentSelect from '../business/DepartmentSelect.vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElDatePicker,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElLoading,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTag,
} from 'element-plus';
import RbacPage from './RbacPage.vue';
import '../business/office-ui.css';
import { computed, nextTick, onActivated, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute } from 'vue-router';
import type { Resource } from '#/api/rbac';
import { actionLabels, api, fieldLabels, resourceTypeLabels as typeLabels } from '#/api/rbac';
import { useRbacContext } from './useRbacContext';
import { downloadXlsx, type ExcelCellValue } from '../oa/xlsx';
const columnFilters = ref<ColumnFilter[]>([]);
const {
  context,
  loading,
  saving,
  failure,
  refresh: loadContext,
  deptName,
  userName,
} = useRbacContext();
const vLoading = ElLoading.directive;
const route = useRoute();
const customerPanel = ref<InstanceType<typeof CustomerDetailDrawer>>();
const pageRoot = ref<InstanceType<typeof RbacPage>>();
let listPath = route.path;
function rememberCustomerList() {
  customerListMemory.set(listPath, JSON.parse(JSON.stringify({query:query.value, businessFilters:businessFilters.value, page:page.value, department:department.value, includeChildren:includeChildren.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value, draft:filterDraft, scroll:captureListScroll(pageRoot.value?.$el)})));
}
function restoreCustomerList() {
  const saved = customerListMemory.get(route.path);
  if (!saved) return;
  query.value=saved.query; businessFilters.value=saved.businessFilters; page.value=saved.page;
  department.value=saved.department; includeChildren.value=saved.includeChildren; columnSort.value=saved.columnSort;
  Object.assign(filterDraft, saved.draft);
}
const isOfficeDocument = route.path === '/business/office/documents';
const documentFields = ['name', 'deptId', 'ownerId', 'status', 'notes'];
const fixedType = computed(() => {
  const value = route.meta.resourceType;
  return typeof value === 'string' && ['project', 'customer', 'document'].includes(value) ? value : '';
});
const type = ref(fixedType.value || 'project');
const categoryKey = computed(() => fixedType.value === 'customer' ? route.meta.customerCategory : undefined);
const category = computed(() => customerCategory(categoryKey.value));
const specificLabels = computed(() => Object.fromEntries(Object.entries(fieldLabels).filter(([key]) => (!Object.hasOwn({ ...resourceFields.customer, ...resourceFields.project }, key) || Object.hasOwn((resourceFields as Record<string, Record<string, string>>)[type.value] || {}, key)) && !(fixedType.value === 'customer' && ['budget','cost'].includes(key)) && !(fixedType.value === 'project' && ['phone','email'].includes(key))).sort(([a],[b]) => a === 'name' ? -1 : b === 'name' ? 1 : 0)));
const businessOptions = ref<{ customers: {id: string; name: string}[]; contracts: {id: string; name: string; customerId: string}[]; partners: {id: string; name: string}[] }>({ customers: [], contracts: [], partners: [] });
const pageTitle = computed(() => isOfficeDocument ? '历史文档台账' : fixedType.value === 'customer' ? category.value.title : fixedType.value ? `${typeLabels[fixedType.value]}台账` : '数据资源');
const pageDescription = computed(() => isOfficeDocument ? '查询和维护历史文档记录；文件上传、版本和发布请使用“制度与文件”。' : fixedType.value === 'customer' ? '维护公司客户档案、合作阶段和联系人；打开客户办理归属交接、客户服务并追踪关联业务。' : fixedType.value === 'project' ? '打开项目，安排计划与任务，推进客户需求、测试发布和交付验收。' : '浏览、搜索和维护项目、客户与文档。');
const query = ref('');
const businessFilters = ref<Record<string,string>>({});
const effectiveBusinessFilters = computed(() => type.value === 'customer'
  ? customerCategoryFilters(categoryKey.value, businessFilters.value)
  : businessFilters.value);
const rows = ref<Resource[]>([]);
const total = ref(0);
const page = ref(1);
const resourceOpen = ref(false);
const detailOpen = ref(false);
const selected = ref<Resource>();
const resourceId = ref('');
const resourceValues = ref<Record<string, any>>({});
const resourceSnapshot = ref('');
async function closeResource(done?: () => void) {
  if (!(await confirmDiscard(JSON.stringify(resourceValues.value) !== resourceSnapshot.value, saving.value))) return;
  if (done) done(); else resourceOpen.value = false;
}
onBeforeRouteLeave(async () => !resourceOpen.value || await confirmDiscard(JSON.stringify(resourceValues.value) !== resourceSnapshot.value, saving.value));
const writable = ref<string[]>([]);
const visibleColumns = computed(() =>
  (isOfficeDocument ? documentFields : Object.keys(specificLabels.value)),
);
const canCreate = computed(
  () =>
    context.value?.createFields[type.value]?.allowed &&
    context.value?.createFields[type.value]?.writable.includes('name'),
);
const showExport = computed(
  () =>
    context.value?.isAdmin ||
    rows.value.some((r) => r._access.actions.includes('export')),
);
function resourceFilterOptions(field: string) {
  if (field === 'customerLevel') return ['一般客户','重点客户','战略客户'];
  if (field === 'customerPhase') return ['潜在客户','合作客户','休眠客户','流失客户'];
  if (field === 'projectManagerId') return (context.value?.users || []).map(u => ({value:u.id,label:u.realName}));
  const records = field === 'customerId' ? businessOptions.value.customers : field === 'contractId' ? businessOptions.value.contracts : field === 'financePartnerId' ? businessOptions.value.partners : undefined;
  return records?.map(r => ({value:r.id,label:r.name}));
}
function display(row: Record<string, any>, field: string) {
  if (!Object.hasOwn(row, field)) return row._access?.fields?.[field] === 'full' ? '待补全' : '无权查看';
  if (row[field] === '***') return '***';
  if (field === 'contacts') return (row[field] || []).map((c: Record<string, string>) => [c.name, c.position, c.role, c.phone, c.email].filter(Boolean).join(' · ')).join('；') || '—';
  if (field === 'projectManagerId') return userName(row[field]);
  if (field === 'customerId') return businessOptions.value.customers.find(c => c.id === row[field])?.name || row[field] || '待补全';
  if (field === 'financePartnerId') return businessOptions.value.partners.find(c => c.id === row[field])?.name || row[field] || '待补全';
  if (field === 'contractId') return businessOptions.value.contracts.find(c => c.id === row[field])?.name || row[field] || '待补全';
  if (field === 'deptId') return deptName(row[field]);
  if (field === 'ownerId') return userName(row[field]);
  if (field === 'status') return row.type==='project' && row._deliveryStage ? row._deliveryStage : row[field] === 'active' ? '正常' : '归档';
  if (['budget', 'cost'].includes(field) && typeof row[field] === 'number')
    return `¥ ${row[field].toLocaleString()}`;
  return row[field] === '' ? '—' : row[field];
}

function excelCellValue(row: Resource, field: string): ExcelCellValue {
  if (!Object.hasOwn(row, field)) return null;
  const value = row[field];
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  return display(row, field);
}
let resourceRequest = 0;
async function loadResources() {
  const request = ++resourceRequest;
  loading.value = true;
  try {
    const result = await api.resources({
      type: type.value,
      ...(type.value === 'customer' ? {customerScope:'assigned'} : {}),
      q: query.value,
      businessFilters: JSON.stringify(effectiveBusinessFilters.value),
      deptId: department.value, includeChildren: includeChildren.value, size: listPageSize.value, page: page.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
    });
    if (request !== resourceRequest) return;
    rows.value = result.items;
    total.value = result.total;
    failure.value = '';
    if (route.query.customerTab && type.value === 'customer') { await nextTick(); restoreListScroll(pageRoot.value?.$el, customerListMemory.get(route.path)?.scroll); }
  } catch {
    if (request !== resourceRequest) return;
    rows.value = [];
    total.value = 0;
    failure.value = '加载失败，请检查服务连接或重新登录后重试。';
  } finally {
    if (request === resourceRequest) loading.value = false;
  }
}
async function refresh() {
  if (await loadContext()) {
    businessOptions.value = await requestClient.get('/rbac/resource-business-context');
    await loadResources();
  }
  else {
    rows.value = [];
    total.value = 0;
  }
}
async function remove(table: string, id: string, name: string) {
  try {
    await ElMessageBox.confirm(`确认删除“${name}”？`, '删除确认', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    });
    await api.remove(table, id);
    ElMessage.success('已删除');
    await refresh();
  } catch {
    /* cancellation or displayed API error */
  }
}
async function viewResource(row: Resource) {
  if (type.value === 'customer') { await customerPanel.value?.show(row.id); return; }
  try {
    selected.value = await api.resource(row.id);
    detailOpen.value = true;
  } catch {
    await loadResources();
  }
}
async function editResource(row?: Resource) {
  if (row && type.value === 'customer') { await customerPanel.value?.show(row.id, 'basic', true); return; }
  try {
    const fresh = row ? await api.resource(row.id) : undefined;
    resourceId.value = fresh?.id || '';
    writable.value = fresh
      ? fresh._access.writable.filter(f => !(type.value === 'customer' && ['ownerId','deptId'].includes(f)))
      : context.value?.createFields[type.value]?.writable || [];
    if (type.value === 'customer') writable.value = writable.value.filter(f => !['budget','cost'].includes(f));
    if (type.value === 'project') writable.value = writable.value.filter(f => !['status','phone','email'].includes(f));
    resourceValues.value = Object.fromEntries(
      writable.value.map((f) => [
        f,
        fresh?.[f] ?? (f === 'contacts' ? [] :
          (['budget', 'cost'].includes(f)
            ? 0
            : f === 'status'
              ? 'active'
              : f === 'deptId'
                ? context.value?.me.deptId
                : f === 'ownerId'
                  ? context.value?.me.id
                  : '')),
      ]),
    );
    if (!fresh && type.value === 'customer') {
      for (const [field, value] of Object.entries(category.value.filters)) {
        if (writable.value.includes(field)) resourceValues.value[field] = value;
      }
    }
    resourceSnapshot.value = JSON.stringify(resourceValues.value);
    resourceOpen.value = true;
  } catch {
    await loadResources();
  }
}
async function saveResource() {
  saving.value = true;
  try {
    await api.save(
      'resources',
      resourceId.value,
      resourceId.value
        ? resourceValues.value
        : { ...resourceValues.value, type: type.value },
    );
    resourceOpen.value = false;
    ElMessage.success(isOfficeDocument ? '文档记录已保存' : '资源已保存');
    await refresh();
    if (selected.value?.id === resourceId.value && detailOpen.value) await viewResource(selected.value);
  } catch {
    /* API errors are displayed globally */
  } finally {
    saving.value = false;
  }
}
async function exportResources() {
  try {
    const data = await api.export(type.value, query.value, { ...(type.value === 'customer' ? {customerScope:'assigned'} : {}), businessFilters:JSON.stringify(effectiveBusinessFilters.value), deptId: department.value, includeChildren: includeChildren.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value });
    const exportedColumns = (isOfficeDocument ? documentFields : Object.keys(specificLabels.value)).filter(
      (field) => data.some((row) => Object.hasOwn(row, field)),
    );
    const headers = exportedColumns.map(
      (field) => fieldLabels[field] || field,
    );
    const excelRows = data.map((row) =>
      exportedColumns.map((field) => excelCellValue(row, field)),
    );
    const resourceType = typeLabels[type.value] || '数据资源';
    downloadXlsx(resourceType, `数据资源-${resourceType}`, headers, excelRows);
    ElMessage.success(`已导出 ${data.length} 条有权导出的资源`);
  } catch {
    /* handled */
  }
}
watch([fixedType, categoryKey], ([value]) => {
  resourceRequest++;
  rows.value = [];
  total.value = 0;
  type.value = value || 'project';
  query.value = '';
  businessFilters.value = {};
  page.value = 1;
  resourceOpen.value = false;
  detailOpen.value = false;
  void refresh();
  if (value === 'customer') { listPath = route.path; restoreCustomerList(); }
});
async function openLinkedRecord() {
  if (route.meta.resourceType === 'customer' && customerPanel.value) {
    const returned = consumeCustomerReturn(route.path);
    if (returned) { restoreCustomerList(); await customerPanel.value.show(returned.id, returned.tab); await nextTick();restoreListScroll(pageRoot.value?.$el, customerListMemory.get(route.path)?.scroll);return; }
  }
  const id = route.query.recordId;
  if (typeof id !== 'string') return;
  if (route.meta.resourceType === 'customer') {
    restoreCustomerList(); await nextTick();
    await customerPanel.value?.show(id, typeof route.query.customerTab === 'string' ? route.query.customerTab : 'basic');
    return;
  }
  if (route.meta.resourceType !== type.value) return;
  detailOpen.value = false;
  selected.value = undefined;
  try {
    const record = await api.resource(id);
    if (route.query.recordId === id && record.type === type.value) { selected.value = record; detailOpen.value = true; }
  } catch { /* request client reports inaccessible records */ }
}
watch(() => route.query.recordId, () => { void openLinkedRecord(); });
onMounted(async () => { if (type.value === 'customer') restoreCustomerList(); await refresh(); await openLinkedRecord(); });
onActivated(async () => { await nextTick(); await openLinkedRecord(); });

const columnSort = ref('');
function onColumnSort(sort: ColumnSort | null) { columnSort.value = sort ? JSON.stringify(sort) : ''; page.value = 1; void loadResources(); }
const listPageSize = useListPageSize();
const { department, departments: departmentOptions, includeChildren } = useDepartmentFilter(computed(() => context.value?.depts ?? []));
const { draft: filterDraft, apply: applyFilters, reset: resetDraft } = useFilterDraft({ query, department, includeChildren, businessFilters });
function searchResources() { applyFilters(); page.value = 1; void loadResources(); }
function resetFilters() { businessFilters.value = {}; query.value = ''; department.value = ''; includeChildren.value = true; resetDraft(); page.value = 1; void loadResources(); }
</script>

<template>
  <RbacPage
    ref="pageRoot"
    :title="pageTitle"
    :description="pageDescription"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><CustomerReturnLink /><ElButton :icon="actionIcons.download" v-if="showExport" @click="exportResources">导出数据</ElButton
      ><ElButton :icon="actionIcons.add" v-if="canCreate" type="primary" @click="editResource()"
        >{{ isOfficeDocument ? '新增文档记录' : `新增${typeLabels[type]}` }}</ElButton
      ></template
    >
    <template v-if="context">

      <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" v-model:page="page" v-model:page-size="listPageSize" :remote-total="total" @page-change="loadResources" @size-change="loadResources" table-key="resources-1" remote-sort @column-sort="onColumnSort" :data="rows" v-loading="loading" row-key="id" stripe @filters-apply="searchResources" @filters-reset="resetFilters">
<template #filter-prefix><DepartmentFilter data-filter-key="deptId"  v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren" :departments="departmentOptions" />
<ElSelect data-filter-key="customerId" v-if="type === 'project'" v-model="filterDraft.businessFilters.customerId" placeholder="全部客户" aria-label="筛选客户" clearable filterable style="width:180px"><ElOption v-for="customer in businessOptions.customers" :key="customer.id" :label="customer.name" :value="customer.id" /></ElSelect>
<ElSelect data-filter-key="projectManagerId" v-if="type === 'project'" v-model="filterDraft.businessFilters.projectManagerId" placeholder="全部项目经理" aria-label="筛选项目经理" clearable filterable style="width:180px"><ElOption v-for="member in context.users" :key="member.id" :label="member.realName" :value="member.id" /></ElSelect>
<ElSelect data-filter-key="customerPhase" v-if="type === 'customer' && !category.filters.customerPhase" v-model="filterDraft.businessFilters.customerPhase" placeholder="全部客户阶段" aria-label="筛选客户阶段" clearable style="width:160px"><ElOption v-for="phase in ['潜在客户','合作客户','休眠客户','流失客户']" :key="phase" :label="phase" :value="phase" /></ElSelect>
<ElInput data-filter-key="customerLevel" :prefix-icon="actionIcons.search" v-if="type === 'customer' && !category.filters.customerLevel" v-model="filterDraft.businessFilters.customerLevel" placeholder="客户等级" aria-label="筛选客户等级（精确匹配）" clearable style="width:180px" @keyup.enter="searchResources" />
<ElSelect data-filter-key="type"
            v-if="!fixedType"
            v-model="type"
            style="width: 140px"
            aria-label="资源类型"
            @change="
              page = 1;
              loadResources();
            "
            ><ElOption
              v-for="(label, key) in typeLabels"
              :key="key"
              :label="label"
              :value="key" /></ElSelect
          >
<ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
            v-model="filterDraft.query"
            clearable
            placeholder="搜索名称、编号或关键词"
            style="width: 250px"
            @keyup.enter="searchResources"
          /></template>

        <ElTableColumn
          v-for="field in visibleColumns"
          :key="field" :prop="field" :filter-departments="field === 'deptId' ? context?.depts || [] : undefined" :filter-options="resourceFilterOptions(field)" :sort-labels="field === 'deptId' ? Object.fromEntries((context?.depts || []).map(d => [d.id,d.name])) : field === 'ownerId' ? Object.fromEntries((context?.users || []).map(u => [u.id,u.realName])) : field === 'status' ? {active:'正常',archived:'归档'} : undefined"
          :label="field === 'contacts' ? '客户联系人' : fieldLabels[field]"
          :min-width="['name', 'contacts'].includes(field) ? 220 : 145"
          :show-overflow-tooltip="field !== 'contacts'"
          ><template #default="{ row }"
            ><ElButton v-if="field === 'name' && fixedType" link type="primary" @click="viewResource(row as Resource)">{{display(row,field)}}</ElButton><CustomerContactSummary v-else-if="field === 'contacts' && Array.isArray(row.contacts)" :contacts="row.contacts" :customer-name="row.name" /><span v-else :class="{ muted: !Object.hasOwn(row, field) }">{{
              display(row, field)
            }}</span></template
          ></ElTableColumn
        >
        <ElTableColumn label="操作" fixed="right" width="250"
          ><template #default="{ row }"
            ><ElButton :icon="actionIcons.view"
              link
              type="primary"
              @click="viewResource(row as Resource)"
              >查看详情</ElButton
            ><ElButton :icon="actionIcons.edit"
              v-if="
                row._access.actions.includes('update') &&
                row._access.writable.length
              "
              link
              type="primary"
              @click="editResource(row as Resource)"
              >编辑</ElButton
            ><ElButton :icon="actionIcons.remove"
              v-if="row._access.actions.includes('delete')"
              link
              type="danger"
              @click="remove('resources', row.id, row.name || row.id)"
              >删除</ElButton
            ></template
          ></ElTableColumn
        >
        <template #empty
          ><ElEmpty description="当前范围内没有可见资源"
        /></template>
      </ListTable>

    </template>
    <template #dialogs>
      <CustomerDetailDrawer v-if="type === 'customer'" ref="customerPanel" @changed="loadResources" @leaving="rememberCustomerList" />
      <component :is="ElDialog"
        v-model="resourceOpen"
        :before-close="closeResource"
        :title="`${resourceId ? '编辑' : '新增'}${isOfficeDocument ? '历史文档记录' : typeLabels[type]}`"
        size="min(540px, 96vw)"
        width="min(800px,94vw)"
        top="5vh"
        :class="{ 'office-dialog': isOfficeDocument }"
        :close-on-click-modal="false"
        ><ElForm label-position="top" class="people-office-form"
          ><ElFormItem v-for="f in writable.filter(f => !isOfficeDocument || documentFields.includes(f))" :key="f" :label="fieldLabels[f]" :class="{ 'is-wide': ['name','notes','scope','contacts'].includes(f) }"
            ><CustomerContacts v-if="f === 'contacts'" v-model="resourceValues[f]" />
            <ElDatePicker v-else-if="['startDate','endDate','nextReviewDate'].includes(f)" v-model="resourceValues[f]" type="date" value-format="YYYY-MM-DD" />
            <ElSelect v-else-if="f === 'customerPhase'" v-model="resourceValues[f]" clearable><ElOption v-for="phase in ['潜在客户','合作客户','休眠客户','流失客户']" :key="phase" :label="phase" :value="phase" /></ElSelect>
            <ElSelect v-else-if="f === 'financePartnerId'" v-model="resourceValues[f]" filterable clearable><ElOption v-for="c in businessOptions.partners" :key="c.id" :label="c.name" :value="c.id" /></ElSelect>
            <ElSelect v-else-if="f === 'customerId'" v-model="resourceValues[f]" filterable clearable @change="resourceValues.contractId = ''"><ElOption v-for="c in businessOptions.customers" :key="c.id" :label="c.name" :value="c.id" /></ElSelect>
            <ElSelect v-else-if="f === 'contractId'" v-model="resourceValues[f]" filterable clearable><ElOption v-for="c in businessOptions.contracts.filter(c => c.customerId === resourceValues.customerId)" :key="c.id" :label="c.name" :value="c.id" /></ElSelect>
            <ElInputNumber
              v-else-if="['budget', 'cost'].includes(f)"
              v-model="resourceValues[f]"
              :min="0"
              :max="1e12" /><ElSelect
              v-else-if="f === 'status'"
              v-model="resourceValues[f]"
              ><ElOption label="正常" value="active" /><ElOption
                label="归档"
                value="archived" /></ElSelect
            ><DepartmentSelect v-else-if="f === 'deptId'" v-model="resourceValues[f]" :departments="context?.depts || []" /><ElSelect v-else-if="['ownerId','projectManagerId'].includes(f)" v-model="resourceValues[f]" filterable clearable placeholder="选择负责人"
              ><ElOption
                v-for="u in context?.users"
                :key="u.id"
                :label="u.realName"
                :value="u.id" /></ElSelect
            ><ElInput
              v-else
              v-model="resourceValues[f]"
              :type="['notes','scope'].includes(f) ? 'textarea' : 'text'"
              :rows="3"
              :maxlength="f === 'scope' ? 10000 : f === 'notes' ? 2000 : 200" /></ElFormItem></ElForm
        ><template #footer
          ><ElButton :disabled="saving" @click="closeResource()">取消</ElButton
          ><ElButton type="primary" :loading="saving" @click="saveResource"
            >{{ isOfficeDocument ? '保存' : '保存资源' }}</ElButton
          ></template
        ></component
      >
      <component :is="isOfficeDocument ? ElDialog : ElDrawer"
        read-only v-model="detailOpen"
        :title="isOfficeDocument ? '历史文档详情' : `${selected?.name || typeLabels[type]} · ${type === 'customer' ? '客户业务' : type === 'project' ? '项目办理' : '详情'}`"
        size="min(1120px, 96vw)"
        width="min(800px,94vw)"
        top="5vh"
        :class="{ 'office-dialog office-detail': isOfficeDocument }"
        ><template v-if="selected"
          ><component :is="['customer','project'].includes(type) ? BusinessHub : 'div'" :source="type" :record-id="selected.id" :basic-label="type === 'customer' ? '客户资料与联系人' : '项目资料'" @refresh="viewResource(selected)">
          <template #actions><CustomerOwnership v-if="type === 'customer'" :customer-id="selected.id" @changed="detailOpen = false; loadResources()" /><ElButton :icon="actionIcons.edit" v-if="selected._access.writable.length" @click="editResource(selected)">编辑{{typeLabels[type]}}资料</ElButton></template>
          <template #execution><ProjectExecution v-if="selected._execution" :execution="selected._execution" hide-actions /></template>
          <template #payments><ContractPayments v-if="selected._paymentContractId" :contract-id="selected._paymentContractId" /></template>
          <ElDescriptions :column="1" border
            ><ElDescriptionsItem v-if="!isOfficeDocument && !fixedType" label="资源编号">{{
              selected.id
            }}</ElDescriptionsItem
            ><ElDescriptionsItem
              v-for="(label, f) in Object.fromEntries(Object.entries(specificLabels).filter(([f]) => !isOfficeDocument || documentFields.includes(f)))"
              :key="f"
              :label="label"
              >{{ display(selected, f)
              }}<ElTag
                v-if="selected._access.fields[f] === 'mask'"
                type="warning"
                size="small"
                class="ml-2"
                >已脱敏</ElTag
              ></ElDescriptionsItem
            ></ElDescriptions
          >
          <template v-if="!isOfficeDocument && !fixedType"><h3 class="section-title">当前授权来源</h3>
          <ElTag v-for="s in selected._access.sources" :key="s" class="mr-2">{{
            s
          }}</ElTag>
          <h3 class="section-title">允许操作</h3>
          <span>{{
            selected._access.actions.map((a) => actionLabels[a]).join('、')
          }}</span></template></component></template>
          <template v-if="isOfficeDocument" #footer><ElButton @click="detailOpen = false">关闭</ElButton></template>
        </component
      >
    </template>
  </RbacPage>
</template>
