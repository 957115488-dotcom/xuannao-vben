<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import type { ColumnSort } from '#/components/dense-table/context';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, onActivated, onMounted, ref } from 'vue';
import {
  ElAlert,
  ElButton,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElTag,
} from 'element-plus';
import { hrApi, type HrRow } from '#/api/hr';
import { requestClient } from '#/api/request';
import RbacPage from '../rbac/RbacPage.vue';
import { downloadXlsx } from './xlsx';
const columnFilters = ref<ColumnFilter[]>([]);
type Metric = { name: string; target: string; weight: number; score: null };
const labels: Record<string, string> = {
  draft: '草稿',
  active: '已启用',
  inactive: '已停用',
};
const rows = ref<HrRow[]>([]),
  total = ref(0),
  page = ref(1),
  query = ref(''),
  status = ref(''),
  position = ref('');
const positions = ref<string[]>([]),
  canCreate = ref(false),
  loading = ref(false),
  saving = ref(false),
  exporting = ref(false),
  failure = ref(''),
  editor = ref(false),
  current = ref<HrRow>();
const form = ref({ name: '', position: '', goal: '', status: 'draft' }),
  metrics = ref<Metric[]>([]),
  ratingRules = ref({ A: 90, B: 80, C: 60 });
const editable = computed(() =>
  current.value ? current.value._canEdit : canCreate.value,
);
const weight = computed(() =>
  metrics.value.reduce((sum, item) => sum + (item.weight || 0), 0),
);
const canSee = (key: string) =>
  !current.value || current.value._access.fields[key] === 'full';
function params() {
  return {
    columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
    q: query.value.trim(),
    position: position.value,
    status: status.value,
    size: listPageSize.value, page: page.value,
  };
}
async function refresh() {
  loading.value = true;
  failure.value = '';
  try {
    const [result, options] = await Promise.all([
      hrApi.list('performance-standards', params()),
      requestClient.get<{ positions: string[]; canCreate: boolean }>(
        '/oa/hr/performance-standards/options',
      ),
    ]);
    rows.value = result.items;
    total.value = result.total;
    positions.value = options.positions;
    canCreate.value = options.canCreate;
    if (!rows.value.length && page.value > 1) {
      page.value = 1;
      const first = await hrApi.list('performance-standards', params());
      rows.value = first.items;
      total.value = first.total;
    }
  } catch {
    failure.value = '岗位考核标准加载失败，请重试。';
    rows.value = [];
  } finally {
    loading.value = false;
  }
}
function search() {
  page.value = 1;
  void refresh();
}
function open(row?: HrRow) {
  current.value = row;
  form.value = {
    name: row?.name || '',
    position: row?.position || '',
    goal: row?.goal || '',
    status: row?.status || 'draft',
  };
  try {
    metrics.value = row?.indicators
      ? JSON.parse(row.indicators)
      : [{ name: '', target: '', weight: 100, score: null }];
    ratingRules.value = row?.ratingRules
      ? JSON.parse(row.ratingRules)
      : { A: 90, B: 80, C: 60 };
  } catch {
    metrics.value = [];
    ratingRules.value = { A: 90, B: 80, C: 60 };
  }
  editor.value = true;
}
async function save() {
  if (saving.value) return;
  if (
    !form.value.name.trim() ||
    !form.value.position ||
    !form.value.goal.trim()
  )
    return void ElMessage.warning('请填写标准名称、岗位和考核目标');
  if (
    weight.value !== 100 ||
    !metrics.value.length ||
    metrics.value.some((m) => !m.name.trim() || !m.target.trim())
  )
    return void ElMessage.warning('请补全指标和衡量标准，权重合计须为 100%');
  if (
    !(
      ratingRules.value.A > ratingRules.value.B &&
      ratingRules.value.B > ratingRules.value.C
    )
  )
    return void ElMessage.warning('评级分数线须满足 A > B > C');
  saving.value = true;
  try {
    await hrApi.save('performance-standards', current.value?.id || '', {
      ...form.value,
      indicators: JSON.stringify(
        metrics.value.map((m) => ({ ...m, score: null })),
      ),
      ratingRules: JSON.stringify(ratingRules.value),
      ...(current.value ? { revision: current.value._revision } : {}),
    });
    editor.value = false;
    ElMessage.success('岗位考核标准已保存');
    await refresh();
  } catch {
    /* request client displays server validation */
  } finally {
    saving.value = false;
  }
}
async function exportRows() {
  exporting.value = true;
  try {
    const data = await hrApi.export('performance-standards', params());
    downloadXlsx(
      '岗位考核标准',
      '岗位考核标准',
      ['名称', '岗位', '版本', '状态', '目标', '指标', '评级规则'],
      data.map((row) => [
        row.name ?? '',
        row.position ?? '',
        row._revision,
        labels[row.status] ?? '',
        row.goal ?? '',
        row.indicators ?? '',
        row.ratingRules ?? '',
      ]),
    );
  } catch {
    /* request client displays server error */
  } finally {
    exporting.value = false;
  }
}
onMounted(refresh);
onActivated(() => {
  if (!loading.value) void refresh();
});

