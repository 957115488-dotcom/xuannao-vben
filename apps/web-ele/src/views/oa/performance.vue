<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import { peopleOfficeStatusType } from '#/components/people-office/status';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import type { ColumnSort } from '#/components/dense-table/context';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, onActivated, onMounted, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTag,
} from 'element-plus';
import { hrApi, type HrRow } from '#/api/hr';
import { requestClient } from '#/api/request';
import RbacPage from '../rbac/RbacPage.vue';
import PerformancePeriodSelect from './PerformancePeriodSelect.vue';
import { downloadXlsx } from './xlsx';
const columnFilters = ref<ColumnFilter[]>([]);
type Metric = {
  name: string;
  target: string;
  weight: number;
  score: number | null | undefined;
};
type Candidate = {
  id: string;
  name: string;
  department: string;
  employeeNo?: string;
  position?: string;
  writable?: string[];
  employeeIds?: string[];
};
const standards = ref<HrRow[]>([]);
const standardId = ref('');
const thresholds = ref({ A: 90, B: 80, C: 60 });
const availableStandards = computed(() =>
  standards.value.filter(
    (item) =>
      item.position ===
      employees.value.find((e) => e.id === form.value.employeeId)?.position,
  ),
);
const linkedStandard = computed(() => !!standardId.value);
function selectStandard(id: string) {
  if (!id) {
    thresholds.value = { A: 90, B: 80, C: 60 };
    return;
  }
  if (current.value?.standardId === id) {
    form.value.goal = current.value.goal;
    metrics.value = JSON.parse(current.value.indicators);
    thresholds.value = JSON.parse(current.value.ratingRules);
    return;
  }
  const item = standards.value.find((item) => item.id === id);
  if (item) {
    form.value.goal = item.goal;
    metrics.value = JSON.parse(item.indicators);
    thresholds.value = JSON.parse(item.ratingRules);
  }
}
const labels: Record<string, string> = {
  pending: '待考核',
  processing: '考核中',
  reviewing: '待确认',
  completed: '已完成',
  cancelled: '已作废',
};
const rows = ref<HrRow[]>([]),
  total = ref(0),
  page = ref(1),
  query = ref(''),
  status = ref(''),
  period = ref(''),
  mine = ref(false);
const employees = ref<Candidate[]>([]),
  reviewers = ref<Candidate[]>([]);
const loading = ref(false),
  saving = ref(false),
  exporting = ref(false),
  failure = ref(''),
  editor = ref(false);
const current = ref<HrRow>();
const form = ref({
  employeeId: '',
  reviewerId: '',
  period: '',
  goal: '',
  reviewComment: '',
});
const metrics = ref<Metric[]>([]);
// watch evaluates its source immediately, so register it after form initialization.
watch(
  () => form.value.employeeId,
  (value, old) => {
    if (old && value !== old && !current.value?.employeeId) {
      standardId.value = '';
      thresholds.value = { A: 90, B: 80, C: 60 };
    }
  },
);
const planMode = computed(
  () =>
    !current.value ||
    current.value._legacy ||
    current.value.status === 'pending',
);
const canEdit = computed(
  () =>
    !current.value ||
    current.value._actions?.edit ||
    current.value._actions?.repair,
);
const writable = computed(
  () =>
    current.value?._access.writable ??
    employees.value.find((e) => e.id === form.value.employeeId)?.writable ??
    [],
);
const canWrite = (key: string) => canEdit.value && writable.value.includes(key);
const readOnlyDetail = computed(() => !!current.value && !canEdit.value && !current.value._actions?.submit && !current.value._actions?.confirm);
function departmentName(row: HrRow) {
  if (row.deptId === '***') return '***';
  return departmentOptions.value.find(d => d.id === row.deptId)?.name
    || (row.department && !/^\d{12,}$/.test(row.department) ? row.department : '')
    || '部门不可见';
}
const canSee = (key: string) =>
  !current.value || current.value._access.fields[key] === 'full';
