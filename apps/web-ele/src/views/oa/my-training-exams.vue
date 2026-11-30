<script setup lang="ts">
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import {
  computed,
  onActivated,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElEmpty,
  ElInput,
  ElSelect,
  ElOption,
  ElMessage,
  ElMessageBox,
  ElRadio,
  ElRadioGroup,
  ElTag,
} from 'element-plus';
import { requestClient } from '#/api/request';
import TrainingPaperLayout from './TrainingPaperLayout.vue';
import TrainingAnswerContent from './TrainingAnswerContent.vue';
import RbacPage from '../rbac/RbacPage.vue';
type Row = Record<string, any>;
const route = useRoute(),
  router = useRouter();
const rows = ref<Row[]>([]),
  attempt = ref<Row>(),
  answers = ref<Record<string, string[]>>({}),
  open = ref(false),
  loading = ref(false),
  error = ref(''),
  saving = ref(false),
  submitting = ref(false),
  saveState = ref(''),
  dirty = ref(false),
  now = ref(Date.now());
let clockOffset = 0,
  debounce: ReturnType<typeof setTimeout> | undefined,
  timer: ReturnType<typeof setInterval> | undefined,
  queue = Promise.resolve();
const labels: Record<string, string> = {
  waiting: '未开始',
  available: '待答卷',
  answering: '答题中',
  submitted: '已交卷',
  missed: '缺考',
  pending_review: '待阅卷',
};
const remaining = computed(
  () =>
    Math.max(
      0,
      Math.ceil(
        (Date.parse(attempt.value?.deadline || '') -
          (now.value + clockOffset)) /
          1000,
      ),
    ) || 0,
);
const countdown = computed(
  () =>
    `${Math.floor(remaining.value / 60)}:${String(remaining.value % 60).padStart(2, '0')}`,
);
const done = computed(() => attempt.value?.status === 'submitted');
const answered = computed(
  () =>
    Object.values(answers.value).filter((v) => v.some((a) => a.trim())).length,
);
const questionStates = computed(() =>
  Object.fromEntries(
    (attempt.value?.questions || []).map((q: Row) => [
      q.id,
      {
        label: answers.value[q.id]?.some((a) => a.trim()) ? '已作答' : '未作答',
        tone: answers.value[q.id]?.some((a) => a.trim()) ? 'primary' : '',
      },
    ]),
  ),
);
const date = (value: string) =>
  new Date(value).toLocaleString('zh-CN', { hour12: false });
