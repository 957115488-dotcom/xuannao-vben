<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { ElTag } from 'element-plus';
import { kindNames, type QuestionKind } from './paper-model';
type Question = {
  id: string;
  title: string;
  kind: QuestionKind;
  points: number;
  [key: string]: any;
};
const props = defineProps<{
  questions: Question[];
  title: string;
  score: string | number;
  scoreLabel: string;
  progress: string;
  states: Record<string, { label: string; tone: string }>;
}>();
const pane = ref<HTMLElement>(),
  active = ref('');
const summary = computed(() =>
  Object.entries(kindNames)
    .map(([kind, label]) => ({
      label,
      count: props.questions.filter((q) => q.kind === kind).length,
    }))
    .filter((s) => s.count),
);
watch(
  () => props.questions.map((q) => q.id).join('|'),
  () => {
    active.value = props.questions[0]?.id || '';
    void nextTick(() => pane.value?.scrollTo({ top: 0 }));
  },
  { immediate: true },
);
function focusQuestion(id: string) {
  const card = Array.from(
    pane.value?.querySelectorAll<HTMLElement>('[data-question]') || [],
  ).find((e) => e.dataset.question === id);
  if (!card || !pane.value) return;
  active.value = id;
  pane.value.scrollTo({
    top:
      pane.value.scrollTop +
      card.getBoundingClientRect().top -
      pane.value.getBoundingClientRect().top -
      12,
    behavior: 'smooth',
  });
}
function scrolled() {
  if (!pane.value) return;
  const top = pane.value.getBoundingClientRect().top;
  const cards = Array.from(
    pane.value.querySelectorAll<HTMLElement>('[data-question]'),
  );
  const current = cards.find(
    (card) => card.getBoundingClientRect().bottom > top + 60,
  );
  if (current) active.value = current.dataset.question || '';
}
defineExpose({ focusQuestion });
</script>
<template>
  <div class="paper-workspace">
    <aside class="paper-outline" aria-label="试题目录">
      <div class="outline-heading">
        <strong>试题目录</strong><span>{{ questions.length }} 题</span>
      </div>
      <div class="paper-score">
        <span>{{ scoreLabel }}</span>
        <div>
          <strong>{{ score }}</strong
          ><span>/ 100 分</span>
        </div>
      </div>
      <div class="type-summary">
        <span v-for="s in summary" :key="s.label"
          >{{ s.label }} <b>{{ s.count }}</b></span
        >
      </div>
      <nav class="outline-list" aria-label="跳转题目">
        <button
          v-for="(q, i) in questions"
          :key="q.id"
          type="button"
          :class="{ active: active === q.id }"
          :aria-current="active === q.id ? 'true' : undefined"
          :title="q.title"
          @click="focusQuestion(q.id)"
        >
          <span class="outline-number">{{ i + 1 }}</span
          ><span class="outline-name"
            >{{ q.title
            }}<small
              >{{ kindNames[q.kind] }} · {{ q.points }} 分 ·
              {{ states[q.id]?.label }}</small
            ></span
          ><span class="question-dot" :class="states[q.id]?.tone" />
        </button>
      </nav>
      <div class="outline-footer">{{ progress }}</div>
    </aside>
    <main ref="pane" class="paper-canvas" @scroll.passive="scrolled">
      <header class="paper-cover">
        <h2>{{ title }}</h2>
        <p>共 {{ questions.length }} 题 · 满分 100 分</p>
        <div class="exam-identity"><slot name="identity" /></div>
      </header>
      <section
        v-for="(q, i) in questions"
        :key="q.id"
        :data-question="q.id"
        class="paper-question"
        @focusin="active = q.id"
      >
        <div class="paper-question-heading">
          <div class="question-heading-title">
            <span class="question-number">{{
              String(i + 1).padStart(2, '0')
            }}</span
            ><ElTag effect="plain">{{ kindNames[q.kind] }}</ElTag
            ><span class="points">{{ q.points }} 分</span>
          </div>
          <slot name="question-status" :question="q" :index="i" />
        </div>
        <h3 class="preview-title">{{ q.title }}</h3>
        <slot name="question" :question="q" :index="i" />
      </section>
      <div class="paper-end">共 {{ questions.length }} 题 · 满分 100 分</div>
    </main>
  </div>