const score = computed(() =>
  metrics.value.length &&
  metrics.value.every((m) => typeof m.score === 'number')
    ? Math.round(
        metrics.value.reduce(
          (sum, m) => sum + (Number(m.score) * m.weight) / 100,
          0,
        ) * 100,
      ) / 100
    : null,
);
const rating = computed(() =>
  score.value === null
    ? '未评分'
    : score.value >= thresholds.value.A
      ? 'A'
      : score.value >= thresholds.value.B
        ? 'B'
        : score.value >= thresholds.value.C
          ? 'C'
          : 'D',
);
const weights = computed(() =>
  metrics.value.reduce((sum, m) => sum + (m.weight || 0), 0),
);
function params() {
  return {
    columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
    deptId: department.value, includeChildren: includeChildren.value, size: listPageSize.value, page: page.value,
    q: query.value.trim(),
    status: status.value,
    period: period.value.trim(),
    mine: mine.value,
  };
}
async function refresh() {
  loading.value = true;
  failure.value = '';
  try {
    const [result, options] = await Promise.all([
      hrApi.list('performance', params()),
      requestClient.get<{
        employees: Candidate[];
        reviewers: Candidate[];
        standards: HrRow[];
      }>('/oa/hr/performance/options'),
    ]);
    rows.value = result.items;
    total.value = result.total;
    employees.value = options.employees;
    reviewers.value = options.reviewers;
    standards.value = options.standards;
    if (!rows.value.length && page.value > 1) {
      page.value = 1;
      const first = await hrApi.list('performance', params());
      rows.value = first.items;
      total.value = first.total;
    }
  } catch {
    failure.value = '绩效数据加载失败，请重试。';
    rows.value = [];
    total.value = 0;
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
  standardId.value = row?.standardId || '';
  try {
    thresholds.value = row?.ratingRules
      ? JSON.parse(row.ratingRules)
      : { A: 90, B: 80, C: 60 };
  } catch {
    thresholds.value = { A: 90, B: 80, C: 60 };
  }
  form.value = {
    employeeId: row?.employeeId || '',
    reviewerId: row?.reviewerId || '',
    period: row?.period || '',
    goal: row?.goal || '',
    reviewComment: row?.reviewComment || '',
  };
  try {
    metrics.value = row?.indicators
      ? JSON.parse(row.indicators)
      : [{ name: '', target: '', weight: 100, score: null }];
  } catch {
    metrics.value = [];
  }
  editor.value = true;
}
async function save() {
  if (saving.value) return;
  const body: Record<string, unknown> = {};
  if (current.value) body.revision = current.value._revision;
  for (const key of planMode.value
    ? (['employeeId', 'reviewerId', 'period', 'goal'] as const)
    : (['reviewComment'] as const)) {
    if (canWrite(key)) body[key] = form.value[key];
  }
  if (planMode.value && canWrite('standardId'))
    body.standardId = standardId.value;
  if (canWrite('indicators') && canSee('indicators')) {
    if (!metrics.value.length || weights.value !== 100)
      return void ElMessage.warning('请设置指标，权重合计必须为 100%');
    if (metrics.value.some((m) => !m.name.trim() || !m.target.trim()))
      return void ElMessage.warning('请填写每项指标名称和衡量标准');
    body.indicators = JSON.stringify(
      metrics.value.map((m) => ({
        ...m,
        score: planMode.value ? null : (m.score ?? null),
      })),
    );
  }
  saving.value = true;
  try {
    await hrApi.save('performance', current.value?.id || '', body);
    editor.value = false;
    ElMessage.success('绩效考核已保存');
    await refresh();
  } catch {
    /* request client displays server errors */
  } finally {
    saving.value = false;
  }
}
async function transition(
  row: HrRow,
  operation: 'start' | 'submit' | 'confirm' | 'return' | 'cancel',
) {
  let confirmationNote = '';
  try {
    if (operation === 'return') {
      const result = await ElMessageBox.prompt(
        '填写退回原因，考核人修改后将重新提交确认。',
        '退回重评',
        {
          inputType: 'textarea',
          inputValidator: (value) => !!value?.trim() || '请填写退回原因',
          confirmButtonText: '退回',
          cancelButtonText: '取消',
        },
      );
      confirmationNote = result.value;
    } else
      await ElMessageBox.confirm(
        {
          start: '开始后将锁定考核周期、指标及权重，确认开始？',
          submit: '确认提交当前成绩和评语给员工确认？',
          confirm: '确认后将锁定本次考核，不再允许修改。',
          cancel: '作废后保留记录，不能编辑或开始考核，可重新建立同周期考核。',
        }[operation],
        { start: '开始考核', submit: '提交结果', confirm: '确认结果', cancel: '作废考核' }[
          operation
        ],
        { confirmButtonText: '确认', cancelButtonText: '取消' },
      );
  } catch {
    return;
  }
  saving.value = true;
  try {
    await hrApi.save('performance', row.id, {
      operation,
      revision: row._revision,
      ...(operation === 'return' ? { confirmationNote } : {}),
    });
    ElMessage.success('考核状态已更新');
    editor.value = false;
    await refresh();
  } catch {
    /* request client displays server errors */
  } finally {
    saving.value = false;
  }
}
async function exportRows() {
  exporting.value = true;
  try {
    const data = await hrApi.export('performance', params());
    downloadXlsx(
      '绩效考核',
      '绩效考核',
      [
        '员工',
        '部门',
        '周期',
        '考核人',
        '评分',
        '评级',
        '状态',
        '评语',
        '确认意见',
        '确认时间',
      ],
      data.map((r) => [
        r.name ?? '',
        departmentName(r),
        r.period ?? '',
        r.reviewer ?? '',
        r.score ?? '',
        r.rating ?? '',
        labels[r.status] ?? '',
        r.reviewComment ?? '',
        r.confirmationNote ?? '',
        r.confirmedAt ?? '',
      ]),
    );
  } catch {
    /* request client displays server errors */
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
const { department, departments: departmentOptions, includeChildren } = useDepartmentFilter();
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ department, includeChildren, query, period, status, mine });
</script>
<template>
  <RbacPage
    title="绩效考核"
    description="制定考核指标，按权重评分，由员工确认结果后归档。"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton :icon="actionIcons.download"
        v-if="rows.some((r) => r._access.canExport)"
        :loading="exporting"
        @click="exportRows"
        >导出数据</ElButton
      ><ElButton :icon="actionIcons.add" v-if="employees.length" type="primary" @click="open()"
        >新增绩效考核</ElButton
      ></template
    >

    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" v-model:page="page" v-model:page-size="listPageSize" :remote-total="total" @page-change="refresh" @size-change="refresh" table-key="performance-1" remote-sort @column-sort="onColumnSort" v-loading="loading" :data="rows" row-key="id"
       @filters-apply="applyFilterDraft(); search()" @filters-reset="query = ''; period = ''; status = ''; mine = false; department = ''; includeChildren = true; search(); resetFilterDraft()">
<template #filter-prefix><DepartmentFilter data-filter-key="deptId"  v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren" :departments="departmentOptions"  />
<ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
        v-model="filterDraft.query"
        clearable
        placeholder="员工、周期或考核人"
        @keyup.enter="applyFilterDraft(); search()"

      />
<PerformancePeriodSelect data-filter-key="period"
        v-model="filterDraft.period"
        class="period-filter"
        clearable

      />
<ElSelect data-filter-key="status"
        v-model="filterDraft.status"
        clearable
        placeholder="全部状态"

        ><ElOption
          v-for="(label, key) in labels"
          :key="key"
          :value="key"
          :label="label" /></ElSelect
      >
<ElSwitch data-filter-key="mine"
        v-model="filterDraft.mine"
        active-text="我的待办"

      /></template>
<ElTableColumn prop="name" label="员工" min-width="130" /><ElTableColumn
        prop="deptId"
        label="部门"
        min-width="130" :sort-labels="Object.fromEntries(departmentOptions.map(d => [d.id, d.name]))"><template #default="{ row }">{{ departmentName(row) }}</template></ElTableColumn><ElTableColumn
        prop="period"
        label="考核周期"
        width="120" /><ElTableColumn
        prop="reviewer"
        label="考核人"
        width="110" /><ElTableColumn :sort-keys="['score', 'rating']" label="总分 / 评级" width="130"
        ><template #default="{ row }"
          >{{ row.score === '' || row.score == null ? '未评分' : row.score }} /
          {{ row.rating || '—' }}</template
        ></ElTableColumn
      ><ElTableColumn :sort-keys="['status']" :sort-labels="labels" label="状态" width="140"
        ><template #default="{ row }"
          ><ElTag
            :type="
              row._legacy
                ? 'warning'
                : peopleOfficeStatusType(row.status)
            "
            >{{ row._legacy ? '历史记录待补全' : labels[row.status] }}</ElTag
          ></template
        ></ElTableColumn
      ><ElTableColumn label="操作" min-width="240" fixed="right"
        ><template #default="{ row }"
          ><ElButton :icon="row._legacy || row._actions.edit ? actionIcons.edit : actionIcons.view" link type="primary" @click="open(row as HrRow)">{{
            row._legacy ? '补全记录' : row._actions.edit ? '编辑' : '查看详情'
          }}</ElButton
          ><ElButton
            v-if="row._actions.cancel" link type="danger" :disabled="saving" @click="transition(row as HrRow, 'cancel')">作废考核</ElButton
          ><ElButton
            v-if="row._actions.start"
            link
            type="primary"
            :disabled="saving"
            @click="transition(row as HrRow, 'start')"
            >开始考核</ElButton
          ><ElButton
            v-if="row._actions.submit"
            link
            type="primary"
            :disabled="saving"
            @click="transition(row as HrRow, 'submit')"
            >提交结果</ElButton
          ><ElButton
            v-if="row._actions.confirm"
            link
            type="primary"
            @click="open(row as HrRow)"
            >确认 / 退回</ElButton
          ></template
        ></ElTableColumn
      ><template #empty
        ><ElEmpty description="暂无符合条件的考核" :image-size="70" /></template
    ></ListTable>

    <template #dialogs
      ><ElDialog
        v-model="editor"
        :title="
          current
            ? current._legacy
              ? '补全历史考核'
              : '绩效考核详情'
            : '新增绩效考核'
        "
        width="min(1000px, 95vw)"
        top="5vh"
        class="performance-detail-dialog"
        :read-only="readOnlyDetail && !saving"
      >
        <ElAlert
          v-if="current?._legacy"
          title="历史记录缺少员工关联和指标。请核对员工、考核人和周期；保存后以待考核状态进入新流程，原始记录保留在后台。"
          type="warning"
          :closable="false"
          class="notice"
        />
        <section v-if="readOnlyDetail && current" class="performance-readonly">
          <ElDescriptions :column="2" border>
            <ElDescriptionsItem label="考核员工">{{ current.name || '—' }}</ElDescriptionsItem>
            <ElDescriptionsItem label="部门">{{ departmentName(current) }}</ElDescriptionsItem>
            <ElDescriptionsItem label="考核周期">{{ current.period || '—' }}</ElDescriptionsItem>
            <ElDescriptionsItem label="考核人">{{ current.reviewer || '—' }}</ElDescriptionsItem>
            <ElDescriptionsItem label="状态"><ElTag :type="peopleOfficeStatusType(current.status)">{{ labels[current.status] }}</ElTag></ElDescriptionsItem>
            <ElDescriptionsItem v-if="canSee('score') || canSee('rating')" label="总分 / 评级">{{ canSee('score') ? (current.score ?? '未评分') : '—' }} / {{ canSee('rating') ? (current.rating || '—') : '—' }}</ElDescriptionsItem>
            <ElDescriptionsItem v-if="canSee('standardId') && current.standardName" label="考核依据" :span="2">{{ current.standardName }} · V{{ current.standardVersion }}</ElDescriptionsItem>
            <ElDescriptionsItem v-if="canSee('goal')" label="总体目标" :span="2"><span class="readable-text">{{ form.goal || '—' }}</span></ElDescriptionsItem>
            <ElDescriptionsItem v-if="canSee('reviewComment')" label="考核评语" :span="2"><span class="readable-text">{{ form.reviewComment || '—' }}</span></ElDescriptionsItem>
            <ElDescriptionsItem v-if="canSee('confirmationNote') && current.confirmationNote" label="员工意见" :span="2">{{ current.confirmationNote }}</ElDescriptionsItem>
            <ElDescriptionsItem v-if="canSee('confirmedAt') && current.confirmedAt" label="确认时间" :span="2">{{ new Date(current.confirmedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) }}</ElDescriptionsItem>
          </ElDescriptions>
          <h3>考核指标</h3>
          <ElTable v-if="canSee('indicators')" :data="metrics" table-key="performance-readonly">
            <ElTableColumn prop="name" label="指标名称" min-width="150" />
            <ElTableColumn prop="target" label="衡量标准 / 交付要求" min-width="240" />
            <ElTableColumn prop="weight" label="权重 %" width="100" align="right" />
            <ElTableColumn prop="score" label="评分" width="100" align="right"><template #default="{ row }">{{ row.score ?? '未评分' }}</template></ElTableColumn>
          </ElTable>
          <ElEmpty v-else description="无权查看考核指标与明细评分" :image-size="64" />
        </section>
        <ElForm v-else label-position="top" class="detail-form"
          ><h3>基本信息</h3>
          <ElFormItem label="考核员工" required
            ><ElSelect
              v-model="form.employeeId"
              filterable
              :disabled="
                !!current?.employeeId ||
                !planMode ||
                (current && !canWrite('employeeId'))
              "
              placeholder="选择员工（姓名 / 工号）"
              ><ElOption
                v-if="
                  current?.employeeId &&
                  !employees.some((e) => e.id === current?.employeeId)
                "
                :value="current.employeeId"
                :label="current.name || '员工'" /><ElOption
                v-for="e in employees"
                :key="e.id"
                :value="e.id"
                :label="`${e.name} · ${e.employeeNo || e.department}`" /></ElSelect></ElFormItem
          ><ElFormItem label="考核周期" required
            ><PerformancePeriodSelect
              v-model="form.period"
              :disabled="!planMode || !canWrite('period')"
            /></ElFormItem
          ><ElFormItem label="考核人" required
            ><ElSelect
              v-model="form.reviewerId"
              filterable
              :disabled="!planMode || !canWrite('reviewerId')"
              placeholder="选择具备该员工评分权限的在职人员"
              ><ElOption
                v-if="
                  current?.reviewerId &&
                  !reviewers.some((r) => r.id === current?.reviewerId)
                "
                :value="current.reviewerId"
                :label="current.reviewer || '考核人'" /><ElOption
                v-for="r in reviewers.filter(r => r.employeeIds?.includes(form.employeeId))"
                :key="r.id"
                :value="r.id"
                :label="`${r.name} · ${r.department}`" /></ElSelect></ElFormItem
          ><ElFormItem label="状态"
            ><ElTag :type="peopleOfficeStatusType(current?.status)">{{
              current?._legacy ? '待补全' : labels[current?.status || 'pending']
            }}</ElTag></ElFormItem
          ><ElFormItem
            v-if="planMode && canSee('standardId')"
            label="引用岗位考核标准"
            class="wide"
          >
            <ElSelect
              v-model="standardId"
              filterable
              clearable
              :disabled="!canWrite('standardId')"
              placeholder="选择已启用的岗位标准；留空为自定义考核"
              @change="selectStandard"
            >
              <ElOption
                v-if="
                  current?.standardId &&
                  !availableStandards.some((s) => s.id === current?.standardId)
                "
                :value="current.standardId"
                :label="
                  current.standardName +
                  ' · V' +
                  current.standardVersion +
                  '（已引用版本）'
                "
              />
              <ElOption
                v-for="item in availableStandards"
                :key="item.id"
                :value="item.id"
                :label="
                  item.name +
                  ' · V' +
                  (current?.standardId === item.id
                    ? current.standardVersion
                    : item.version)
                "
              />
            </ElSelect>
            <small
              v-if="current?.standardId && standardId === current.standardId"
              >沿用已保存的 V{{
                current.standardVersion
              }}，标准更新不覆盖本次考核。</small
            >
          </ElFormItem>
          <ElAlert
            v-if="!planMode && current?.standardName"
            :title="
              '考核依据：' +
              current.standardName +
              ' · V' +
              current.standardVersion
            "
            type="info"
            :closable="false"
            class="wide notice"
          />
          <ElFormItem
            v-if="canSee('goal')"
            label="总体目标"
            required
            class="wide"
            ><ElInput
              v-model="form.goal"
              type="textarea"
              :rows="2"
              maxlength="2000"
              :disabled="linkedStandard || !planMode || !canWrite('goal')"
          /></ElFormItem>
          <h3>
            考核指标 <span>权重合计 {{ weights }}% · 百分制</span>
          </h3>
          <div v-if="canSee('indicators')" class="wide">
            <ElTable table-key="performance-2" :data="metrics"
              ><ElTableColumn :sort-keys="['name']" label="指标名称" min-width="150"
                ><template #default="{ row }"
                  ><ElInput
                    v-model="row.name"
                    maxlength="100"
                    :disabled="
                      !planMode || !canWrite('indicators')
                    " /></template></ElTableColumn
              ><ElTableColumn :sort-keys="['target']" label="衡量标准 / 交付要求" min-width="240"
                ><template #default="{ row }"
                  ><ElInput
                    v-model="row.target"
                    type="textarea"
                    :rows="2"
                    maxlength="500"
                    :disabled="
                      !planMode || !canWrite('indicators')
                    " /></template></ElTableColumn
              ><ElTableColumn :sort-keys="['weight']" label="权重 %" width="125"
                ><template #default="{ row }"
                  ><ElInputNumber
                    v-model="row.weight"
                    :min="1"
                    :max="100"
                    :precision="0"
                    controls-position="right"
                    :disabled="
                      linkedStandard || !planMode || !canWrite('indicators')
                    "
                    style="width: 105px" /></template></ElTableColumn
              ><ElTableColumn :sort-keys="['score']" label="评分" width="135"
                ><template #default="{ row }"
                  ><ElInputNumber
                    v-model="row.score"
                    :min="0"
                    :max="100"
                    :precision="2"
                    controls-position="right"
                    placeholder="未评分"
                    :disabled="planMode || !canWrite('indicators')"
                    style="width: 115px" /></template></ElTableColumn
              ><ElTableColumn
                v-if="!linkedStandard && planMode && canWrite('indicators')"
                width="65"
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
              v-if="!linkedStandard && planMode && canWrite('indicators')"
              class="add-metric"
              :disabled="metrics.length >= 30"
              @click="
                metrics.push({ name: '', target: '', weight: 1, score: null })
              "
              >添加指标</ElButton
            >
          </div>
          <ElAlert
            v-else
            class="wide"
            title="无权查看考核指标与明细评分"
            :closable="false"
            type="info"
          />
          <h3>考核结果</h3>
          <div class="wide result">
            <span
              >加权总分：<b>{{
                canSee('score') ? (score ?? '未评分') : '—'
              }}</b></span
            ><span
              >评级：<b>{{ canSee('rating') ? rating : '—' }}</b></span
            ><small
              >A ≥ {{ thresholds.A }}，B ≥ {{ thresholds.B }}，C ≥
              {{ thresholds.C }}，D &lt;
              {{ thresholds.C }}；总分保留两位小数。</small
            >
          </div>
          <ElFormItem
            v-if="!planMode && canSee('reviewComment')"
            label="考核评语（提交前必填）"
            class="wide"
            ><ElInput
              v-model="form.reviewComment"
              type="textarea"
              :rows="3"
              maxlength="2000"
              :disabled="!canWrite('reviewComment')"
              show-word-limit /></ElFormItem
          ><ElAlert
            v-if="current?.confirmationNote"
            class="wide notice"
            :title="`员工意见：${current.confirmationNote}`"
            type="info"
            :closable="false"
          />
          <p v-if="current?.confirmedAt" class="wide">
            确认时间：{{ current.confirmedAt }}
          </p></ElForm
        >
        <template #footer
          ><ElButton @click="editor = false">关闭</ElButton
          ><ElButton
            v-if="current?._actions.confirm"
            :disabled="saving"
            @click="transition(current, 'return')"
            >退回重评</ElButton
          ><ElButton
            v-if="current?._actions.confirm"
            type="primary"
            :loading="saving"
            @click="transition(current, 'confirm')"
            >确认结果</ElButton
          ><ElButton
            v-if="canEdit"
            type="primary"
            :loading="saving"
            @click="save"
            >{{ current?._legacy ? '补全并进入待考核' : '保存' }}</ElButton
          ></template
        >
      </ElDialog></template
    >
  </RbacPage>
</template>
<style scoped>
.performance-readonly h3 { margin: 16px 0 10px; font-weight: 600; }
.performance-readonly :deep(.el-descriptions__table) { table-layout: fixed; }
.performance-readonly :deep(.el-descriptions__label) { width: 100px; white-space: nowrap; }
.performance-readonly :deep(.el-descriptions__content) { overflow-wrap: anywhere; }
.readable-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.filters {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.filters .el-input {
  width: 220px;
}
.filters .el-select {
  width: 150px;
}
.filters .period-filter {
  width: 360px;
  max-width: 100%;
}
.detail-form {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 24px;
}
.wide,
.detail-form h3 {
  grid-column: 1 / -1;
}
.detail-form h3 {
  font-weight: 600;
  margin: 8px 0 14px;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-light);
}
.detail-form h3 span {
  font-weight: 400;
  font-size: 12px;
  margin-left: 14px;
  color: var(--el-text-color-secondary);
}
.detail-form .el-form-item {
  margin-bottom: 14px;
}
.notice {
  margin-bottom: 16px;
}
.result {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.result small {
  width: 100%;
  color: var(--el-text-color-secondary);
}
.add-metric {
  margin: 12px 0;
}
:global(.performance-detail-dialog) {
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  margin-bottom: 0;
}
:global(.performance-detail-dialog .el-dialog__body) {
  min-height: 0;
  overflow: auto;
  padding: 0 20px;
}
:global(.performance-detail-dialog .el-dialog__footer) {
  flex-shrink: 0;
  border-top: 1px solid var(--el-border-color-light);
  padding: 14px 20px;
}
@media (max-width: 640px) {
  .detail-form {
    display: block;
  }
}
</style>
