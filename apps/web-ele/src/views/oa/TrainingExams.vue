<script setup lang="ts">
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, nextTick, onMounted, ref } from 'vue';
import {
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElDatePicker,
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
} from 'element-plus';
import { requestClient } from '#/api/request';
import RbacPage from '../rbac/RbacPage.vue';
import { downloadBlob, downloadXlsx } from './xlsx';
import TrainingExamReview from './TrainingExamReview.vue';
const reviewOpen = ref(false),
  reviewId = ref('');
function review(row: Row) {
  reviewId.value = row.attemptId;
  reviewOpen.value = true;
}
import TrainingPaperEditor from './TrainingPaperEditor.vue';
import { newQuestion } from './paper-model';
import { createPaperTemplate } from './paper-import';
const paperEditor = ref<InstanceType<typeof TrainingPaperEditor>>();
function downloadTemplate() {
  downloadBlob(createPaperTemplate(), '试卷导入模板.xlsx');
}
function importPaper() {
  open();
  void nextTick(() => paperEditor.value?.startImport());
}

type Row = Record<string, any>;
const props = defineProps<{ mode: 'papers' | 'exams' | 'results' }>();
const title = computed(
  () =>
    ({ papers: '试卷管理', exams: '考试安排', results: '考试成绩' })[
      props.mode
    ],
);
const rows = ref<Row[]>([]),
  papers = ref<Row[]>([]),
  context = ref<Row>({ trainings: [], canManage: false });
const loading = ref(false),
  saving = ref(false),
  error = ref(''),
  query = ref(''),
  dialog = ref(false),
  form = ref<Row>({}),
  current = ref<Row>();
const listStatus = ref(''), listMonth = ref('');
const visible = computed(() =>
  rows.value.filter((r) =>
    (!listStatus.value || r.status === listStatus.value) && (!listMonth.value || String(r.startAt).startsWith(listMonth.value)) && [r.name, r.examName, r.trainingName, r.employeeName, r.department].some(
      (v) => String(v || '').includes(query.value.trim()),
    ),
  ),
);
const training = computed(() =>
  context.value.trainings.find((r: Row) => r.id === form.value.trainingId),
);
const total = computed(
  () =>
    form.value.questions?.reduce(
      (n: number, q: Row) => n + Number(q.points || 0),
      0,
    ) || 0,
);
const readonly = computed(() => ['published','cancelled'].includes(current.value?.status || ''));
const statuses: Record<string, string> = {
  cancelled: '已取消',
  draft: '草稿',
  published: '已发布',
  not_started: '未答卷',
  answering: '答题中',
  submitted: '已交卷',
  missed: '缺考',
  pending_review: '待阅卷',
};
const date = (v: string) =>
  v ? new Date(v).toLocaleString('zh-CN', { hour12: false }) : '—';
