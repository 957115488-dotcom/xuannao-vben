<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElButton, ElForm, ElFormItem, ElInput, ElSelect, ElOption, ElTag, ElMessage, ElMessageBox, ElTimeline, ElTimelineItem } from 'element-plus';
import { api as rbacApi } from '#/api/rbac';
import { oaApi, type OaContext } from '#/api/oa';
import { hrApi, type HrRow } from '#/api/hr';
import { requestClient } from '#/api/request';
import type { ColumnSort } from '#/components/dense-table/context';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import RbacPage from '../rbac/RbacPage.vue';
import TrainingMaterials from './TrainingMaterials.vue';
import { downloadXlsx } from './xlsx';
const columnFilters = ref<ColumnFilter[]>([]);

type ServiceRow = HrRow & { _revision: number; _workflow: { canEdit: boolean; canCancel: boolean; canAccept: boolean; canReject: boolean; canComplete: boolean; canUploadResult: boolean } };
type Handler = { id: string; name: string; department: string };
type Mode = 'create' | 'edit' | 'detail' | 'accept' | 'reject' | 'complete';
const route = useRoute();
const context = ref<OaContext>();
const rows = ref<ServiceRow[]>([]), total = ref(0), page = ref(1), query = ref(''), status = ref(''), columnSort = ref('');
const loading = ref(false), saving = ref(false), failure = ref(''), dialogOpen = ref(false), mode = ref<Mode>('detail'), editorKey = ref(0);
const selected = ref<ServiceRow>();
const peopleOptions = ref<string[]>([]);
const types = ref<string[]>([]), handlers = ref<Handler[]>([]);
const fileEditor = ref<InstanceType<typeof TrainingMaterials>>();
const form = ref({ name: '', requestType: '', content: '', handlerId: '', result: '' });
const labels: Record<string, string> = { pending: '待处理', processing: '处理中', completed: '已完成', rejected: '已驳回', cancelled: '已撤回' };
const modeLabels: Record<Mode, string> = { create: '提交申请', edit: '修改申请', detail: '申请详情', accept: '受理申请', reject: '驳回申请', complete: '完成办理' };
const applicationMode = computed(() => ['create', 'edit'].includes(mode.value));
const outcomeMode = computed(() => ['reject', 'complete'].includes(mode.value));
const canCreate = computed(() => context.value?.create.oa_self_service?.allowed && ['name', 'requestType', 'content'].every(f => context.value?.create.oa_self_service?.writable.includes(f)));
const editableFiles = computed(() => applicationMode.value ? (selected.value ? selected.value._access.writable.includes('materials') : !!context.value?.create.oa_self_service?.writable.includes('materials')) : !!selected.value?._workflow.canUploadResult);
function display(row: HrRow, key: string) { return row._access.fields[key] === 'hidden' ? '无权查看' : row[key] || '—'; }
function date(value: string) { return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'; }
function files(row: HrRow | undefined, field = 'materials') {
  try { return JSON.parse(row?.[field] || '[]') as { id: string; name: string; size: number; mimeType: string }[]; } catch { return []; }
}
const history = computed(() => {
  try { return JSON.parse(selected.value?.history || '[]') as { action: string; time: string; name: string; note: string }[]; } catch { return []; }
});
async function refresh() {
  loading.value = true; failure.value = '';
  try {
    const [oaContext, filterOptions, userContext] = await Promise.all([oaApi.context(),requestClient.get<{types:string[]}>('/oa/hr/self-service/options'),rbacApi.context()]);
    context.value = oaContext;
    types.value = filterOptions.types;
    peopleOptions.value = [...new Set(userContext.users.map(u => u.realName))];
    const data = await hrApi.list('self-service', { size: listPageSize.value, page: page.value, q: query.value, status: status.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value });
    rows.value = data.items as ServiceRow[]; total.value = data.total;
  } catch { failure.value = '加载失败，请刷新重试。'; } finally { loading.value = false; }
}
async function show(next: Mode, row?: HrRow) {
  if (saving.value) return;
  try {
    const current = row ? await requestClient.get<ServiceRow>(`/oa/hr/self-service/${row.id}`) : undefined;
    const options = await requestClient.get<{ types: string[]; handlers: Handler[] }>('/oa/hr/self-service/options');
    types.value = options.types;
    handlers.value = ['edit', 'accept'].includes(next) && current ? (await requestClient.get<{ items: Handler[] }>(`/oa/hr/self-service/${current.id}/handlers`)).items : options.handlers;
    selected.value = current;
    mode.value = next;
    form.value = { name: current?.name || '', requestType: current?.requestType || '', content: current?.content || '', handlerId: current?.handlerId || '', result: '' };
    if (next === 'accept' && !form.value.handlerId && handlers.value.some(h => h.id === context.value?.me.id)) form.value.handlerId = context.value!.me.id;
    editorKey.value++; dialogOpen.value = true;
  } catch { /* The request client displays errors. */ }
}
async function save() {
  if (saving.value) return;
  if (applicationMode.value && (![form.value.name, form.value.requestType, form.value.content].every(v => v.trim()))) return void ElMessage.warning('请填写申请标题、类型和内容');
  if (outcomeMode.value && !form.value.result.trim()) return void ElMessage.warning(mode.value === 'reject' ? '请填写驳回原因' : '请填写办理结果');
  if (mode.value === 'accept' && !form.value.handlerId) return void ElMessage.warning('请选择处理人');
  saving.value = true;
  try {
    const materialPayload = editableFiles.value ? await fileEditor.value?.payload() : undefined;
    if (applicationMode.value) {
      await hrApi.save('self-service', selected.value?.id || '', {
        name: form.value.name, requestType: form.value.requestType, content: form.value.content, handlerId: form.value.handlerId,
        ...(selected.value ? { revision: selected.value._revision } : {}), ...(materialPayload ? { materials: materialPayload } : {}),
      });
    } else {
      await requestClient.post(`/oa/hr/self-service/${selected.value!.id}/${mode.value}`, {
        revision: selected.value!._revision,
        ...(mode.value === 'accept' ? { handlerId: form.value.handlerId } : { result: form.value.result, ...(materialPayload ? { resultMaterials: materialPayload } : {}) }),
      });
    }
    fileEditor.value?.markSaved(); dialogOpen.value = false;
    ElMessage.success(`${modeLabels[mode.value]}成功`); await refresh();
  } catch { /* Keep the form and staged files available for retry. */ } finally { saving.value = false; }
}
async function cancel(row: ServiceRow) {
  try { await ElMessageBox.confirm('确认撤回此申请？撤回后将停止办理。', '撤回申请', { type: 'warning', confirmButtonText: '确认撤回', cancelButtonText: '返回' }); } catch { return; }
  saving.value = true;
  try { await requestClient.post(`/oa/hr/self-service/${row.id}/cancel`, { revision: row._revision }); ElMessage.success('申请已撤回'); await refresh(); } catch { /* Server rejects stale state. */ } finally { saving.value = false; }
}
async function exportRows() {
  const data = await hrApi.export('self-service', { q: query.value, status: status.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value });
  const keys = ['name', 'applicant', 'requestType', 'status', 'handler', 'submittedAt', 'handledAt', 'result'].filter(k => data.some(row => Object.hasOwn(row, k)));
  const titles: Record<string, string> = { name: '申请标题', applicant: '申请人', requestType: '申请类型', status: '状态', handler: '处理人', submittedAt: '提交时间', handledAt: '办理时间', result: '办理结果' };
  downloadXlsx('人事服务申请', '申请记录', keys.map(k => titles[k]!), data.map(row => keys.map(k => k === 'status' ? labels[row[k]] || row[k] : String(row[k] || ''))));
}
function sortColumns(sort: ColumnSort | null) { columnSort.value = sort ? JSON.stringify(sort) : ''; page.value = 1; void refresh(); }
async function openLinked(value: unknown) { if (typeof value === 'string' && value) await show('detail', { id: value } as HrRow); }
onMounted(async () => { await refresh(); await openLinked(route.query.serviceId); });
watch(() => route.query.serviceId, openLinked);
const listPageSize = useListPageSize();
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ query, status });
</script>

