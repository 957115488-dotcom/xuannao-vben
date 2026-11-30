<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElButton, ElForm, ElFormItem, ElInput, ElSelect, ElOption, ElTag, ElMessage, ElMessageBox } from 'element-plus';
import { hrApi, hrModules, type HrRow } from '#/api/hr';
import { oaApi, type OaContext } from '#/api/oa';
import { requestClient } from '#/api/request';
import type { ColumnSort } from '#/components/dense-table/context';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { downloadXlsx } from './xlsx';
import TrainingMaterials from './TrainingMaterials.vue';
import NoticeDepartmentSelect from './NoticeDepartmentSelect.vue';
import RbacPage from '../rbac/RbacPage.vue';
const columnFilters = ref<ColumnFilter[]>([]);
const rows = ref<HrRow[]>([]);
const context = ref<OaContext>();
const people = ref<{ id: string; name: string; department: string }[]>([]);
type NoticeDepartment = { id?: string; name: string; parentId: string; status: string };
type DepartmentNode = { value: string; label: string; disabled: boolean; children: DepartmentNode[] };
const departments = ref<NoticeDepartment[]>([]);
const departmentTree = computed<DepartmentNode[]>(() => {
  const available = new Set(people.value.map(person => person.department));
  const nodes = new Map<string, DepartmentNode>();
  for (const department of departments.value) {
    nodes.set(department.id || department.name, {
      value: department.id || department.name,
      label: department.name,
      disabled: department.status === 'inactive' || !available.has(department.id || department.name),
      children: [],
    });
  }
  // Preserve legacy employee departments missing from the organization directory.
  for (const name of available) {
    if (name && !nodes.has(name)) nodes.set(name, { value: name, label: context.value?.depts.find(d => d.id === name)?.name || name, disabled: false, children: [] });
  }
  const parents = new Map(departments.value.map(department => [department.id || department.name, department.parentId]));
  const roots: DepartmentNode[] = [];
  for (const [name, node] of nodes) {
    const parent = parents.get(name);
    const visited = new Set([name]);
    let ancestor = parent;
    while (ancestor && !visited.has(ancestor)) { visited.add(ancestor); ancestor = parents.get(ancestor); }
    if (parent && nodes.has(parent) && !ancestor) nodes.get(parent)!.children.push(node);
    else roots.push(node);
  }
  return roots;
});
const categories = hrModules.notice!.fields.category!.options!;
const audienceLabels: Record<string, string> = { all: '全体在职员工', departments: '指定部门', employees: '指定员工' };
const columnSort = ref('');
function sortColumns(sort: ColumnSort | null) { columnSort.value = sort ? JSON.stringify(sort) : ''; page.value = 1; void refresh(); }
const route=useRoute();
const total = ref(0), page = ref(1), query = ref(String(route.query.q||'')), status = ref('');
const loading = ref(false), saving = ref(false), open = ref(false), failure = ref('');
const editing = ref<HrRow>();
const attachmentEditor = ref<InstanceType<typeof TrainingMaterials>>();
const editorKey = ref(0);
const canEditAttachments = computed(() => editing.value?.officeDocumentId ? false : editing.value ? editing.value._access.writable.includes('materials') : !!context.value?.create.oa_notice?.writable.includes('materials'));
function noticeFiles(row?: HrRow) {
  try { return JSON.parse(row?.materials || '[]') as { id: string; name: string; size: number; mimeType: string }[]; } catch { return []; }
}
const form = ref({ name: '', category: '', audienceType: '', audienceIds: [] as string[], content: '' });
const required = ['name', 'category', 'content', 'audienceType', 'audienceIds'];
const canCreate = computed(() => context.value?.create.oa_notice?.allowed && required.every(k => context.value?.create.oa_notice?.writable.includes(k)));
const canEdit = (r: HrRow) => r.status === 'draft' && required.every(k => r._access.writable.includes(k));
async function exportRows() {
  const data = await hrApi.export('notice', { q: query.value, status: status.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value });
  const fields = hrModules.notice!.fields;
  const keys = Object.keys(fields).filter(key => key !== 'ownerId' && data.some(row => Object.hasOwn(row, key)));
  downloadXlsx('通知管理', '通知记录', keys.map(key => fields[key]!.label), data.map(row => keys.map(key => String(row[key] ?? ''))));
}
function targets(row: HrRow) {
  if (row._access.fields.audienceIds !== 'full') return '无权查看';
  if (row.audienceType === 'all') return '全体在职员工';
  try { return JSON.parse(row.audienceIds || '[]').map((id: string) => row.audienceType === 'departments' ? context.value?.depts.find(d => d.id === id)?.name || id : people.value.find(p => p.id === id)?.name || id).join('、') || '待选择'; } catch { return '待选择'; }
}
async function refresh() {
  loading.value = true; failure.value = '';
  try {
    context.value = await oaApi.context();
    const result = await hrApi.list('notice', { size: listPageSize.value, page: page.value, q: query.value, status: status.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value });
    rows.value = result.items; total.value = result.total;
    if (context.value.create.oa_notice?.allowed || rows.value.some(r => r._access.writable.length)) {
      const options = await requestClient.get<{ items: typeof people.value; departments: NoticeDepartment[] }>('/oa/hr/notice/options');
      people.value = options.items;
      departments.value = options.departments;
    }
  } catch { failure.value = '加载失败，请刷新重试。'; } finally { loading.value = false; }
}
function edit(row?: HrRow) {
  editing.value = row;
  editorKey.value++;
  let ids: string[] = [];
  try { ids = JSON.parse(row?.audienceIds || '[]'); } catch { /* Legacy draft needs recipients. */ }
  if (row?.audienceType === 'departments') ids = ids.map(id => context.value?.depts.find(d => d.name === id)?.id || id);
  form.value = { name: row?.name || '', category: row?.category || '', audienceType: row?.audienceType || '', audienceIds: ids, content: row?.content || '' };
  open.value = true;
}
async function save() {
  if (saving.value) return;
  if (![form.value.name, form.value.category, form.value.content, form.value.audienceType].every(v => v.trim())) { ElMessage.warning('请填写标题、分类、接收群体和内容'); return; }
  if (form.value.audienceType !== 'all' && !form.value.audienceIds.length) { ElMessage.warning('请选择接收对象'); return; }
  saving.value = true;
  try {
    const materials = canEditAttachments.value ? await attachmentEditor.value?.payload() : undefined;
    await hrApi.save('notice', editing.value?.id || '', { ...form.value, ...(materials ? { materials } : {}), audienceIds: JSON.stringify(form.value.audienceType === 'all' ? [] : form.value.audienceIds) });
    attachmentEditor.value?.markSaved();
    open.value = false; ElMessage.success('草稿已保存，尚未推送'); await refresh();
  } finally { saving.value = false; }
}
async function push(row: HrRow) {
  if (saving.value) return;
  try { await ElMessageBox.confirm(`将“${row.name}”推送给${targets(row)}？推送后不可编辑。`, '推送通知', { confirmButtonText: '确认推送', cancelButtonText: '取消', type: 'warning' }); } catch { return; }
  saving.value = true;
  try { const result = await requestClient.post<{count: number}>(`/oa/hr/notice/${row.id}/push`, {}); ElMessage.success(`已推送给 ${result.count} 位员工`); await refresh(); } finally { saving.value = false; }
}
async function archive(row: HrRow) {
  const label = row.status === 'draft' ? '作废草稿' : '归档通知';
  try { await ElMessageBox.confirm(row.status === 'draft' ? '作废后保留草稿记录，不能再编辑或推送。' : '归档后保留历史通知及已有接收记录。', label, {confirmButtonText:label,cancelButtonText:'返回',type:'warning'}); } catch { return; }
  saving.value=true;
  try { await requestClient.post(`/oa/hr/notice/${row.id}/archive`,{expectedStatus:row.status});ElMessage.success('已归档');await refresh(); } finally {saving.value=false;}
}
onMounted(refresh);
watch(()=>route.query.q,value=>{query.value=String(value||'');page.value=1;void refresh();});
const listPageSize = useListPageSize();
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ query, status });
</script>
<template>
  <RbacPage title="通知管理" description="先保存草稿，确认接收群体后再推送通知。" :loading="loading" :error="failure" @refresh="refresh">
    <template #actions><ElButton :icon="actionIcons.download" v-if="rows.some(row => row._access.canExport)" @click="exportRows">导出数据</ElButton><ElButton :icon="actionIcons.add" v-if="canCreate" type="primary" @click="edit()">新增通知消息</ElButton></template>

    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" v-model:page="page" v-model:page-size="listPageSize" :remote-total="total" @page-change="refresh" @size-change="refresh" v-loading="loading" :data="rows" remote-sort border @column-sort="sortColumns" @filters-apply="applyFilterDraft(); page = 1; refresh()" @filters-reset="query = ''; status = ''; page = 1; refresh(); resetFilterDraft()">