async function refresh() {
  loading.value = true;
  error.value = '';
  try {
    context.value = await requestClient.get('/oa/learning/context');
    rows.value = (
      await requestClient.get<{ items: Row[] }>(`/oa/learning/${props.mode}`)
    ).items;
    if (props.mode === 'exams' && context.value.canManage)
      papers.value = (
        await requestClient.get<{ items: Row[] }>('/oa/learning/papers')
      ).items.filter((r) => r.status === 'published');
  } catch {
    error.value = '加载失败，请重试';
  } finally {
    loading.value = false;
  }
}
function open(row?: Row) {
  current.value = row;
  form.value = row
    ? JSON.parse(JSON.stringify(row))
    : props.mode === 'papers'
      ? { name: '', questions: [newQuestion('single', 100)] }
      : {
          name: '',
          trainingId: '',
          paperId: '',
          startAt: '',
          endAt: '',
          durationMinutes: 60,
          passScore: 60,
          employeeIds: [],
        };
  dialog.value = true;
}
function selectTraining() {
  form.value.employeeIds =
    training.value?.participants
      .filter((p: Row) => p.canLogin)
      .map((p: Row) => p.employeeId) || [];
  if (training.value) {
    const start = Math.max(
      Date.now() + 3600_000,
      Date.parse(training.value.endAt),
    );
    form.value.startAt = new Date(start).toISOString();
    form.value.endAt = new Date(start + 7200_000).toISOString();
  }
}
async function save() {
  if (saving.value || readonly.value) return;
  if (props.mode === 'papers' && !paperEditor.value?.validate()) return;
  saving.value = true;
  try {
    const body =
      props.mode === 'papers'
        ? { name: form.value.name, questions: form.value.questions }
        : {
            name: form.value.name,
            trainingId: form.value.trainingId,
            paperId: form.value.paperId,
            startAt: form.value.startAt,
            endAt: form.value.endAt,
            durationMinutes: form.value.durationMinutes,
            passScore: form.value.passScore,
            employeeIds: form.value.employeeIds,
          };
    if (current.value)
      await requestClient.put(
        `/oa/learning/${props.mode}/${current.value.id}`,
        { ...body, revision: current.value.revision },
      );
    else await requestClient.post(`/oa/learning/${props.mode}`, body);
    ElMessage.success('已保存');
    dialog.value = false;
    await refresh();
  } catch {
    /* client validation */
  } finally {
    saving.value = false;
  }
}
async function publish(row: Row) {
  try {
    await ElMessageBox.confirm(
      props.mode === 'papers'
        ? '发布后试卷不可修改，可复制为新试卷继续编辑。'
        : '发布后考试安排不可修改，参训员工可在考试时间内答卷。',
      '确认发布',
      { confirmButtonText: '发布', cancelButtonText: '取消' },
    );
  } catch {
    return;
  }
  saving.value = true;
  try {
    await requestClient.put(`/oa/learning/${props.mode}/${row.id}`, {
      operation: 'publish',
      revision: row.revision,
    });
    ElMessage.success('已发布');
    await refresh();
  } catch {
  } finally {
    saving.value = false;
  }
}
async function copy(row: Row) {
  saving.value = true;
  try {
    await requestClient.post(`/oa/learning/papers/${row.id}/copy`);
    await refresh();
    ElMessage.success('已复制为草稿');
  } catch {
  } finally {
    saving.value = false;
  }
}
async function cancelDraft(row: Row) {
  try {
    await ElMessageBox.confirm('作废后保留记录，不可继续修改或发布。', '作废草稿', { confirmButtonText: '确认作废', cancelButtonText: '取消' });
  } catch { return; }
  saving.value = true;
  try {
    await requestClient.put(`/oa/learning/${props.mode}/${row.id}`, { operation: 'cancel', revision: row.revision });
    ElMessage.success('草稿已作废');
    await refresh();
  } catch { /* request client displays server errors */ }
  finally { saving.value = false; }
}
function exportResults() {
  downloadXlsx(
    '考试成绩',
    '考试成绩',
    [
      '考试名称',
      '培训',
      '员工',
      '部门',
      '答卷状态',
      '成绩',
      '结果',
      '交卷时间',
    ],
    visible.value.map((r) => [
      r.examName,
      r.trainingName,
      r.employeeName,
      r.department,
      statuses[r.status],
      r.score ?? '',
      r.passed === null ? '' : r.passed ? '及格' : '未及格',
      date(r.submittedAt),
    ]),
  );
}
onMounted(refresh);
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ query, listStatus, listMonth });
</script>
<template>
  <RbacPage
    :title="title"
    :description="
      mode === 'papers'
        ? '维护考试试卷、题目和标准答案。'
        : mode === 'exams'
          ? '关联培训和试卷，安排考试时间与参试人员。'
          : '查看在线答卷生成的成绩。'
    "
    :loading="loading"
    :error="error"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton
        v-if="mode === 'papers' && context.canManage"
        @click="downloadTemplate"
        >下载导入模板</ElButton
      ><FilePreviewButton v-if="mode === 'papers' && context.canManage" name="试卷导入模板.xlsx" :load="createPaperTemplate" /><ElButton
        v-if="mode === 'papers' && context.canManage"
        @click="importPaper"
        >导入试卷</ElButton
      ><ElButton
        v-if="mode !== 'results' && context.canManage"
        type="primary"
        @click="open()"
        >{{ mode === 'papers' ? '新增试卷' : '安排考试' }}</ElButton
      ><ElButton :icon="actionIcons.download" v-if="mode === 'results' && rows.length" @click="exportResults"
        >导出成绩</ElButton
      ></template
    >

    <ListTable
      table-key="TrainingExams-1"
      :data="visible"
      row-key="id"
      v-loading="loading"
     @filters-apply="applyFilterDraft(); refresh()" @filters-reset="query = ''; listStatus = ''; listMonth = ''; refresh(); resetFilterDraft()">
<template #filter-prefix><ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search" @keyup.enter="applyFilterDraft(); refresh()"
      v-model="filterDraft.query"
      placeholder="搜索名称、培训或员工"
      clearable
      class="learning-search"
    />
