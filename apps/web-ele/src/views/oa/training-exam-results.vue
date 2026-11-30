<script setup lang="ts">
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  ElButton,
  ElEmpty,
  ElInput,
  ElOption,
  ElSelect,
  ElTag,
} from 'element-plus';
import { requestClient } from '#/api/request';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import RbacPage from '../rbac/RbacPage.vue';
import TrainingExamReview from './TrainingExamReview.vue';
import { downloadXlsx } from './xlsx';
import {
  phaseLabels,
  resultLabels,
  resultStatus,
  summarizeExams,
  type ExamResult,
  type ExamSummary,
  type ResultStatus,
} from './exam-results-model';

const rows = ref<ExamResult[]>([]),
  loading = ref(false),
  error = ref('');
const view = ref<'exams' | 'people'>('exams'),
  query = ref(''),
  examId = ref(''),
  status = ref<ResultStatus | ''>('');
const page = ref(1),
  pageSize = useListPageSize(),
  now = ref(Date.now());
const reviewOpen = ref(false),
  reviewId = ref('');
const summaries = computed(() => summarizeExams(rows.value, now.value));
const selected = computed(() =>
  summaries.value.find((e) => e.id === examId.value),
);
const pendingCount = computed(
  () => rows.value.filter((r) => r.status === 'pending_review').length,
);
const visibleExams = computed(() =>
  summaries.value.filter((e) =>
    [e.examName, e.trainingName].some((v) =>
      v.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase()),
    ),
  ),
);
const peopleScope = computed(() =>
  rows.value
    .filter(
      (r) =>
        (!examId.value || r.examId === examId.value) &&
        matchesDepartment(r.department) &&
        [r.examName, r.trainingName, r.employeeName, r.department].some((v) =>
          String(v || '')
            .toLocaleLowerCase()
            .includes(query.value.trim().toLocaleLowerCase()),
        ),
    )
    .map((r) => ({ ...r, status: resultStatus(r, now.value) })),
);
const visiblePeople = computed(() =>
  peopleScope.value.filter((r) => !status.value || r.status === status.value),
);
const { department, departments, includeChildren, matches: matchesDepartment } = useDepartmentFilter();
const tabs = computed(() => [
  { value: '', label: '全部', count: peopleScope.value.length },
  ...(
    [
      'pending_review',
      'submitted',
      'not_started',
      'answering',
      'missed',
      'waiting',
    ] as ResultStatus[]
  ).map((value) => ({
    value,
    label: resultLabels[value],
    count: peopleScope.value.filter((r) => r.status === value).length,
  })),
]);
const count = computed(() =>
  view.value === 'exams'
    ? visibleExams.value.length
    : visiblePeople.value.length,
);
watch(
  [view, query, examId, department, includeChildren, status, pageSize],
  () => (page.value = 1),
);
watch(examId, () => (department.value = ''));
watch(
  count,
  (n) =>
    (page.value = Math.max(
      1,
      Math.min(page.value, Math.ceil(n / pageSize.value)),
    )),
);
function changeView(value: 'exams' | 'people') {
  view.value = value;
  query.value = '';
  examId.value = '';
  department.value = '';
  status.value = '';
}
function showPeople(exam?: ExamSummary, filter: ResultStatus | '' = '') {
  view.value = 'people';
  query.value = '';
  examId.value = exam?.id || '';
  department.value = '';
  status.value = filter;
}
function review(row: ExamResult) {
  reviewId.value = row.attemptId;
  reviewOpen.value = true;
}
const date = (v: string) =>
  v
    ? new Date(v).toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';
