<script setup lang="ts">
import DepartmentSelect from '../business/DepartmentSelect.vue';
import {
  ElAlert,
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElDrawer,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElLoading,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import RbacPage from './RbacPage.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { Resource } from '#/api/rbac';
import { actionLabels, api, fieldLabels, resourceTypeLabels as typeLabels } from '#/api/rbac';
import { useRbacContext } from './useRbacContext';
import { downloadXlsx, type ExcelCellValue } from '../oa/xlsx';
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
const fixedType = computed(() => {
  const value = route.meta.resourceType;
  return typeof value === 'string' && ['project', 'customer', 'document'].includes(value) ? value : '';
});
const type = ref(fixedType.value || 'project');
const pageTitle = computed(() => fixedType.value ? `${typeLabels[fixedType.value]}台账` : '数据资源');
const pageDescription = computed(() => fixedType.value ? `维护权限范围内的${typeLabels[fixedType.value]}基础记录。` : '浏览、搜索和维护项目、客户与文档。');
const query = ref('');
const rows = ref<Resource[]>([]);
const total = ref(0);
const page = ref(1);
const resourceOpen = ref(false);
const detailOpen = ref(false);
const selected = ref<Resource>();
const resourceId = ref('');
const resourceValues = ref<Record<string, any>>({});
const writable = ref<string[]>([]);
const visibleColumns = computed(() =>
  Object.keys(fieldLabels).filter((f) =>
    rows.value.some((r) => Object.hasOwn(r, f)),
  ),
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
function display(row: Record<string, any>, field: string) {
  if (!Object.hasOwn(row, field)) return '无权查看';
  if (row[field] === '***') return '***';
  if (field === 'deptId') return deptName(row[field]);
  if (field === 'ownerId') return userName(row[field]);
  if (field === 'status') return row[field] === 'active' ? '正常' : '归档';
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
      q: query.value,
      page: page.value,
    });
    if (request !== resourceRequest) return;
    rows.value = result.items;
    total.value = result.total;
    failure.value = '';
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
  if (await loadContext()) await loadResources();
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
  try {
    selected.value = await api.resource(row.id);
    detailOpen.value = true;
  } catch {
    await loadResources();
  }
}
async function editResource(row?: Resource) {
  try {
    const fresh = row ? await api.resource(row.id) : undefined;
    resourceId.value = fresh?.id || '';
    writable.value = fresh
      ? fresh._access.writable
      : context.value?.createFields[type.value]?.writable || [];
    resourceValues.value = Object.fromEntries(
      writable.value.map((f) => [
        f,
        fresh?.[f] ??
          (['budget', 'cost'].includes(f)
            ? 0
            : f === 'status'
              ? 'active'
              : f === 'deptId'
                ? context.value?.me.deptId
                : f === 'ownerId'
                  ? context.value?.me.id
                  : ''),
      ]),
    );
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
    ElMessage.success('资源已保存');
    await refresh();
  } catch {
    /* API errors are displayed globally */
  } finally {
    saving.value = false;
  }
}
async function exportResources() {
  try {
    const data = await api.export(type.value, query.value);
    const exportedColumns = Object.keys(fieldLabels).filter(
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
watch(fixedType, (value) => {
  resourceRequest++;
  rows.value = [];
  total.value = 0;
  type.value = value || 'project';
  query.value = '';
  page.value = 1;
  resourceOpen.value = false;
  detailOpen.value = false;
  void refresh();
});
onMounted(refresh);
</script>

<template>
  <RbacPage
    :title="pageTitle"
    :description="pageDescription"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton v-if="showExport" @click="exportResources">导出数据</ElButton
      ><ElButton v-if="canCreate" type="primary" @click="editResource()"
        >新增{{ typeLabels[type] }}</ElButton
      ></template
    >
    <template v-if="context">
      <div class="toolbar">
        <div class="filters">
          <ElSelect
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
          ><ElInput
            v-model="query"
            clearable
            placeholder="搜索可见字段内容"
            style="width: 250px"
            @keyup.enter="
              page = 1;
              loadResources();
            "
            @clear="
              page = 1;
              loadResources();
            "
          /><ElButton
            @click="
              page = 1;
              loadResources();
            "
            >搜索</ElButton
          >
        </div>
      </div>
      <ElTable :data="rows" v-loading="loading" row-key="id" stripe>
        <ElTableColumn
          v-for="field in visibleColumns"
          :key="field"
          :label="fieldLabels[field]"
          :min-width="field === 'name' ? 220 : 145"
          show-overflow-tooltip
          ><template #default="{ row }"
            ><span :class="{ muted: !Object.hasOwn(row, field) }">{{
              display(row, field)
            }}</span></template
          ></ElTableColumn
        >
        <ElTableColumn label="操作" fixed="right" width="185"
          ><template #default="{ row }"
            ><ElButton
              link
              type="primary"
              @click="viewResource(row as Resource)"
              >详情</ElButton
            ><ElButton
              v-if="
                row._access.actions.includes('update') &&
                row._access.writable.length
              "
              link
              type="primary"
              @click="editResource(row as Resource)"
              >编辑</ElButton
            ><ElButton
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
      </ElTable>
      <div class="table-footer">
        <span>仅显示你有权访问的资源。</span
        ><ElPagination
          v-model:current-page="page"
          :total="total"
          :page-size="20"
          layout="total, prev, pager, next"
          @current-change="loadResources"
        />
      </div>
    </template>
    <template #dialogs>
      <ElDrawer
        v-model="resourceOpen"
        :title="resourceId ? '编辑资源' : `新增${typeLabels[type]}`"
        size="min(540px, 96vw)"
        ><ElAlert
          title="这里只展示你有权编辑的字段。"
          type="info"
          :closable="false"
          class="mb-4"
        /><ElForm label-position="top"
          ><ElFormItem v-for="f in writable" :key="f" :label="fieldLabels[f]"
            ><ElInputNumber
              v-if="['budget', 'cost'].includes(f)"
              v-model="resourceValues[f]"
              :min="0"
              :max="1e12" /><ElSelect
              v-else-if="f === 'status'"
              v-model="resourceValues[f]"
              ><ElOption label="正常" value="active" /><ElOption
                label="归档"
                value="archived" /></ElSelect
            ><DepartmentSelect v-else-if="f === 'deptId'" v-model="resourceValues[f]" :departments="context?.depts || []" /
            ><ElSelect v-else-if="f === 'ownerId'" v-model="resourceValues[f]"
              ><ElOption
                v-for="u in context?.users"
                :key="u.id"
                :label="u.realName"
                :value="u.id" /></ElSelect
            ><ElInput
              v-else
              v-model="resourceValues[f]"
              :type="f === 'notes' ? 'textarea' : 'text'"
              :maxlength="f === 'notes' ? 2000 : 200" /></ElFormItem></ElForm
        ><template #footer
          ><ElButton @click="resourceOpen = false">取消</ElButton
          ><ElButton type="primary" :loading="saving" @click="saveResource"
            >保存资源</ElButton
          ></template
        ></ElDrawer
      >
      <ElDrawer
        v-model="detailOpen"
        title="资源详情与访问权限"
        size="min(620px, 96vw)"
        ><template v-if="selected"
          ><ElDescriptions :column="1" border
            ><ElDescriptionsItem label="资源编号">{{
              selected.id
            }}</ElDescriptionsItem
            ><ElDescriptionsItem
              v-for="(label, f) in fieldLabels"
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
          <h3 class="section-title">当前授权来源</h3>
          <ElTag v-for="s in selected._access.sources" :key="s" class="mr-2">{{
            s
          }}</ElTag>
          <h3 class="section-title">允许操作</h3>
          <span>{{
            selected._access.actions.map((a) => actionLabels[a]).join('、')
          }}</span></template
        ></ElDrawer
      >
    </template>
  </RbacPage>
</template>
