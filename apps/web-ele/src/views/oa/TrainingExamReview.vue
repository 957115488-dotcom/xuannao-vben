<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { computed, ref, watch } from 'vue';
import {
  ElButton,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElTag,
} from 'element-plus';
import { requestClient } from '#/api/request';
import TrainingPaperLayout from './TrainingPaperLayout.vue';
import TrainingAnswerContent from './TrainingAnswerContent.vue';
const props = defineProps<{ attemptId: string }>();
const emit = defineEmits<{ saved: [] }>();
const open = defineModel<boolean>({ required: true });
type Row = Record<string, any>;
const data = ref<Row>(),
  loading = ref(false),
  saving = ref(false),
  error = ref('');
const reviews = ref<
  { questionId: string; score: number | undefined; comment: string }[]
>([]);
const pending = computed(() => data.value?.gradingStatus === 'pending');
const total = computed(
  () =>
    (data.value?.autoScore ?? data.value?.score ?? 0) +
    (pending.value ? reviews.value.reduce((n, r) => n + (r.score || 0), 0) : 0),
);
const layout = ref<InstanceType<typeof TrainingPaperLayout>>();
const graded = computed(
  () =>
    reviews.value.filter((r) => r.score !== undefined && r.score !== null)
      .length,
);
function questionScore(q: Row) {
  return q.kind === 'short'
    ? reviews.value.find((r) => r.questionId === q.id)?.score
    : data.value?.details.find((d: Row) => d.questionId === q.id)?.score;
}
const questionStates = computed(() =>
  Object.fromEntries(
    (data.value?.questions || []).map((q: Row) => {
      const score = questionScore(q);
      return [
        q.id,
        score === undefined || score === null
          ? { label: '待评分', tone: 'warning' }
          : {
              label: score + ' / ' + q.points + ' 分',
              tone:
                score === q.points
                  ? 'success'
                  : score === 0
                    ? 'danger'
                    : 'warning',
            },
      ];
    }),
  ),
);
watch(open, async (value) => {
  if (!value) return;
  loading.value = true;
  data.value = undefined;
  error.value = '';
  try {
    data.value = await requestClient.get(
      `/oa/learning/results/${props.attemptId}`,
    );
    reviews.value = data
      .value!.questions.filter((q: Row) => q.kind === 'short')
      .map((q: Row) => ({
        questionId: q.id,
        score: undefined,
        comment: '',
        ...data.value!.reviews?.find((r: Row) => r.questionId === q.id),
      }));
  } catch {
    error.value = '答卷加载失败，请关闭后重试';
  } finally {
    loading.value = false;
  }
});
async function save() {
  if (reviews.value.some((r) => r.score === undefined || r.score === null)) {
    const missing = reviews.value.find(
      (r) => r.score === undefined || r.score === null,
    );
    if (missing) layout.value?.focusQuestion(missing.questionId);
    ElMessage.warning('请完成所有简答题评分');
    return;
  }
  saving.value = true;
  try {
    await requestClient.put(`/oa/learning/results/${props.attemptId}`, {
      revision: data.value!.revision,
      reviews: reviews.value,
    });
    ElMessage.success('阅卷完成，成绩已生成');
    open.value = false;
    emit('saved');
  } catch {
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <ElDialog :read-only="!pending && !saving"
    v-model="open"
    :title="pending ? '评阅答卷' : '查看答卷'"
    width="min(1240px,96vw)"
    top="5vh"
    destroy-on-close

    :show-close="!saving"
    :close-on-press-escape="!saving"
    class="paper-review-dialog"
  >
    <div v-loading="loading" class="review-content">
      <p v-if="error">{{ error }}</p>
      <template v-if="data">
        <div class="review-topbar">
          <ElTag :type="pending ? 'warning' : 'success'">{{
            pending ? '待阅卷' : '已评分'
          }}</ElTag
          ><span v-if="pending"
            >简答题已评 {{ graded }} / {{ reviews.length }} 题</span
          ><span v-else
            >总分 {{ data.score }} / 100 ·
            {{ data.passed ? '及格' : '未及格' }}</span
          >
        </div>
        <TrainingPaperLayout
          ref="layout"
          :questions="data.questions"
          :title="data.examName"
          :score="pending ? total : data.score"
          :score-label="pending ? '预计总分' : '考试得分'"
          :progress="
            pending
              ? '简答题已评 ' + graded + ' / ' + reviews.length + ' 题'
              : '已完成全部评分'
          "
          :states="questionStates"
        >
          <template #identity
            ><span>姓名：{{ data.employeeName }}</span
            ><span>部门：{{ data.department }}</span></template
          >
          <template #question-status="{ question: q }"
            ><ElTag
              :type="
                questionScore(q) == null
                  ? 'warning'
                  : questionScore(q) === q.points
                    ? 'success'
                    : 'info'
              "
              effect="plain"
              >{{
                questionScore(q) == null ? '待评分' : '得分 ' + questionScore(q)
              }}</ElTag
            ></template
          >
          <template #question="{ question: q, index: i }">
            <TrainingAnswerContent
              :question="q"
              :answers="data.answers[q.id] || []"
              :reference-answers="q.answers"
            />
            <template v-if="q.kind === 'short'">
              <div
                v-for="r in reviews.filter((r) => r.questionId === q.id)"
                :key="r.questionId"
                class="review-fields"
              >
                <template v-if="pending"
                  ><label
                    >得分<ElInputNumber
                      v-model="r.score"
                      :min="0"
                      :max="q.points"
                      :precision="0"
                      :disabled="saving"
                      :aria-label="'第' + (Number(i) + 1) + '题得分'" /></label
                  ><label
                    >评语（选填）<ElInput
                      v-model="r.comment"
                      type="textarea"
                      :rows="3"
                      maxlength="2000"
                      :disabled="saving"
                      :aria-label="'第' + (Number(i) + 1) + '题评语'"
                      placeholder="填写评分说明" /></label
                ></template>
                <div v-else-if="r.comment" class="review-comment">
                  <span>阅卷评语</span>
                  <p>{{ r.comment }}</p>
                </div>
              </div>
            </template>
          </template>
        </TrainingPaperLayout>
      </template>
    </div>
    <template #footer
      ><span v-if="data" class="review-footer-summary"
        >{{ data.questions.length }} 题 ·
        {{ pending ? '预计总分 ' + total : '考试得分 ' + data.score }} 分</span
      ><ElButton :disabled="saving" @click="open = false">关闭</ElButton
      ><ElButton v-if="pending" type="primary" :loading="saving" @click="save"
        >完成阅卷</ElButton
      ></template
    >
  </ElDialog>
</template>
<style scoped>
.review-content {
  min-height: 100px;
}
.review-topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 16px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.review-fields {
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  gap: 20px;
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px dashed var(--el-border-color);
}
.review-fields label {
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
}
.review-comment {
  grid-column: 1/-1;
}
.review-comment span {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.review-comment p {
  font-size: 14px;
  line-height: 1.8;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin-top: 8px;
}
.review-footer-summary {
  float: left;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  line-height: 32px;
}
:global(.paper-review-dialog) {
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  margin-bottom: 0;
}
:global(.paper-review-dialog .el-dialog__body) {
  overflow: auto;
  min-height: 0;
}
:global(.paper-review-dialog .el-dialog__footer) {
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 16px;
}
@media (max-width: 600px) {
  .review-fields {
    grid-template-columns: 1fr;
  }
  .review-footer-summary {
    float: none;
    display: block;
    text-align: left;
  }
}
</style>