function tone(
  value: string,
): 'success' | 'warning' | 'primary' | 'info' | 'danger' {
  const tones: Record<
    string,
    'success' | 'warning' | 'primary' | 'info' | 'danger'
  > = {
    submitted: 'success',
    pending_review: 'warning',
    answering: 'primary',
    missed: 'danger',
    ongoing: 'primary',
  };
  return tones[value] || 'info';
}
async function refresh() {
  loading.value = true;
  error.value = '';
  try {
    rows.value = (
      await requestClient.get<{ items: ExamResult[] }>('/oa/learning/results')
    ).items;
    now.value = Date.now();
    if (examId.value && !summaries.value.some((e) => e.id === examId.value))
      examId.value = '';
  } catch {
    error.value = '考试成绩加载失败，请重试';
  } finally {
    loading.value = false;
  }
}
function exportCurrent() {
  if (view.value === 'exams')
    downloadXlsx(
      '考试成绩汇总',
      '考试汇总',
      [
        '考试',
        '关联培训',
        '考试状态',
        '开始时间',
        '截止时间',
        '应考人数',
        '已交卷',
        '待阅卷',
        '缺考',
        '已评分',
        '平均分',
        '及格人数',
        '及格率（%）',
      ],
      visibleExams.value.map((e) => [
        e.examName,
        e.trainingName,
        phaseLabels[e.phase],
        date(e.startAt),
        date(e.endAt),
        e.total,
        e.submitted,
        e.pending,
        e.missed,
        e.graded,
        e.average,
        e.passed,
        e.passRate,
      ]),
    );
  else
    downloadXlsx(
      '考试成绩明细',
      '人员明细',
      [
        '考试',
        '培训',
        '员工',
        '部门',
        '答卷状态',
        '成绩',
        '及格分数',
        '结果',
        '交卷时间',
      ],
      visiblePeople.value.map((r) => [
        r.examName,
        r.trainingName,
        r.employeeName,
        r.department,
        resultLabels[r.status],
        r.score,
        r.passScore,
        r.passed === null ? '' : r.passed ? '及格' : '未及格',
        r.submittedAt ? date(r.submittedAt) : '',
      ]),
    );
}
let timer: ReturnType<typeof setInterval>;
onMounted(() => {
  void refresh();
  timer = setInterval(() => (now.value = Date.now()), 60_000);
});
onBeforeUnmount(() => clearInterval(timer));
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ query, examId, department, includeChildren });
</script>
<template>
  <RbacPage
    title="考试成绩"
    description="按考试查看交卷与评分情况，进入人员明细查看成绩和评阅答卷。"
    :loading="loading"
    :error="error"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton :disabled="!count || loading" @click="exportCurrent">{{
        view === 'exams' ? '导出考试汇总' : '导出人员明细'
      }}</ElButton></template
    >
    <div class="results-heading">

      <div class="view-switch" role="tablist" aria-label="成绩展示方式">
        <button
          role="tab"
          :aria-selected="view === 'exams'"
          :class="{ active: view === 'exams' }"
          @click="changeView('exams')"
        >
          考试汇总 <span>{{ summaries.length }}</span></button
        ><button
          role="tab"
          :aria-selected="view === 'people'"
          :class="{ active: view === 'people' }"
          @click="changeView('people')"
        >
          人员明细 <span>{{ rows.length }}</span>
        </button>
      </div>
      <button
        v-if="pendingCount"
        class="pending-shortcut"
        @click="showPeople(undefined, 'pending_review')"
      >
        {{ pendingCount }} 份待阅卷 <span>→</span>
      </button>
    </div>
    <template v-if="view === 'exams'">
      <ListTable
        table-key="exam-results-summary"
        :data="visibleExams"
        row-key="id"
        v-model:page="page"
        v-model:page-size="pageSize"
        v-loading="loading"
        @column-sort="page = 1"
       @filters-apply="applyFilterDraft(); page = 1; refresh()" @filters-reset="query = ''; examId = ''; status = ''; department = ''; includeChildren = true; page = 1; refresh(); resetFilterDraft()">
<template #filter-prefix><ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search" @keyup.enter="applyFilterDraft(); page = 1; refresh()"
          v-model="filterDraft.query"
          placeholder="搜索考试或培训名称"
          clearable
          class="results-search"
          aria-label="搜索考试成绩"
        />