<template #filter-prefix><ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search" v-model="filterDraft.query" placeholder="搜索通知" clearable @keyup.enter="applyFilterDraft(); page = 1; refresh()" />
<ElSelect data-filter-key="status" v-model="filterDraft.status" placeholder="全部状态" clearable ><ElOption v-for="(label, value) in hrModules.notice!.statusOptions" :key="value" :value="value" :label="label" /></ElSelect></template>

      <ElTableColumn prop="name" sortable="custom" label="通知标题" min-width="180" show-overflow-tooltip />
      <ElTableColumn prop="category" :filter-labels="categories" sortable="custom" label="通知分类" width="120" />
      <ElTableColumn :filter-keys="['documentEdition','acknowledgementRequired']" label="制度版本 / 要求" width="150"><template #default="{row}"><span v-if="row.officeDocumentId">{{row.documentEdition}} · {{row.acknowledgementRequired?'需要签收':'仅通知'}}</span><span v-else>—</span></template></ElTableColumn>
      <ElTableColumn prop="audienceType" :sort-labels="audienceLabels" label="接收群体" width="140"><template #default="{ row }">{{ audienceLabels[row.audienceType] || '待选择' }}</template></ElTableColumn>
      <ElTableColumn prop="audienceIds" label="接收对象" min-width="180" show-overflow-tooltip><template #default="{ row }">{{ targets(row as HrRow) }}</template></ElTableColumn>
      <ElTableColumn prop="content" label="通知内容" min-width="240" show-overflow-tooltip />
      <ElTableColumn :filter-keys="['materials']" label="附件" min-width="220"><template #default="{ row }">
        <TrainingMaterials v-if="row._access.fields.materials === 'full'" :initial="noticeFiles(row as HrRow)" :editable="false" :busy="false" :preview-count="1" compact title="通知附件" :download-base="'/oa/notice/' + row.id + '/materials'" />
        <span v-else>无权查看</span>
      </template></ElTableColumn>
      <ElTableColumn prop="publishAt" sortable="custom" label="推送时间" width="180"><template #default="{ row }">{{ row._access.fields.publishAt === 'full' && row.publishAt ? new Date(row.publishAt).toLocaleString('zh-CN', { hour12: false }) : '—' }}</template></ElTableColumn>
      <ElTableColumn prop="status" :sort-labels="hrModules.notice!.statusOptions" label="状态" width="100"><template #default="{ row }"><ElTag :type="row.status === 'published' ? 'success' : 'info'">{{ hrModules.notice!.statusOptions[row.status] || '无权查看' }}</ElTag></template></ElTableColumn>
      <ElTableColumn label="操作" width="220" fixed="right"><template #default="{ row }">
        <ElButton :icon="actionIcons.edit" v-if="canEdit(row as HrRow)" link type="primary" @click="edit(row as HrRow)">编辑</ElButton>
        <ElButton v-if="row.status === 'draft' && row._access.writable.includes('status')" :disabled="saving" link type="success" @click="push(row as HrRow)">推送</ElButton>
        <ElButton v-if="['draft','published'].includes(row.status) && row._access.writable.includes('status')" :disabled="saving" link type="danger" @click="archive(row as HrRow)">{{ row.status === 'draft' ? '作废草稿' : '归档通知' }}</ElButton>
      </template></ElTableColumn>
    </ListTable>

    <ElDialog destroy-on-close v-model="open" :title="editing ? '编辑通知消息' : '新增通知消息'" width="min(880px, 94vw)" top="5vh" class="notice-editor" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
      <ElForm label-position="top" class="notice-form" @submit.prevent="save">
        <ElFormItem label="通知标题" required class="span-two"><ElInput v-model="form.name" maxlength="200" show-word-limit /></ElFormItem>
        <ElFormItem label="通知分类" required><ElSelect v-model="form.category" filterable><ElOption v-for="(label, value) in categories" :key="value" :label="label" :value="value" /><ElOption v-if="form.category && !categories[form.category]" :value="form.category" :label="form.category" /></ElSelect></ElFormItem>
        <ElFormItem label="接收群体" required :class="form.audienceType && form.audienceType !== 'all' ? '' : 'wide'"><ElSelect v-model="form.audienceType" placeholder="请选择接收群体" @change="form.audienceIds = []"><ElOption v-for="(label, value) in audienceLabels" :key="value" :label="label" :value="value" /></ElSelect></ElFormItem>
        <ElFormItem v-if="form.audienceType && form.audienceType !== 'all'" label="接收对象" required class="span-two">
          <NoticeDepartmentSelect v-if="form.audienceType === 'departments'" v-model="form.audienceIds" :data="departmentTree" />
          <ElSelect v-else v-model="form.audienceIds" multiple filterable collapse-tags collapse-tags-tooltip :max-collapse-tags="3" placeholder="选择接收员工">
            <ElOption v-for="person in people" :key="person.id" :label="`${person.name} · ${person.department}`" :value="person.id" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="通知内容" required class="wide"><ElInput v-model="form.content" type="textarea" :rows="3" resize="none" maxlength="2000" show-word-limit /></ElFormItem>
        <ElFormItem class="wide notice-attachments">
          <TrainingMaterials v-if="open" :key="editorKey" ref="attachmentEditor" :initial="noticeFiles(editing)"
            :editable="canEditAttachments" :busy="saving" title="通知附件" inline upload-base="/oa/notice-material-uploads"
            :download-base="editing ? '/oa/notice/' + editing.id + '/materials' : undefined" />
        </ElFormItem>

      </ElForm>
      <template #footer><div class="notice-footer"><span class="notice-tip">保存后为草稿，需手动推送</span><div><ElButton :disabled="saving" @click="open = false">取消</ElButton><ElButton :icon="actionIcons.save" type="primary" :loading="saving" @click="save">保存草稿</ElButton></div></div></template>
    </ElDialog>
  </RbacPage>