const listQuery = ref(''), listStatus = ref('');
const visible = computed(() => rows.value.filter(row => (!route.query.examId || row.id === route.query.examId) && (!listStatus.value || row.status === listStatus.value) && [row.name,row.trainingName].some(v => String(v || '').includes(listQuery.value.trim()))));
onActivated(() => void refresh());
watch(
  () => route.query.examId,
  () => void refresh(),
);
async function refresh() {
  loading.value = true;
  error.value = '';
  try {
    rows.value = (
      await requestClient.get<{ items: Row[] }>('/oa/learning/my-exams')
    ).items;
  } catch {
    error.value = '考试加载失败，请重试';
  } finally {
    loading.value = false;
  }
}
async function take(row: Row) {
  if (row.status === 'available') {
    try {
      await ElMessageBox.confirm(
        `开始后将计时，限时 ${row.durationMinutes} 分钟。确认开始考试？`,
        '开始考试',
        { confirmButtonText: '开始答卷', cancelButtonText: '取消' },
      );
    } catch {
      return;
    }
  }
  loading.value = true;
  try {
    attempt.value = await requestClient.post(`/oa/learning/take/${row.id}`);
    clockOffset = attempt.value!.serverNow - Date.now();
    answers.value = Object.fromEntries(
      attempt.value!.questions.map((q: Row) => [
        q.id,
        [...(attempt.value!.answers[q.id] || [])],
      ]),
    );
    dirty.value = false;
    saveState.value = '';
    now.value = Date.now();
    open.value = true;
  } catch {
  } finally {
    loading.value = false;
  }
}
function persist(submit = false) {
  const task = queue
    .catch(() => {})
    .then(async () => {
      if (!attempt.value || done.value) return;
      saving.value = true;
      const snapshot = JSON.parse(JSON.stringify(answers.value));
      try {
        const result = await requestClient.put<Row>(
          `/oa/learning/attempts/${attempt.value.id}`,
          {
            answers: snapshot,
            revision: attempt.value.revision,
            ...(submit ? { operation: 'submit' } : {}),
          },
        );
        attempt.value = result;
        clockOffset = result.serverNow - Date.now();
        if (result.status === 'submitted') {
          answers.value = result.answers;
          dirty.value = false;
          saveState.value = '已交卷';
          void refresh();
        } else {
          dirty.value =
            JSON.stringify(answers.value) !== JSON.stringify(snapshot);
          saveState.value = dirty.value ? '待保存' : '答案已保存';
        }
      } catch (e) {
        saveState.value = '答案保存失败，请重试';
        throw e;
      } finally {
        saving.value = false;
      }
    });
  queue = task;
  return task;
}
function changed() {
  dirty.value = true;
  saveState.value = '待保存';
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    void persist().catch(() => {});
  }, 400);
}
function single(id: string, value: unknown) {
  answers.value[id] = [String(value)];
  changed();
}
async function submit(automatic = false) {
  if (submitting.value || done.value) return;
  if (!automatic) {
    try {
      await ElMessageBox.confirm(
        `已答 ${answered.value} / ${attempt.value?.questions.length} 题，交卷后不可修改。`,
        '确认交卷',
        { confirmButtonText: '交卷', cancelButtonText: '继续作答' },
      );
    } catch {
      return;
    }
  }
  submitting.value = true;
  clearTimeout(debounce);
  try {
    await persist(true);
    ElMessage.success('试卷已提交');
  } catch {
  } finally {
    submitting.value = false;
  }
}
async function close() {
  clearTimeout(debounce);
  try {
    if (!done.value && dirty.value) await persist();
    await queue;
    open.value = false;
    await refresh();
  } catch {
    /* Keep the dialog open when unsaved answers fail. */
  }
}
async function beforeClose(done: () => void) {
  await close();
  if (!open.value) done();
}
function unload(event: BeforeUnloadEvent) {
  if (open.value && !done.value && dirty.value) {
    event.preventDefault();
    event.returnValue = '';
  }
}
onBeforeRouteLeave(async () => {
  if (open.value && !done.value) {
    await close();
    return !open.value;
  }
  return true;
});
onMounted(() => {
  void refresh();
  window.addEventListener('beforeunload', unload);
  timer = setInterval(() => {
    now.value = Date.now();
    if (
      open.value &&
      attempt.value &&
      !done.value &&
      remaining.value === 0 &&
      !submitting.value
    )
      void submit(true);
  }, 1000);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  clearTimeout(debounce);
  window.removeEventListener('beforeunload', unload);
});
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ listQuery, listStatus });
</script>
<template>
  <RbacPage
    title="我的考试"
    description="参加已安排的培训考试，查看自己的考试成绩。"
    :loading="loading"
    :error="error"
    @refresh="refresh"
  >
    <ElButton
      v-if="route.query.examId"
      style="margin-bottom: 16px"
      @click="router.replace({ path: route.path, query: {} })"
      >查看全部考试</ElButton
    >

    <ListTable table-key="my-training-exams-1" :data="visible" row-key="id"
       @filters-apply="applyFilterDraft(); refresh()" @filters-reset="listQuery = ''; listStatus = ''; refresh(); resetFilterDraft()">