</template>

        <ElTableColumn prop="examName" label="考试 / 培训" min-width="230"
          ><template #default="{ row }"
            ><button
              class="exam-name"
              :title="row.examName"
              @click="showPeople(row)"
            >
              {{ row.examName }}
            </button>
            <div class="secondary ellipsis" :title="row.trainingName">
              {{ row.trainingName }}
            </div></template
          ></ElTableColumn
        >
        <ElTableColumn
          prop="phase"
          :sort-labels="phaseLabels"
          label="考试状态"
          width="100"
          ><template #default="{ row }"
            ><ElTag :type="tone(row.phase)" size="small">{{
              phaseLabels[row.phase as keyof typeof phaseLabels]
            }}</ElTag></template
          ></ElTableColumn
        >
        <ElTableColumn :sort-keys="['startAt']" label="考试时间" min-width="150"
          ><template #default="{ row }"
            ><div>{{ date(row.startAt) }}</div>
            <div class="secondary">至 {{ date(row.endAt) }}</div></template
          ></ElTableColumn
        >
        <ElTableColumn prop="total" label="应考" width="70" align="right" />
        <ElTableColumn prop="submitted" label="已交卷" width="105"
          ><template #default="{ row }"
            ><div class="submission-count">
              <b>{{ row.submitted }}</b
              ><span>/ {{ row.total }} 人</span
              ><small>{{ row.completion }}%</small>
            </div>
            <div
              class="mini-progress"
              :aria-label="'交卷率 ' + row.completion + '%'"
              role="img"
            >
              <i :style="{ width: row.completion + '%' }" /></div></template
        ></ElTableColumn>
        <ElTableColumn prop="pending" label="待阅卷" width="80" align="right"
          ><template #default="{ row }"
            ><button
              v-if="row.pending"
              class="count-link warning"
              :aria-label="row.examName + '：' + row.pending + '份待阅卷'"
              @click="showPeople(row, 'pending_review')"
            >
              {{ row.pending }} 人</button
            ><span v-else class="zero">0</span></template
          ></ElTableColumn
        >
        <ElTableColumn prop="missed" label="缺考" width="70" align="right"
          ><template #default="{ row }"
            ><button
              v-if="row.missed"
              class="count-link danger"
              @click="showPeople(row, 'missed')"
            >
              {{ row.missed }} 人</button
            ><span v-else class="zero">0</span></template
          ></ElTableColumn
        >
        <ElTableColumn prop="average" label="平均分" width="80" align="right"
          ><template #default="{ row }"
            ><strong v-if="row.average !== null" class="score-number">{{
              row.average.toFixed(1)
            }}</strong
            ><span v-else class="zero">—</span></template
          ></ElTableColumn
        >
        <ElTableColumn prop="passRate" label="及格率" width="110"
          ><template #default="{ row }"
            ><template v-if="row.passRate !== null"
              ><strong class="rate-number">{{ row.passRate }}%</strong>
              <div class="secondary">
                及格 {{ row.passed }} / 已评 {{ row.graded }}
              </div></template
            ><span v-else class="zero">尚无评分</span></template
          ></ElTableColumn
        >
        <ElTableColumn label="操作" width="130" fixed="right"
          ><template #default="{ row }"
            ><ElButton link type="primary" @click="showPeople(row)"
              >人员明细</ElButton
            ><ElButton
              v-if="row.pending"
              link
              type="warning"
              @click="showPeople(row, 'pending_review')"
              >去阅卷</ElButton
            ></template
          ></ElTableColumn
        >
        <template #empty
          ><ElEmpty
            :description="query ? '没有匹配的考试' : '暂无可查看的考试成绩'"
            :image-size="60"
        /></template>
      </ListTable>
    </template>
    <template v-else>
      <div v-if="selected" class="selected-exam">
        <div>
          <strong>{{ selected.examName }}</strong
          ><span
            >应考 {{ selected.total }} 人 · 已交卷 {{ selected.submitted }} 人 ·
            待阅卷 {{ selected.pending }} 人 · 及格线
            {{ selected.passScore }} 分</span
          >
        </div>
        <ElButton link type="primary" @click="changeView('exams')"
          >返回考试汇总</ElButton
        >
      </div>
      <div class="status-tabs" role="tablist" aria-label="答卷状态">
        <button
          v-for="tab in tabs"
          :key="tab.value"
          role="tab"
          :aria-selected="status === tab.value"
          :class="{ active: status === tab.value }"
          @click="status = tab.value as ResultStatus | ''"
        >
          {{ tab.label }}<span>{{ tab.count }}</span>
        </button>
      </div>
      <ListTable
        table-key="exam-results-people"
        :data="visiblePeople"
        row-key="id"
        v-model:page="page"
        v-model:page-size="pageSize"
        v-loading="loading"
        @column-sort="page = 1"
       @filters-apply="applyFilterDraft(); page = 1; refresh()" @filters-reset="query = ''; examId = ''; status = ''; department = ''; includeChildren = true; page = 1; refresh(); resetFilterDraft()"><template #filter-prefix><ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search" @keyup.enter="applyFilterDraft(); page = 1; refresh()"
          v-model="filterDraft.query"
          placeholder="搜索员工、部门或考试"
          clearable
          class="results-search"
          aria-label="搜索考试成绩"
        />