</template>
<style scoped>
.notice-filters { display: flex; gap: 12px; margin-bottom: 16px; }
.notice-filters .el-input { width: 260px; }
.notice-filters .el-select { width: 160px; }
.el-pagination { margin-top: 16px; }
.notice-form { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 16px; }
.notice-form .span-two { grid-column: span 2; }
.notice-form .wide { grid-column: 1 / -1; }
.notice-form .el-form-item { margin-bottom: 10px; }
.notice-form :deep(.el-form-item__label) { margin-bottom: 4px; }
.notice-tip { margin: 0; font-size: 12px; color: var(--el-text-color-secondary); }
:global(.notice-editor) { display: flex; flex-direction: column; max-height: 90vh; margin-bottom: 0; }
:global(.notice-editor .el-dialog__body) { min-height: 0; overflow-y: auto; padding: 8px 20px; }
:global(.notice-editor .el-dialog__footer) { flex-shrink: 0; padding: 10px 20px; }
.notice-attachments { margin-top: 2px; }
.notice-attachments :deep(.el-form-item__content) { min-width: 0; }
.notice-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
:global(.notice-editor .el-dialog__footer) { border-top: 1px solid var(--el-border-color-lighter); padding-top: 14px; }
@media (max-width: 640px) {
  .notice-form { grid-template-columns: minmax(0, 1fr); }
  .notice-form .span-two { grid-column: auto; }
  .notice-footer .notice-tip { max-width: 140px; text-align: left; }
}
</style>