<template>
  <RbacPage title="人事服务申请" description="提交证明、信息变更和咨询申请，查看办理进度与结果。" :loading="loading" :error="failure" @refresh="refresh">
    <template #actions><ElButton :icon="actionIcons.download" v-if="rows.some(row => row._access.canExport)" @click="exportRows">导出</ElButton><ElButton :icon="actionIcons.add" v-if="canCreate" type="primary" @click="show('create')">新增申请</ElButton></template>

    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" v-model:page="page" v-model:page-size="listPageSize" :remote-total="total" @page-change="refresh" @size-change="refresh" :data="rows" v-loading="loading" border remote-sort @column-sort="sortColumns" @filters-apply="applyFilterDraft(); page = 1; refresh()" @filters-reset="query = ''; status = ''; page = 1; refresh(); resetFilterDraft()">
<template #filter-prefix><ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search" v-model="filterDraft.query" clearable placeholder="搜索申请标题、内容或申请人" @keyup.enter="applyFilterDraft(); page = 1; refresh()" />
<ElSelect data-filter-key="status" v-model="filterDraft.status" clearable placeholder="全部状态" ><ElOption v-for="(label, key) in labels" :key="key" :value="key" :label="label" /></ElSelect></template>

      <ElTableColumn prop="name" label="申请标题" min-width="200" show-overflow-tooltip />
      <ElTableColumn prop="applicant" :filter-options="peopleOptions" filter-kind="select" label="申请人" width="110" />
      <ElTableColumn prop="requestType" :filter-options="types" filter-kind="select" label="申请类型" width="120" />
      <ElTableColumn prop="status" label="办理状态" :sort-labels="labels" width="110"><template #default="{ row }"><ElTag :type="row.status === 'completed' ? 'success' : row.status === 'rejected' ? 'danger' : row.status === 'processing' ? 'warning' : 'info'">{{ labels[row.status] || '—' }}</ElTag></template></ElTableColumn>
      <ElTableColumn prop="handler" :filter-options="peopleOptions" filter-kind="select" label="处理人" width="110"><template #default="{ row }">{{ row.handler || '待分配' }}</template></ElTableColumn>
      <ElTableColumn prop="submittedAt" label="提交时间" width="180"><template #default="{ row }">{{ date(row.submittedAt) }}</template></ElTableColumn>
      <ElTableColumn prop="result" label="办理结果" min-width="180" show-overflow-tooltip />
      <ElTableColumn label="操作" fixed="right" width="220"><template #default="{ row }">
        <ElButton :icon="actionIcons.view" link type="primary" @click="show('detail', row as HrRow)">查看详情</ElButton>
        <ElButton :icon="actionIcons.edit" v-if="row._workflow.canEdit" link type="primary" :disabled="saving" @click="show('edit', row as HrRow)">编辑</ElButton>
        <ElButton v-if="row._workflow.canCancel" link :disabled="saving" @click="cancel(row as ServiceRow)">撤回</ElButton>
        <ElButton v-if="row._workflow.canAccept" link type="primary" :disabled="saving" @click="show('accept', row as HrRow)">受理</ElButton>
        <ElButton v-if="row._workflow.canComplete" link type="success" :disabled="saving" @click="show('complete', row as HrRow)">完成</ElButton>
        <ElButton v-if="row._workflow.canReject" link type="danger" :disabled="saving" @click="show('reject', row as HrRow)">驳回</ElButton>
      </template></ElTableColumn>
    </ListTable>

    <template #dialogs>
      <ElDialog :read-only="mode === 'detail' && !saving" v-model="dialogOpen" :title="modeLabels[mode]" width="min(880px, 94vw)" top="5vh" class="service-dialog" destroy-on-close :close-on-press-escape="!saving" :show-close="!saving">
        <ElForm v-if="applicationMode" label-position="top" class="service-form" :disabled="saving" @submit.prevent="save">
          <ElFormItem label="申请标题" required class="span-two"><ElInput v-model="form.name" maxlength="200" show-word-limit /></ElFormItem>
          <ElFormItem label="申请类型" required><ElSelect v-model="form.requestType" placeholder="请选择类型"><ElOption v-for="name in types" :key="name" :value="name" :label="name" /></ElSelect></ElFormItem>
          <ElFormItem label="处理人" class="wide"><ElSelect v-model="form.handlerId" clearable filterable placeholder="可指定处理人，留空则进入待办池"><ElOption v-for="person in handlers" :key="person.id" :value="person.id" :label="person.name" /></ElSelect></ElFormItem>
          <ElFormItem label="申请内容" required class="wide"><ElInput v-model="form.content" type="textarea" :rows="4" maxlength="2000" resize="none" show-word-limit placeholder="请说明申请用途、具体要求及期望办理时间" /></ElFormItem>
          <div class="wide"><TrainingMaterials v-if="dialogOpen" :key="editorKey" ref="fileEditor" :initial="files(selected)" :editable="editableFiles" :busy="saving" inline title="申请附件" upload-base="/oa/self-service-uploads" :download-base="selected ? '/oa/hr/self-service/' + selected.id + '/materials' : undefined" /></div>
          <p class="wide service-tip">提交时间由系统记录。待处理时可修改或撤回，受理后由处理人办理。</p>
        </ElForm>
        <div v-else-if="selected" class="service-detail">
          <div class="service-summary"><strong>{{ display(selected, 'name') }}</strong><ElTag>{{ labels[selected.status] }}</ElTag></div>
          <div class="service-meta"><span>申请人：{{ display(selected, 'applicant') }}</span><span>类型：{{ display(selected, 'requestType') }}</span><span>提交：{{ date(selected.submittedAt) }}</span><span>处理人：{{ selected.handler || '待分配' }}</span></div>
          <p class="service-content">{{ display(selected, 'content') }}</p>
          <TrainingMaterials v-if="selected._access.fields.materials === 'full' && files(selected).length" :key="selected.id + '-application'" :initial="files(selected)" :editable="false" :busy="saving" inline title="申请附件" :download-base="'/oa/hr/self-service/' + selected.id + '/materials'" />
          <ElForm v-if="mode !== 'detail'" label-position="top" class="service-action" @submit.prevent="save">
            <ElFormItem v-if="mode === 'accept'" label="处理人" required><ElSelect v-model="form.handlerId" filterable><ElOption v-for="person in handlers" :key="person.id" :value="person.id" :label="person.name" /></ElSelect></ElFormItem>
            <template v-if="outcomeMode">
              <ElFormItem :label="mode === 'reject' ? '驳回原因' : '办理结果'" required><ElInput v-model="form.result" type="textarea" :rows="3" maxlength="2000" resize="none" show-word-limit /></ElFormItem>
              <TrainingMaterials v-if="dialogOpen" :key="editorKey" ref="fileEditor" :initial="files(selected, 'resultMaterials')" :editable="editableFiles" :busy="saving" inline title="结果附件" upload-base="/oa/self-service-uploads" :download-base="'/oa/hr/self-service/' + selected.id + '/resultMaterials'" />
            </template>
          </ElForm>
          <template v-else>
            <div v-if="selected.result" class="service-result"><strong>办理结果</strong><p>{{ display(selected, 'result') }}</p><span>{{ date(selected.handledAt) }}</span></div>
            <TrainingMaterials v-if="selected._access.fields.resultMaterials === 'full' && files(selected, 'resultMaterials').length" :key="selected.id + '-result'" :initial="files(selected, 'resultMaterials')" :editable="false" :busy="false" inline title="结果附件" :download-base="'/oa/hr/self-service/' + selected.id + '/resultMaterials'" />
            <ElTimeline v-if="history.length" class="service-history"><ElTimelineItem v-for="(event, index) in history" :key="index" :timestamp="date(event.time)">{{ event.name }} · {{ event.action }}<p v-if="event.note">{{ event.note }}</p></ElTimelineItem></ElTimeline>
          </template>
        </div>
        <template #footer><ElButton :disabled="saving" @click="dialogOpen = false">{{ mode === 'detail' ? '关闭' : '取消' }}</ElButton><ElButton v-if="mode !== 'detail'" :type="mode === 'reject' ? 'danger' : 'primary'" :loading="saving" @click="save">{{ modeLabels[mode] }}</ElButton></template>
      </ElDialog>
    </template>
  </RbacPage>