<ElSelect data-filter-key="listStatus" v-model="filterDraft.listStatus" clearable placeholder="全部状态" style="width:140px"><ElOption v-for="(label,key) in (mode === 'results' ? statuses : {draft: statuses.draft, published: statuses.published, cancelled: statuses.cancelled})" :key="key" :label="label" :value="key" /></ElSelect>
<ElDatePicker data-filter-key="listMonth" v-if="mode === 'exams'" v-model="filterDraft.listMonth" type="month" value-format="YYYY-MM" placeholder="考试月份" style="width:160px" /></template>

      <template v-if="mode === 'papers'">
        <ElTableColumn
          prop="name"
          label="试卷名称"
          min-width="220"
        /><ElTableColumn
          :sort-keys="['questions']"
          :sort-value="(row) => `${row.questions.length} 题 / 100 分`"
          label="题目 / 总分"
          width="140"
          ><template #default="{ row }"
            >{{ row.questions.length }} 题 / 100 分</template
          ></ElTableColumn
        >
      </template>
      <template v-else-if="mode === 'exams'">
        <ElTableColumn
          prop="name"
          label="考试名称"
          min-width="180"
        /><ElTableColumn
          prop="trainingName"
          label="关联培训"
          min-width="180"
        /><ElTableColumn prop="paperName" label="试卷" min-width="150" />
        <ElTableColumn
          :sort-keys="['startAt', 'endAt', 'durationMinutes']"
          label="考试时间"
          min-width="240"
          ><template #default="{ row }"
            >{{ date(row.startAt) }}
            <div class="muted">
              至 {{ date(row.endAt) }} · 限时 {{ row.durationMinutes }} 分钟
            </div></template
          ></ElTableColumn
        >
        <ElTableColumn
          :sort-keys="['submitted', 'employeeIds']"
          :sort-value="(row) => `${row.submitted} / ${row.employeeIds.length}`"
          label="已交卷 / 参试"
          width="120"
          ><template #default="{ row }"
            >{{ row.submitted }} / {{ row.employeeIds.length }}</template
          ></ElTableColumn
        >
      </template>
      <template v-else>
        <ElTableColumn
          prop="examName"
          label="考试"
          min-width="180"
        /><ElTableColumn
          prop="trainingName"
          label="培训"
          min-width="180"
        /><ElTableColumn
          prop="employeeName"
          label="员工"
          width="100"
        /><ElTableColumn prop="department" label="部门" min-width="140" />
        <ElTableColumn :sort-keys="['score']" label="成绩" width="90"
          ><template #default="{ row }">{{
            row.score ?? '—'
          }}</template></ElTableColumn
        ><ElTableColumn
          :sort-keys="['passed']"
          :sort-labels="{ true: '及格', false: '未及格' }"
          label="结果"
          width="100"
          ><template #default="{ row }"
            ><ElTag
              v-if="row.passed !== null"
              :type="row.passed ? 'success' : 'danger'"
              >{{ row.passed ? '及格' : '未及格' }}</ElTag
            ><span v-else>—</span></template
          ></ElTableColumn
        ><ElTableColumn
          :sort-keys="['submittedAt']"
          label="交卷时间"
          min-width="180"
          ><template #default="{ row }">{{
            date(row.submittedAt)
          }}</template></ElTableColumn
        >
      </template>
      <ElTableColumn
        :sort-keys="['status']"
        :sort-labels="statuses"
        label="状态"
        width="110"
        ><template #default="{ row }"
          ><ElTag
            :type="
              row.status === 'published' || row.status === 'submitted'
                ? 'success'
                : 'info'
            "
            >{{ statuses[row.status] }}</ElTag
          ></template
        ></ElTableColumn
      >
      <ElTableColumn
        v-if="mode !== 'results'"
        label="操作"
        width="260"
        fixed="right"
        ><template #default="{ row }"
          ><ElButton :icon="row.status === 'draft' ? actionIcons.edit : actionIcons.view" link type="primary" @click="open(row)">{{
            row.status === 'draft' ? '编辑' : '查看详情'
          }}</ElButton
          ><ElButton
            v-if="row.status === 'draft'"
            link
            type="primary"
            :disabled="saving"
            @click="publish(row)"
            >发布</ElButton
          ><ElButton v-if="row.status === 'draft'" link type="danger" :disabled="saving" @click="cancelDraft(row)">作废草稿</ElButton
          ><ElButton
            v-if="mode === 'papers'"
            link
            type="primary"
            :disabled="saving"
            @click="copy(row)"
            >复制</ElButton
          ></template
        ></ElTableColumn
      >
      <ElTableColumn
        v-if="mode === 'results'"
        label="操作"
        width="120"
        fixed="right"
        ><template #default="{ row }"
          ><ElButton
            v-if="
              row.attemptId &&
              ['submitted', 'pending_review'].includes(row.status)
            "
            link
            type="primary"
            @click="review(row)"
            >{{
              row.status === 'pending_review' ? '阅卷' : '查看答卷'
            }}</ElButton
          ></template
        ></ElTableColumn
      >
      <template #empty
        ><ElEmpty
          :description="context.canManage ? '暂无数据' : '暂无可访问的考试数据'"
          :image-size="60"
      /></template>
    </ListTable>
    <template #dialogs
      ><TrainingExamReview
        v-model="reviewOpen"
        :attempt-id="reviewId"
        @saved="refresh"
      /><ElDialog :read-only="readonly && !saving"
        v-model="dialog"
        :title="`${readonly ? '查看' : current ? '编辑' : '新增'}${mode === 'papers' ? '试卷' : '考试'}`"
        :width="mode === 'papers' ? 'min(1240px,96vw)' : 'min(920px,95vw)'"
        destroy-on-close
        top="5vh"
        class="learning-dialog"

        :show-close="!saving"
        :close-on-press-escape="!saving"
      >
        <TrainingPaperEditor
          v-if="mode === 'papers'"
          ref="paperEditor"
          v-model="form"
          :readonly="readonly"
          :busy="saving"
        />
        <ElForm v-else label-position="top" :disabled="readonly || saving">
          <ElFormItem label="考试名称" required
            ><ElInput v-model="form.name" maxlength="200"
          /></ElFormItem>
          <div class="learning-grid">
            <ElFormItem label="关联培训" required
              ><ElSelect
                v-model="form.trainingId"
                filterable
                @change="selectTraining"
                ><ElOption
                  v-for="t in context.trainings"
                  :key="t.id"
                  :value="t.id"
                  :label="t.name" /></ElSelect
            ></ElFormItem>
            <ElFormItem label="已发布试卷" required
              ><ElSelect v-model="form.paperId" filterable
                ><ElOption
                  v-for="p in papers"
                  :key="p.id"
                  :value="p.id"
                  :label="p.name" /></ElSelect
            ></ElFormItem>
            <ElFormItem label="考试开始" required
              ><ElDatePicker
                v-model="form.startAt"
                type="datetime"
                format="YYYY-MM-DD HH:mm"
                value-format="YYYY-MM-DDTHH:mm:ssZ"
                style="width: 100%" /></ElFormItem
            ><ElFormItem label="考试结束" required
              ><ElDatePicker
                v-model="form.endAt"
                type="datetime"
                format="YYYY-MM-DD HH:mm"
                value-format="YYYY-MM-DDTHH:mm:ssZ"
                style="width: 100%"
            /></ElFormItem>
            <ElFormItem label="答题限时（分钟）"
              ><ElInputNumber
                v-model="form.durationMinutes"
                :min="1"
                :max="480" /></ElFormItem
            ><ElFormItem label="及格分数"
              ><ElInputNumber v-model="form.passScore" :min="0" :max="100"
            /></ElFormItem>
          </div>
          <ElFormItem label="参试人员" required
            ><ElCheckboxGroup v-model="form.employeeIds" class="exam-targets"
              ><ElCheckbox
                v-for="p in training?.participants || []"
                :key="p.employeeId"
                :value="p.employeeId"
                :disabled="!p.canLogin"
                >{{ p.name }} · {{ p.department
                }}{{ p.canLogin ? '' : '（未关联登录账号）' }}</ElCheckbox
              ></ElCheckboxGroup
            ></ElFormItem
          >
        </ElForm>
        <template #footer
          ><span v-if="mode === 'papers'" class="paper-footer-summary"
            >{{ form.questions?.length || 0 }} 题 · 合计 {{ total }} 分
            <ElTag v-if="total !== 100" type="warning" size="small"
              >需调整至 100 分</ElTag
            ></span
          ><ElButton :disabled="saving" @click="dialog = false">关闭</ElButton
          ><ElButton
            v-if="!readonly"
            type="primary"
            :loading="saving"
            @click="save"
            >{{ mode === 'papers' ? '保存试卷' : '保存' }}</ElButton
          ></template
        >
      </ElDialog></template
    >
  </RbacPage>
</template>
<style scoped>
.learning-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.learning-toolbar .learning-search { margin-bottom: 0; }
.learning-search {
  max-width: 360px;
  margin-bottom: 18px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  margin-top: 5px;
}
.learning-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 20px;
}
.paper-footer-summary {
  float: left;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  line-height: 32px;
}
.exam-targets {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-height: 260px;
  overflow: auto;
}
.exam-targets :deep(.el-checkbox) {
  margin: 0;
  min-height: 32px;
}
.exam-targets :deep(.el-checkbox__label) {
  white-space: normal;
}
:global(.learning-dialog) {
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  margin-bottom: 0;
}
:global(.learning-dialog .el-dialog__body) {
  overflow: auto;
  min-height: 0;
}
:global(.learning-dialog .el-dialog__footer) {
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 16px;
}
@media (max-width: 640px) {
  .learning-grid {
    grid-template-columns: 1fr;
  }
}
</style>