const columnSort = ref('');
function onColumnSort(sort: ColumnSort | null) { columnSort.value = sort ? JSON.stringify(sort) : ''; page.value = 1; void refresh(); }
const listPageSize = useListPageSize();
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ query, position, status });
</script>
<template>
  <RbacPage
    title="岗位考核标准"
    description="统一维护各岗位的考核指标、衡量标准、权重与评级规则，供绩效考核引用。"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton :icon="actionIcons.download"
        v-if="rows.some((r) => r._access.canExport)"
        :loading="exporting"
        @click="exportRows"
        >导出标准</ElButton
      ><ElButton :icon="actionIcons.add" v-if="canCreate" type="primary" @click="open()"
        >新增考核标准</ElButton
      ></template
    >

    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" v-model:page="page" v-model:page-size="listPageSize" :remote-total="total" @page-change="refresh" @size-change="refresh" table-key="performance-standards-1" remote-sort @column-sort="onColumnSort" v-loading="loading" :data="rows" row-key="id"
       @filters-apply="applyFilterDraft(); search()" @filters-reset="query = ''; position = ''; status = ''; search(); resetFilterDraft()">
<template #filter-prefix><ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
        v-model="filterDraft.query"
        clearable
        placeholder="搜索标准名称或岗位"
        @keyup.enter="applyFilterDraft(); search()"

      />
<ElSelect data-filter-key="position"
        v-model="filterDraft.position"
        clearable
        filterable
        placeholder="全部岗位"

        ><ElOption
          v-for="item in positions"
          :key="item"
          :value="item"
          :label="item" /></ElSelect
      >
<ElSelect data-filter-key="status"
        v-model="filterDraft.status"
        clearable
        placeholder="全部状态"

        ><ElOption
          v-for="(label, key) in labels"
          :key="key"
          :value="key"
          :label="label" /></ElSelect
      ></template>