<template #filter-prefix><ElInput data-filter-key="listQuery" :prefix-icon="actionIcons.search" @keyup.enter="applyFilterDraft(); refresh()" v-model="filterDraft.listQuery" clearable placeholder="搜索考试或培训" style="width:260px" />
<ElSelect data-filter-key="listStatus" v-model="filterDraft.listStatus" clearable placeholder="全部状态" style="width:150px"><ElOption v-for="(label,key) in labels" :key="key" :value="key" :label="label" /></ElSelect></template>
<ElTableColumn
        prop="name"
        label="考试名称"
        min-width="220" /><ElTableColumn
        prop="trainingName"
        label="培训"
        min-width="200" /><ElTableColumn
        :sort-keys="['startAt', 'endAt']"
        label="考试时间"
        min-width="240"
        ><template #default="{ row }"
          >{{ date(row.startAt) }}
          <div class="muted">至 {{ date(row.endAt) }}</div></template
        ></ElTableColumn
      ><ElTableColumn :sort-keys="['durationMinutes']" label="限时" width="100"
        ><template #default="{ row }"
          >{{ row.durationMinutes }} 分钟</template
        ></ElTableColumn
      ><ElTableColumn
        :sort-keys="['status']"
        :sort-labels="labels"
        label="状态"
        width="110"
        ><template #default="{ row }"
          ><ElTag>{{ labels[row.status] }}</ElTag></template
        ></ElTableColumn
      ><ElTableColumn :sort-keys="['score']" label="成绩" width="110"
        ><template #default="{ row }">{{
          row.score ?? '—'
        }}</template></ElTableColumn
      ><ElTableColumn label="操作" width="120" fixed="right"
        ><template #default="{ row }"
          ><ElButton
            v-if="
              [
                'available',
                'answering',
                'submitted',
                'pending_review',
              ].includes(row.status)
            "
            link
            type="primary"
            :disabled="loading"
            @click="take(row)"
            >{{
              ['submitted', 'pending_review'].includes(row.status)
                ? '查看答卷'
                : row.status === 'answering'
                  ? '继续答卷'
                  : '开始考试'
            }}</ElButton
          ><span v-else>—</span></template
        ></ElTableColumn
      ><template #empty
        ><ElEmpty description="暂无安排给你的考试" :image-size="60" /></template
    ></ListTable>
    <template #dialogs
      ><ElDialog :read-only="done && !submitting"
        v-model="open"
        :title="done ? '查看答卷' : '在线答题'"
        width="min(1240px,96vw)"
        destroy-on-close
        top="5vh"
        class="answer-dialog"

        :close-on-press-escape="!submitting"
        :show-close="!submitting"
        :before-close="beforeClose"
      >
        <div v-if="attempt" class="answer-body">
          <div class="answer-progress">
            <strong v-if="!done">剩余 {{ countdown }}</strong
            ><strong v-else-if="attempt.gradingStatus === 'pending'"
              >待阅卷 · 客观题 {{ attempt.autoScore }} 分</strong
            ><strong v-else
              >成绩 {{ attempt.score }} 分 ·
              {{ attempt.passed ? '及格' : '未及格' }}</strong
            ><span>已答 {{ answered }} / {{ attempt.questions.length }} 题</span
            ><span class="muted">{{ saveState }}</span>
          </div>
          <ElAlert
            v-if="saveState.includes('失败')"
            type="error"
            :title="saveState"
            :closable="false"
            ><ElButton link type="primary" @click="persist().catch(() => {})"
              >重试保存</ElButton
            ></ElAlert
          >
          <TrainingPaperLayout
            :questions="attempt.questions"
            :title="attempt.name"
            :score="
              done
                ? attempt.gradingStatus === 'pending'
                  ? '—'
                  : attempt.score
                : 100
            "
            :score-label="
              done
                ? attempt.gradingStatus === 'pending'
                  ? '等待阅卷'
                  : '考试得分'
                : '试卷总分'
            "
            :progress="
              '已答 ' + answered + ' / ' + attempt.questions.length + ' 题'
            "
            :states="questionStates"
          >
            <template #identity
              ><span>{{ done ? '已交卷' : '考试进行中' }}</span
              ><span>及格分数：{{ attempt.passScore }} 分</span></template
            >
            <template #question="{ question: q }">
              <template v-if="done"
                ><TrainingAnswerContent
                  :question="q"
                  :answers="answers[q.id] || []"
                  :reference-answers="q.correctAnswers"
                  answer-label="我的答案"
                />
                <div
                  v-for="r in (attempt.reviews || []).filter(
                    (r: Row) => r.questionId === q.id,
                  )"
                  :key="r.questionId"
                  class="graded-answer"
                >
                  <ElTag>得分 {{ r.score }} / {{ q.points }}</ElTag>
                  <p v-if="r.comment">阅卷评语：{{ r.comment }}</p>
                </div></template
              >
              <template v-else>
                <ElInput
                  v-if="q.kind === 'blank' || q.kind === 'short'"
                  :model-value="answers[q.id]?.[0] || ''"
                  :type="q.kind === 'short' ? 'textarea' : 'text'"
                  :rows="5"
                  :maxlength="q.kind === 'short' ? 4000 : 200"
                  show-word-limit
                  :disabled="done || submitting"
                  :placeholder="
                    q.kind === 'short' ? '请填写你的作答内容' : '请填写答案'
                  "
                  @update:model-value="(v) => single(q.id, v)"
                />
                <ElCheckboxGroup
                  v-else-if="q.kind === 'multiple'"
                  v-model="answers[q.id]"
                  :disabled="done || submitting"
                  class="answer-options"
                  @change="changed"
                  ><ElCheckbox
                    v-for="(o, oi) in q.options"
                    :key="o.id"
                    :value="o.id"
                    >{{
                      String.fromCharCode(65 + Number(oi)) + '. ' + o.text
                    }}</ElCheckbox
                  ></ElCheckboxGroup
                >
                <ElRadioGroup
                  v-else
                  :model-value="answers[q.id]?.[0]"
                  :disabled="done || submitting"
                  class="answer-options"
                  @update:model-value="(value) => single(q.id, value)"
                  ><ElRadio
                    v-for="(o, oi) in q.options"
                    :key="o.id"
                    :value="o.id"
                    >{{
                      String.fromCharCode(65 + Number(oi)) + '. ' + o.text
                    }}</ElRadio
                  ></ElRadioGroup
                >
              </template>
            </template>
          </TrainingPaperLayout>
        </div>
        <template #footer
          ><ElButton :disabled="submitting || saving" @click="close">{{
            done ? '关闭' : '保存并暂离'
          }}</ElButton
          ><ElButton
            v-if="!done"
            type="primary"
            :loading="submitting"
            @click="submit(false)"
            >交卷</ElButton
          ></template
        >
      </ElDialog></template
    >
  </RbacPage>
</template>
<style scoped>
.exam-list-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.muted,
small {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.answer-progress {
  display: flex;
  gap: 20px;
  align-items: center;
  flex-wrap: wrap;
  padding: 0 0 16px;
  font-size: 13px;
}
.answer-options {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
}
.answer-options :deep(.el-checkbox),
.answer-options :deep(.el-radio) {
  height: auto;
  min-height: 32px;
  margin: 0;
  padding: 10px 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 7px;
  background: var(--el-fill-color-extra-light);
}
.answer-options :deep(.is-checked) {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}
.graded-answer {
  margin-top: 16px;
  font-size: 13px;
}
.graded-answer p {
  margin-top: 10px;
  white-space: pre-wrap;
  line-height: 1.8;
}
.answer-options :deep(.el-checkbox__label),
.answer-options :deep(.el-radio__label) {
  white-space: normal;
  line-height: 1.6;
}
.correct-answer {
  margin-top: 14px;
  color: var(--el-color-success);
  font-size: 13px;
}
:global(.answer-dialog) {
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  margin-bottom: 0;
}
:global(.answer-dialog .el-dialog__body) {
  overflow: auto;
  min-height: 0;
}
:global(.answer-dialog .el-dialog__footer) {
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 16px;
}
</style>