</template>
<style scoped>
.paper-workspace {
  display: grid;
  grid-template-columns: 230px minmax(0, 1fr);
  height: 62vh;
  min-height: 320px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  overflow: hidden;
  color: var(--el-text-color-primary);
}
.paper-outline {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--el-fill-color-extra-light);
  border-right: 1px solid var(--el-border-color-lighter);
}
.outline-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 18px 16px 6px;
}
.outline-heading span,
.paper-score span {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.paper-score {
  padding: 8px 16px;
  color: var(--el-color-primary);
}
.paper-score strong {
  font-size: 30px;
  font-variant-numeric: tabular-nums;
  margin-right: 7px;
}
.type-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 16px 16px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.type-summary b {
  color: var(--el-text-color-primary);
}
.outline-list {
  flex: 1;
  overflow: auto;
  padding: 0 8px;
}
.outline-list button {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 11px 8px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: inherit;
  margin-bottom: 4px;
}
.outline-list button:hover,
.outline-list button.active {
  border-color: var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
}
.outline-list button:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}
.outline-number {
  font-size: 12px;
  min-width: 22px;
  color: var(--el-text-color-secondary);
}
.outline-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}
.outline-name small {
  display: block;
  margin-top: 5px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
.question-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--el-text-color-placeholder);
  flex-shrink: 0;
}
.question-dot.success {
  background: var(--el-color-success);
}
.question-dot.warning {
  background: var(--el-color-warning);
}
.question-dot.danger {
  background: var(--el-color-danger);
}
.question-dot.primary {
  background: var(--el-color-primary);
}
.outline-footer {
  padding: 12px 16px;
  border-top: 1px solid var(--el-border-color-lighter);
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.paper-canvas {
  position: relative;
  overflow: auto;
  padding: 24px;
  background: var(--el-fill-color-light);
}
.paper-cover,
.paper-question {
  padding: 24px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  margin-bottom: 16px;
}
.paper-cover {
  border-top: 3px solid var(--el-color-primary);
}
.paper-cover h2 {
  text-align: center;
  font-size: 23px;
  font-weight: 600;
  line-height: 1.5;
  margin: 14px 0;
  overflow-wrap: anywhere;
}
.paper-cover p {
  text-align: center;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.exam-identity {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  border-top: 1px dashed var(--el-border-color);
  padding-top: 18px;
  margin-top: 22px;
  font-size: 13px;
}
.paper-question-heading,
.question-heading-title {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.paper-question-heading {
  justify-content: space-between;
  margin-bottom: 18px;
}
.question-number {
  font-size: 21px;
  font-weight: 650;
  color: var(--el-color-primary);
  font-variant-numeric: tabular-nums;
}
.points {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.preview-title {
  font-size: 16px;
  font-weight: 500;
  line-height: 1.8;
  white-space: pre-wrap;
  margin-bottom: 18px;
  overflow-wrap: anywhere;
}
.paper-end {
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  padding: 12px;
}
@media (max-width: 850px) {
  .paper-workspace {
    grid-template-columns: 170px minmax(0, 1fr);
  }
  .paper-canvas {
    padding: 12px;
  }
  .paper-cover,
  .paper-question {
    padding: 16px;
  }
}
@media (max-width: 600px) {
  .paper-workspace {
    display: flex;
    flex-direction: column;
  }
  .paper-outline {
    max-height: 150px;
    border-right: 0;
    border-bottom: 1px solid var(--el-border-color);
  }
  .paper-score,
  .type-summary,
  .outline-footer {
    display: none;
  }
  .outline-list {
    display: flex;
    flex: none;
    padding: 6px;
  }
  .outline-list button {
    width: 155px;
    flex-shrink: 0;
  }
  .paper-canvas {
    flex: 1;
    min-height: 0;
  }
  .paper-cover h2 {
    font-size: 18px;
  }
}
</style>