<template data-filter-key="examId"
          ><ElSelect
            v-model="filterDraft.examId"
            filterable
            clearable
            placeholder="全部考试"
            aria-label="选择考试"
            class="exam-select"
            ><ElOption
              v-for="e in summaries"
              :key="e.id"
              :label="e.examName"
              :value="e.id" /></ElSelect
          ><DepartmentFilter data-filter-key="deptId" v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren" :departments="departments"  /></template></template>
        <ElTableColumn prop="employeeName" label="员工" min-width="115"
          ><template #default="{ row }"
            ><strong class="employee-name">{{
              row.employeeName
            }}</strong></template
          ></ElTableColumn
        >
        <ElTableColumn
          prop="department" :filter-keys="['department','deptId']" :filter-departments="departments"
          label="部门"
          min-width="130"
          show-overflow-tooltip
        />
        <ElTableColumn
          v-if="!examId"
          prop="examName"
          label="考试"
          min-width="280"
          show-overflow-tooltip
        />
        <ElTableColumn
          prop="status"
          label="答卷状态"
          :sort-labels="resultLabels"
          width="115"
          ><template #default="{ row }"
            ><ElTag :type="tone(row.status)" size="small">{{
              resultLabels[row.status as ResultStatus]
            }}</ElTag></template
          ></ElTableColumn
        >
        <ElTableColumn prop="score" label="成绩" min-width="140"
          ><template #default="{ row }"
            ><template v-if="row.score !== null"
              ><strong
                class="score-number"
                :class="row.passed ? 'success' : 'danger'"
                >{{ row.score }}</strong
              ><span class="secondary"> / 100</span></template
            ><template v-else-if="row.status === 'pending_review'"
              ><span class="warning">待人工评分</span>
              <div v-if="row.autoScore !== null" class="secondary">
                客观题 {{ row.autoScore }} 分
              </div></template
            ><span v-else class="zero">未生成</span></template
          ></ElTableColumn
        >
        <ElTableColumn
          prop="passed"
          label="考核结果"
          :sort-labels="{ true: '及格', false: '未及格' }"
          width="115"
          ><template #default="{ row }"
            ><ElTag
              v-if="row.passed !== null"
              :type="row.passed ? 'success' : 'danger'"
              size="small"
              effect="plain"
              >{{ row.passed ? '及格' : '未及格' }}</ElTag
            ><span v-else class="zero">—</span></template
          ></ElTableColumn
        >
        <ElTableColumn prop="submittedAt" label="交卷时间" min-width="175"
          ><template #default="{ row }">{{
            date(row.submittedAt)
          }}</template></ElTableColumn
        >
        <ElTableColumn label="操作" width="135" fixed="right"
          ><template #default="{ row }"
            ><ElButton
              v-if="
                row.attemptId &&
                ['submitted', 'pending_review'].includes(row.status)
              "
              link
              :type="row.status === 'pending_review' ? 'warning' : 'primary'"
              @click="review(row)"
              >{{
                row.status === 'pending_review' ? '阅卷' : '查看答卷'
              }}</ElButton
            ><span v-else class="zero">—</span></template
          ></ElTableColumn
        >
        <template #empty
          ><ElEmpty
            :description="
              rows.length ? '没有符合条件的人员' : '暂无可查看的考试成绩'
            "
            :image-size="60"
        /></template>
      </ListTable>
    </template>
    <div class="results-footer">
      <span>{{
        view === 'exams'
          ? '平均分、及格率仅统计已评分答卷；已交卷包含待阅卷。'
          : '仅展示有权查看的人员成绩。'
      }}</span
      >
    </div>
    <template #dialogs
      ><TrainingExamReview
        v-model="reviewOpen"
        :attempt-id="reviewId"
        @saved="refresh"
    /></template>
  </RbacPage>