</template>

<style scoped>
.service-toolbar { display: flex; gap: 12px; margin-bottom: 16px; }
.service-toolbar .el-input { width: 300px; }
.service-toolbar .el-select { width: 160px; }
.el-pagination { margin-top: 16px; }
.service-form { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 16px; }
.service-form .span-two { grid-column: span 2; }
.service-form .wide { grid-column: 1 / -1; }
.service-form .el-form-item { margin-bottom: 12px; }
.service-tip { margin: 12px 0 0; color: var(--el-text-color-secondary); font-size: 12px; }
.service-summary { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.service-summary strong { font-size: 16px; }
.service-meta { display: flex; flex-wrap: wrap; gap: 8px 20px; color: var(--el-text-color-secondary); font-size: 12px; }
.service-content { white-space: pre-wrap; overflow-wrap: anywhere; margin: 16px 0; }
.service-action, .service-result { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--el-border-color-lighter); }
.service-result p, .service-history p { white-space: pre-wrap; overflow-wrap: anywhere; margin: 8px 0; }
.service-result span { color: var(--el-text-color-secondary); font-size: 12px; }
.service-history { margin: 20px 0 0; }
:global(.service-dialog) { display: flex; flex-direction: column; max-height: 90vh; margin-bottom: 0; }
:global(.service-dialog .el-dialog__body) { min-height: 0; overflow-y: auto; padding: 8px 20px; }
:global(.service-dialog .el-dialog__footer) { flex-shrink: 0; padding: 12px 20px; border-top: 1px solid var(--el-border-color-lighter); }
@media (max-width: 640px) { .service-form { grid-template-columns: 1fr; } .service-form .span-two { grid-column: auto; } }
</style>
