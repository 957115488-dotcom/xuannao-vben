<script setup lang="ts">
import { ElTag } from 'element-plus';
const props = defineProps<{
  question: Record<string, any>;
  answers: string[];
  referenceAnswers?: string[];
  answerLabel?: string;
}>();
function referenceText() {
  return props.question.options.length
    ? props.question.options
        .filter((o: Record<string, any>) =>
          props.referenceAnswers?.includes(o.id),
        )
        .map((o: Record<string, any>) => o.text)
        .join('；')
    : props.referenceAnswers?.join(' / ');
}
</script>
<template>
  <div class="answer-content">
    <div v-if="question.options.length" class="paper-options">
      <div
        v-for="(option, i) in question.options"
        :key="option.id"
        class="paper-option"
        :class="{
          selected: answers.includes(option.id),
          correct: referenceAnswers?.includes(option.id),
          incorrect:
            referenceAnswers &&
            answers.includes(option.id) &&
            !referenceAnswers.includes(option.id),
        }"
      >
        <span
          class="option-marker"
          :class="{ multiple: question.kind === 'multiple' }"
          >{{ String.fromCharCode(65 + Number(i)) }}</span
        ><span class="option-text">{{ option.text }}</span
        ><ElTag v-if="answers.includes(option.id)" size="small" effect="plain"
          >已选</ElTag
        ><ElTag
          v-if="referenceAnswers?.includes(option.id)"
          size="small"
          type="success"
          effect="plain"
          >正确答案</ElTag
        >
      </div>
      <p v-if="!answers.length" class="unanswered">未作答</p>
    </div>
    <div v-else class="written-answer">
      <span>{{ answerLabel || '员工答案' }}</span>
      <p>{{ answers[0] || '未作答' }}</p>
    </div>
    <div v-if="referenceAnswers" class="reference-answer">
      <span>{{
        question.kind === 'short' ? '参考答案与评分要点' : '标准答案'
      }}</span>
      <p>{{ referenceText() }}</p>
    </div>
  </div>
</template>
<style scoped>
.paper-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  margin: 8px 0;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 7px;
  background: var(--el-fill-color-extra-light);
  font-size: 14px;
}
.option-marker {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid var(--el-border-color);
  background: var(--el-bg-color);
  flex-shrink: 0;
  font-size: 13px;
}
.option-marker.multiple {
  border-radius: 5px;
}
.option-text {
  flex: 1;
  min-width: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.8;
}
.selected {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}
.correct {
  border-color: var(--el-color-success-light-7);
  background: var(--el-color-success-light-9);
}
.incorrect {
  border-color: var(--el-color-danger-light-7);
  background: var(--el-color-danger-light-9);
}
.written-answer,
.reference-answer {
  padding: 14px 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  margin-top: 12px;
}
.written-answer {
  background: var(--el-fill-color-extra-light);
}
.reference-answer {
  border-color: var(--el-color-success-light-7);
  background: var(--el-color-success-light-9);
}
.written-answer span,
.reference-answer span,
.unanswered {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.written-answer p,
.reference-answer p {
  font-size: 14px;
  line-height: 1.8;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin-top: 8px;
}
@media (max-width: 600px) {
  .paper-option {
    flex-wrap: wrap;
  }
  .option-text {
    flex-basis: 70%;
  }
}
</style>