</template>
<style scoped>
.rate-number {
  color: var(--el-color-primary);
}
:deep(.dense-table th .cell) {
  white-space: nowrap;
}
.results-heading {
  display: flex;
  align-items: center;
  gap: 8px 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.view-switch {
  display: flex;
  gap: 2px;
  max-width: 100%;
  overflow-x: auto;
  flex-shrink: 0;
  background: var(--el-fill-color-light);
  padding: 2px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 9px;
}
.view-switch button {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 3px 10px;
  white-space: nowrap;
  border-radius: 6px;
  font-size: 13px;
  color: var(--el-text-color-regular);
}
.view-switch button.active {
  background: var(--el-bg-color);
  color: var(--el-color-primary);
  box-shadow: 0 1px 4px #00000014;
}
.view-switch span {
  font-size: 12px;
  background: var(--el-fill-color);
  padding: 1px 6px;
  border-radius: 4px;
  font-variant-numeric: tabular-nums;
}
.pending-shortcut {
  color: var(--el-color-warning);
  background: var(--el-color-warning-light-9);
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 13px;
  white-space: nowrap;
  margin-left: auto;
}
.pending-shortcut span {
  margin-left: 10px;
}
.results-toolbar {
  display: contents;
}
.results-search {
  width: 240px;
}
.exam-select {
  width: 220px;
}
.department-select {
  width: 150px;
}
.exam-name {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
  color: var(--el-color-primary);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.7;
}
.secondary {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.6;
}
.ellipsis {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.zero {
  color: var(--el-text-color-placeholder);
}
.warning {
  color: var(--el-color-warning);
}
.danger {
  color: var(--el-color-danger);
}
.success {
  color: var(--el-color-success);
}
.score-number {
  font-size: 17px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
.employee-name {
  font-size: 13px;
  font-weight: 550;
}
.count-link {
  font-weight: 600;
}
.count-link:hover,
.exam-name:hover {
  text-decoration: underline;
}
.submission-count {
  display: flex;
  gap: 4px;
  align-items: baseline;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.submission-count b {
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.submission-count span,
.submission-count small {
  color: var(--el-text-color-secondary);
}
.submission-count small {
  margin-left: auto;
}
.mini-progress {
  height: 4px;
  background: var(--el-fill-color-darker);
  border-radius: 3px;
  margin: 5px 0;
  overflow: hidden;
}
.mini-progress i {
  display: block;
  height: 100%;
  background: var(--el-color-primary);
  border-radius: 3px;
}
.selected-exam {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 12px;
  margin-bottom: 8px;
  border: 1px solid var(--el-color-primary-light-8);
  background: var(--el-color-primary-light-9);
  border-radius: 8px;
}
.selected-exam strong {
  display: inline;
  font-size: 14px;
  line-height: 1.6;
}
.selected-exam span {
  display: inline;
  margin-left: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.status-tabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.status-tabs button {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 4px 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  font-size: 13px;
  color: var(--el-text-color-regular);
}
.status-tabs button.active {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
}
.status-tabs span {
  font-size: 11px;
  min-width: 18px;
  text-align: center;
  color: var(--el-text-color-secondary);
}
.status-tabs .active span {
  color: var(--el-color-primary);
}
.results-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin-top: 18px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.results-footer :deep(.el-pagination) {
  flex-wrap: wrap;
}
button {
  cursor: pointer;
}
button:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
@media (max-width: 800px) {
  .results-search,
  .exam-select,
  .department-select {
    width: 100%;
  }
  .selected-exam {
    align-items: flex-start;
  }
  .results-footer {
    align-items: flex-start;
  }
}
</style>