<ElTableColumn
        prop="name"
        label="标准名称"
        min-width="200" /><ElTableColumn
        prop="position" :filter-options="positions" filter-kind="select"
        label="适用岗位"
        min-width="160" /><ElTableColumn :sort-keys="['_revision']" :filter-keys="['revision']" :filterable="rows.some(row => Object.hasOwn(row, 'revision'))" filter-kind="number" label="版本" width="100"
        ><template #default="{ row }"
          >V{{ row._revision }}</template
        ></ElTableColumn
      ><ElTableColumn
        prop="goal"
        label="考核目标"
        min-width="240"
        show-overflow-tooltip /><ElTableColumn :sort-keys="['status']" :sort-labels="labels" label="状态" width="120"
        ><template #default="{ row }"
          ><ElTag
            :type="
              row.status === 'active'
                ? 'success'
                : row.status === 'inactive'
                  ? 'info'
                  : 'warning'
            "
            >{{ labels[row.status] || '不可见' }}</ElTag
          ></template
        ></ElTableColumn
      ><ElTableColumn label="操作" width="130" fixed="right"
        ><template #default="{ row }"
          ><ElButton link type="primary" @click="open(row as HrRow)">{{
            row._canEdit ? '编辑标准' : '查看标准'
          }}</ElButton></template
        ></ElTableColumn
      ><template #empty
        ><ElEmpty
          description="暂无考核标准，请先维护岗位标准后启用"
          :image-size="70" /></template
    ></ListTable>

    <template #dialogs
      ><ElDialog :read-only="!!current && !editable"
        v-model="editor"
        :title="
          current
            ? editable
              ? '编辑岗位考核标准'
              : '岗位考核标准详情'
            : '新增岗位考核标准'
        "
        width="min(1000px, 95vw)"
        top="5vh"
        class="standard-editor"

      >
        <ElAlert
          title="每次保存会生成新的版本号。修改或停用标准，不影响已有考核保存的指标与评级规则。"
          type="info"
          :closable="false"
          class="notice"
        />
        <ElForm label-position="top" class="standard-form"
          ><ElFormItem v-if="canSee('name')" label="标准名称" required
            ><ElInput
              v-model="form.name"
              :disabled="!editable"
              maxlength="200"
              placeholder="例如：研发工程师季度考核标准" /></ElFormItem
          ><ElFormItem v-if="canSee('position')" label="适用岗位" required
            ><ElSelect
              v-model="form.position"
              filterable
              :disabled="!editable"
              placeholder="选择现有岗位"
              ><ElOption
                v-if="form.position && !positions.includes(form.position)"
                :value="form.position"
                :label="form.position" /><ElOption
                v-for="item in positions"
                :key="item"
                :value="item"
                :label="item" /></ElSelect></ElFormItem
          ><ElFormItem v-if="canSee('status')" label="标准状态"
            ><ElSelect v-model="form.status" :disabled="!editable"
              ><ElOption
                v-for="(label, key) in labels"
                :key="key"
                :label="label"
                :value="key" /></ElSelect></ElFormItem
          ><ElFormItem label="版本">{{
            current ? `V${current._revision}（保存后递增）` : '首次保存为 V1'
          }}</ElFormItem
          ><ElFormItem
            v-if="canSee('goal')"
            label="考核目标"
            required
            class="wide"
            ><ElInput
              v-model="form.goal"
              type="textarea"
              :rows="2"
              maxlength="2000"
              :disabled="!editable"
          /></ElFormItem>
          <h3>
            考核指标 <small>权重合计 {{ weight }}%</small>
          </h3>
          <div v-if="canSee('indicators')" class="wide">
            <ElTable table-key="performance-standards-2" :data="metrics"
              ><ElTableColumn :sort-keys="['name']" label="指标名称" min-width="160"
                ><template #default="{ row }"
                  ><ElInput
                    v-model="row.name"
                    maxlength="100"
                    :disabled="!editable" /></template></ElTableColumn
              ><ElTableColumn :sort-keys="['target']" label="衡量标准 / 交付要求" min-width="320"
                ><template #default="{ row }"
                  ><ElInput
                    v-model="row.target"
                    type="textarea"
                    :rows="2"
                    maxlength="500"
                    :disabled="!editable" /></template></ElTableColumn
              ><ElTableColumn :sort-keys="['weight']" label="权重 %" width="145"
                ><template #default="{ row }"
                  ><ElInputNumber
                    v-model="row.weight"
                    :min="1"
                    :max="100"
                    :precision="0"
                    controls-position="right"
                    :disabled="!editable"
                    style="width: 125px" /></template></ElTableColumn
              ><ElTableColumn v-if="editable" width="65"
                ><template #default="{ row }"
                  ><ElButton
                    link
                    type="danger"
                    @click="metrics.splice(metrics.indexOf(row), 1)"
                    >移除</ElButton
                  ></template
                ></ElTableColumn
              ></ElTable
            ><ElButton :icon="actionIcons.add"
              v-if="editable"
              class="add"
              :disabled="metrics.length >= 30"
              @click="
                metrics.push({ name: '', target: '', weight: 1, score: null })
              "
              >添加指标</ElButton
            >
          </div>
          <h3>评级规则 <small>百分制，采用加权总分；低于 C 为 D</small></h3>
          <div v-if="canSee('ratingRules')" class="wide rating">
            <ElFormItem
              v-for="key in ['A', 'B', 'C'] as const"
              :key="key"
              :label="`${key} 等级最低分`"
              ><ElInputNumber
                v-model="ratingRules[key]"
                :min="0"
                :max="100"
                :precision="2"
                :disabled="!editable"
            /></ElFormItem></div
        ></ElForm>
        <template #footer
          ><ElButton @click="editor = false">关闭</ElButton
          ><ElButton :icon="actionIcons.save"
            v-if="editable"
            type="primary"
            :loading="saving"
            @click="save"
            >保存标准</ElButton
          ></template
        >
      </ElDialog></template
    ></RbacPage
  >
</template>
<style scoped>
.filters {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.filters .el-input {
  width: 280px;
}
.filters .el-select {
  width: 180px;
}
.standard-form {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 24px;
}
.wide,
.standard-form h3 {
  grid-column: 1/-1;
}
.standard-form h3 {
  font-weight: 600;
  margin: 10px 0 16px;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-light);
}
.standard-form small {
  font-size: 12px;
  font-weight: 400;
  margin-left: 12px;
  color: var(--el-text-color-secondary);
}
.notice {
  margin-bottom: 20px;
}
.rating {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
}
.add {
  margin: 12px 0;
}
:global(.standard-editor) {
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  margin-bottom: 0;
}
:global(.standard-editor .el-dialog__body) {
  min-height: 0;
  overflow: auto;
  padding: 0 20px;
}
:global(.standard-editor .el-dialog__footer) {
  flex-shrink: 0;
  border-top: 1px solid var(--el-border-color-light);
  padding: 14px 20px;
}
@media (max-width: 640px) {
  .standard-form {
    display: block;
  }
}
</style>
