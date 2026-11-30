<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { computed, nextTick, ref, watch } from 'vue';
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
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  ElTag,
} from 'element-plus';
import {
  kindNames,
  newQuestion,
  questionErrors,
  type PaperQuestion,
  type QuestionKind,
} from './paper-model';
import {
  createPaperTemplate,
  readPaperWorkbook,
  type PaperImport,
} from './paper-import';
import { downloadBlob } from './xlsx';

const model = defineModel<Record<string, any>>({ required: true });
const props = defineProps<{ readonly: boolean; busy: boolean }>();
const questions = computed<PaperQuestion[]>(() => model.value.questions || []);
const total = computed(() =>
  questions.value.reduce((n, q) => n + Number(q.points || 0), 0),
);
const completed = computed(
  () => questions.value.filter((q) => !questionErrors(q).length).length,
);
const preview = ref(props.readonly),
  answersVisible = ref(false),
  active = ref(questions.value[0]?.id || '');
const attempted = ref(false),
  pane = ref<HTMLElement>(),
  upload = ref<HTMLInputElement>();
const importing = ref(false),
  importOpen = ref(false),
  imported = ref<PaperImport>(),
  importError = ref(''),
  importName = ref('');
const importMode = ref<'replace' | 'append'>('replace');
const resultingCount = computed(
  () =>
    (imported.value?.questions.length || 0) +
    (importMode.value === 'append' ? questions.value.length : 0),
);
const resultingTotal = computed(
  () =>
    (imported.value?.total || 0) +
    (importMode.value === 'append' ? total.value : 0),
);
const summary = computed(() =>
  Object.entries(kindNames).map(([kind, label]) => ({
    kind,
    label,
    count: questions.value.filter((q) => q.kind === kind).length,
  })),
);
function downloadTemplate() {
  downloadBlob(createPaperTemplate(), '试卷导入模板.xlsx');
}
async function focusQuestion(id: string) {
  active.value = id;
  await nextTick();
  const card = Array.from(
    pane.value?.querySelectorAll<HTMLElement>('[data-question]') || [],
  ).find((e) => e.dataset.question === id);
  if (card && pane.value)
    pane.value.scrollTo({
      top:
        pane.value.scrollTop +
        card.getBoundingClientRect().top -
        pane.value.getBoundingClientRect().top -
        12,
      behavior: 'smooth',
    });
}
watch(preview, async () => {
  await nextTick();
  pane.value?.scrollTo({ top: 0, behavior: 'instant' });
});
function add(kind: QuestionKind) {
  if (questions.value.length >= 200) {
    ElMessage.warning('每张试卷最多200题');
    return;
  }
  const q = newQuestion(kind);
  questions.value.push(q);
  preview.value = false;
  void focusQuestion(q.id);
}
function addOption(q: PaperQuestion) {
  q.options.push({ id: crypto.randomUUID(), text: '' });
}
function changeKind(q: PaperQuestion) {
  q.answers = [];
  if (
    ['blank', 'short', 'boolean'].includes(q.kind) ||
    !q.options.length ||
    q.options.some((o) => o.id === 'true' || o.id === 'false')
  )
    q.options = newQuestion(q.kind).options;
}
function choose(q: PaperQuestion, id: string) {
  if (props.readonly || props.busy) return;
  q.answers =
    q.kind === 'multiple'
      ? q.answers.includes(id)
        ? q.answers.filter((a) => a !== id)
        : [...q.answers, id]
      : [id];
}
function move(index: number, direction: number) {
  const target = index + direction;
  if (target < 0 || target >= questions.value.length) return;
  const [q] = questions.value.splice(index, 1);
  questions.value.splice(target, 0, q!);
  void focusQuestion(q!.id);
}
function duplicate(q: PaperQuestion, index: number) {
  if (questions.value.length >= 200) {
    ElMessage.warning('每张试卷最多200题');
    return;
  }
  const copy = JSON.parse(JSON.stringify(q));
  copy.id = crypto.randomUUID();
  questions.value.splice(index + 1, 0, copy);
  void focusQuestion(copy.id);
}
function remove(index: number) {
  questions.value.splice(index, 1);
  active.value =
    questions.value[Math.min(index, questions.value.length - 1)]?.id || '';
}
function validate() {
  attempted.value = true;
  if (!String(model.value.name || '').trim()) {
    ElMessage.warning('请填写试卷名称');
    preview.value = false;
    return false;
  }
  if (!questions.value.length || questions.value.length > 200) {
    ElMessage.warning('试卷需要1～200道题');
    return false;
  }
  const invalid = questions.value.find((q) => questionErrors(q).length);
  if (invalid) {
    preview.value = false;
    void focusQuestion(invalid.id);
    ElMessage.warning(
      `第${questions.value.indexOf(invalid) + 1}题：${questionErrors(invalid)[0]}`,
    );
    return false;
  }
  if (total.value !== 100) {
    ElMessage.warning(`当前总分${total.value}分，请调整为100分后保存`);
    return false;
  }
  return true;
}
async function selectedFile(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0];
  input.value = '';
  if (!file) return;
  importOpen.value = true;
  importing.value = true;
  imported.value = undefined;
  importError.value = '';
  importName.value = file.name;
  importMode.value = questions.value.some(
    (q) => q.title.trim() || q.options.some((o) => o.text.trim()),
  )
    ? 'append'
    : 'replace';
  try {
    if (!/\.xlsx$/i.test(file.name))
      throw new Error('请选择 Excel/WPS 保存的 .xlsx 文件');
    if (file.size > 10 * 1024 * 1024)
      throw new Error('文件超过10 MB，请移除图片等非试题内容');
    imported.value = readPaperWorkbook(
      new Uint8Array(await file.arrayBuffer()),
    );
  } catch (e) {
    importError.value =
      e instanceof Error ? e.message : '文件读取失败，请重新选择';
  } finally {
    importing.value = false;
  }
}
function applyImport() {
  if (
    !imported.value ||
    imported.value.issues.length ||
    resultingCount.value > 200 ||
    props.readonly ||
    props.busy
  )
    return;
  const next = imported.value.questions;
  model.value = {
    ...model.value,
    name:
      importMode.value === 'replace' || !model.value.name
        ? imported.value.name
        : model.value.name,
    questions:
      importMode.value === 'replace' ? next : [...questions.value, ...next],
  };
  importOpen.value = false;
  preview.value = false;
  attempted.value = false;
  void focusQuestion(next[0]?.id || '');
  ElMessage.success(`已导入${next.length}道题，保存后生效`);
}
defineExpose({
  validate,
  downloadTemplate,
  startImport: () => upload.value?.click(),
});
</script>
<template>
  <div class="paper-editor">
    <div class="paper-topbar">
      <ElRadioGroup v-model="preview" size="small" aria-label="试卷视图">
        <ElRadioButton v-if="!readonly" :value="false">编辑试卷</ElRadioButton
        ><ElRadioButton :value="true">试卷预览</ElRadioButton>
      </ElRadioGroup>
      <div class="paper-tools">
        <template v-if="preview"
          ><span>参考答案</span
          ><ElSwitch v-model="answersVisible" aria-label="显示参考答案"
        /></template>
        <ElButton v-if="!readonly" :disabled="busy" @click="downloadTemplate"
          >下载导入模板</ElButton
        ><FilePreviewButton v-if="!readonly" name="试卷导入模板.xlsx" :load="createPaperTemplate" />
        <ElButton
          v-if="!readonly"
          :disabled="busy"
          type="primary"
          plain
          @click="upload?.click()"
          >导入试题</ElButton
        >
        <input
          ref="upload"
          type="file"
          accept=".xlsx"
          hidden
          @change="selectedFile"
        />
      </div>
    </div>
    <div class="paper-workspace">
      <aside class="paper-outline">
        <div class="outline-heading">
          <strong>试题目录</strong><span>{{ questions.length }} 题</span>
        </div>
        <div class="paper-score" :class="{ 'score-invalid': total !== 100 }">
          <strong>{{ total }}</strong
          ><span>/ 100 分</span>
        </div>
        <div class="type-summary">
          <span v-for="s in summary" :key="s.kind"
            >{{ s.label }} <b>{{ s.count }}</b></span
          >
        </div>
        <div class="outline-list">
          <button
            v-for="(q, i) in questions"
            :key="q.id"
            type="button"
            :class="{
              active: active === q.id,
              invalid: attempted && questionErrors(q).length,
            }"
            @click="focusQuestion(q.id)"
          >
            <span class="outline-number">{{ i + 1 }}</span
            ><span class="outline-name"
              >{{ q.title || '待填写题干'
              }}<small
                >{{ kindNames[q.kind] }} · {{ q.points || 0 }} 分</small
              ></span
            >
            <span
              class="question-dot"
              :class="{ complete: !questionErrors(q).length }"
              :title="questionErrors(q).length ? '待完善' : '已完善'"
            />
          </button>
          <ElEmpty
            v-if="!questions.length"
            description="尚未添加题目"
            :image-size="48"
          />
        </div>
        <div class="outline-footer">
          已完善 {{ completed }} / {{ questions.length }} 题
        </div>
      </aside>
      <main ref="pane" class="paper-canvas" :class="{ 'is-preview': preview }">
        <header class="paper-cover">
          <div class="paper-cover-label">
            {{ readonly ? '试卷详情' : '培训考核试卷' }}
          </div>
          <template v-if="preview"
            ><h2>{{ model.name || '未命名试卷' }}</h2>
            <p>共 {{ questions.length }} 题 · 满分 {{ total }} 分</p>
            <div class="exam-identity">
              姓名：________________　　部门：________________
            </div></template
          >
          <ElForm v-else label-position="top" :disabled="busy"
            ><ElFormItem
              label="试卷名称"
              required
              :error="attempted && !model.name?.trim() ? '请填写试卷名称' : ''"
              ><ElInput
                v-model="model.name"
                maxlength="200"
                placeholder="例如：信息安全培训结业测验"
                size="large" /></ElFormItem
          ></ElForm>
        </header>
        <div v-if="!preview && !readonly" class="add-question-bar">
          <strong>添加试题</strong
          ><ElButton
            v-for="(label, kind) in kindNames"
            :key="kind"
            :disabled="busy || questions.length >= 200"
            @click="add(kind)"
            >＋ {{ label }}</ElButton
          >
        </div>
        <section
          v-for="(q, index) in questions"
          :key="q.id"
          :data-question="q.id"
          class="paper-question"
          :class="{ 'has-errors': attempted && questionErrors(q).length }"
          @focusin="active = q.id"
        >
          <div class="paper-question-heading">
            <div class="question-heading-title">
              <span class="question-number">{{
                String(index + 1).padStart(2, '0')
              }}</span
              ><ElTag effect="plain">{{ kindNames[q.kind] }}</ElTag
              ><span v-if="preview" class="points">{{ q.points }} 分</span>
            </div>
            <div v-if="!preview && !readonly" class="question-actions">
              <ElButton
                link
                :disabled="busy || index === 0"
                :aria-label="`上移第${index + 1}题`"
                @click="move(index, -1)"
                >上移</ElButton
              ><ElButton
                link
                :disabled="busy || index === questions.length - 1"
                :aria-label="`下移第${index + 1}题`"
                @click="move(index, 1)"
                >下移</ElButton
              ><ElButton link :disabled="busy" @click="duplicate(q, index)"
                >复制</ElButton
              ><ElButton
                link
                type="danger"
                :disabled="busy"
                :aria-label="`删除第${index + 1}题`"
                @click="remove(index)"
                >删除</ElButton
              >
            </div>
          </div>
          <template v-if="preview"
            ><h3 class="preview-title">{{ q.title || '未填写题干' }}</h3>
            <div
              v-if="q.kind === 'blank' || q.kind === 'short'"
              class="text-answer-preview"
              :class="{ essay: q.kind === 'short' }"
            >
              {{
                answersVisible
                  ? q.answers.join(' / ')
                  : q.kind === 'blank'
                    ? '答案：________________________'
                    : '请在此处作答'
              }}
            </div>
            <div
              v-for="(option, oi) in q.options"
              :key="option.id"
              class="preview-option"
              :class="{
                correct: answersVisible && q.answers.includes(option.id),
              }"
            >
              <span>{{
                q.kind === 'boolean' ? '○' : String.fromCharCode(65 + oi) + '.'
              }}</span
              ><span>{{ option.text || '未填写选项' }}</span
              ><b v-if="answersVisible && q.answers.includes(option.id)">✓</b>
            </div></template
          >
          <ElForm v-else label-position="top" :disabled="readonly || busy">
            <div class="question-settings">
              <ElFormItem label="题型"
                ><ElSelect v-model="q.kind" @change="changeKind(q)"
                  ><ElOption
                    v-for="(label, kind) in kindNames"
                    :key="kind"
                    :value="kind"
                    :label="label" /></ElSelect></ElFormItem
              ><ElFormItem label="分值"
                ><ElInputNumber
                  v-model="q.points"
                  :min="1"
                  :max="100"
                  :precision="0"
                  controls-position="right"
                  :aria-label="`第${index + 1}题分值`"
              /></ElFormItem>
            </div>
            <ElFormItem label="题干" required
              ><ElInput
                v-model="q.title"
                type="textarea"
                :autosize="{ minRows: 2, maxRows: 8 }"
                maxlength="4000"
                placeholder="请输入完整题目"
                :aria-label="`第${index + 1}题题干`"
            /></ElFormItem>
            <ElFormItem
              v-if="q.kind === 'blank' || q.kind === 'short'"
              :label="
                q.kind === 'blank'
                  ? '标准答案（等价答案用 | 分隔）'
                  : '参考答案与评分要点'
              "
              required
            >
              <ElInput
                :model-value="q.answers.join(q.kind === 'blank' ? '|' : '')"
                type="textarea"
                :rows="q.kind === 'short' ? 5 : 2"
                :maxlength="q.kind === 'short' ? 4000 : 2010"
                @update:model-value="
                  (v) => (q.answers = q.kind === 'blank' ? v.split('|') : [v])
                "
              />
            </ElFormItem>
            <div
              v-if="q.kind === 'blank' || q.kind === 'short'"
              class="text-answer-note"
            >
              {{
                q.kind === 'blank'
                  ? '每题填写一个空的答案；任一等价答案匹配即得分，忽略大小写、全半角及首尾空格。'
                  : '交卷后由管理员在考试成绩中人工阅卷。'
              }}
            </div>
            <div v-if="q.options.length" class="options-heading">
              <strong>选项与答案</strong
              ><span>{{
                q.kind === 'multiple'
                  ? '可多选，至少选中两个正确答案'
                  : '点击左侧标记设置正确答案'
              }}</span>
            </div>
            <div
              v-for="(option, oi) in q.options"
              :key="option.id"
              class="paper-option"
              :class="{ correct: q.answers.includes(option.id) }"
            >
              <button
                type="button"
                class="answer-marker"
                :class="{ multiple: q.kind === 'multiple' }"
                :disabled="readonly || busy"
                :aria-pressed="q.answers.includes(option.id)"
                :aria-label="`第${index + 1}题选项${String.fromCharCode(65 + oi)}设为正确答案`"
                @click="choose(q, option.id)"
              >
                {{
                  q.answers.includes(option.id)
                    ? '✓'
                    : String.fromCharCode(65 + oi)
                }}
              </button>
              <span v-if="q.kind === 'boolean'" class="boolean-option">{{
                option.text
              }}</span
              ><ElInput
                v-else
                v-model="option.text"
                maxlength="1000"
                :placeholder="`选项 ${String.fromCharCode(65 + oi)} 内容`"
                :aria-label="`第${index + 1}题选项${String.fromCharCode(65 + oi)}`"
              />
              <span v-if="q.answers.includes(option.id)" class="answer-label"
                >正确答案</span
              >
              <ElButton
                v-if="q.kind !== 'boolean' && q.options.length > 2"
                link
                :disabled="busy"
                :aria-label="`移除第${index + 1}题选项${String.fromCharCode(65 + oi)}`"
                @click="
                  q.options.splice(oi, 1);
                  q.answers = q.answers.filter((a) => a !== option.id);
                "
                >移除</ElButton
              >
            </div>
            <ElButton
              v-if="
                ['single', 'multiple'].includes(q.kind) && q.options.length < 10
              "
              link
              type="primary"
              @click="addOption(q)"
              >＋ 添加选项</ElButton
            >
            <div
              v-if="attempted && questionErrors(q).length"
              class="question-errors"
            >
              {{ questionErrors(q).join('；') }}
            </div>
          </ElForm>
        </section>
        <ElEmpty
          v-if="!questions.length"
          description="添加题目，或从模板导入试题"
          :image-size="64"
        />
        <div class="paper-end">
          共 {{ questions.length }} 题 · 合计 {{ total }} 分
        </div>
      </main>
    </div>
    <ElDialog
      v-model="importOpen"
      title="导入试题"
      width="min(900px,94vw)"
      append-to-body
      :close-on-click-modal="false"
      class="paper-import-dialog"
    >
      <div class="import-file">
        <strong>{{ importName }}</strong
        ><ElButton :loading="importing" @click="upload?.click()"
          >重新选择文件</ElButton
        >
      </div>
      <ElAlert
        v-if="importError"
        :title="importError"
        type="error"
        :closable="false"
      />
      <template v-if="imported">
        <div class="import-summary">
          <strong>{{ imported.name || '未填写试卷名称' }}</strong
          ><span>{{ imported.questions.length }} 道题</span
          ><span>{{ imported.total }} 分</span
          ><ElTag :type="imported.issues.length ? 'danger' : 'success'">{{
            imported.issues.length
              ? `${imported.issues.length} 处需修正`
              : '题目校验通过'
          }}</ElTag>
        </div>
        <div v-if="imported.issues.length" class="import-errors">
          <div v-for="(issue, i) in imported.issues" :key="i">
            <b>{{ issue.row ? `第 ${issue.row} 行` : '整张试卷' }}</b> ·
            {{ issue.message }}
          </div>
        </div>
        <div v-else class="import-preview">
          <div v-for="(q, i) in imported.questions" :key="q.id">
            <span>{{ i + 1 }}</span
            ><ElTag size="small">{{ kindNames[q.kind] }}</ElTag>
            <p>{{ q.title }}</p>
            <strong>{{ q.points }} 分</strong>
          </div>
        </div>
        <div class="import-mode">
          <strong>导入方式</strong
          ><ElRadioGroup v-model="importMode"
            ><ElRadioButton value="replace">替换当前试卷</ElRadioButton
            ><ElRadioButton value="append"
              >追加到当前试卷</ElRadioButton
            ></ElRadioGroup
          >
        </div>
        <ElAlert
          v-if="resultingCount > 200"
          title="合并后超过200题，请选择替换或减少题目"
          type="error"
          :closable="false"
        />
        <ElAlert
          v-else-if="resultingTotal !== 100"
          :title="`导入后共${resultingCount}题、${resultingTotal}分；请在编辑器中调整为100分后保存。`"
          type="warning"
          :closable="false"
        />
        <p v-if="importMode === 'replace'" class="import-hint">
          确认后将替换当前名称和题目，点击“保存试卷”后才写入系统。
        </p>
      </template>
      <template #footer
        ><ElButton @click="importOpen = false">取消</ElButton
        ><ElButton
          type="primary"
          :disabled="
            importing ||
            !imported ||
            !!imported.issues.length ||
            resultingCount > 200
          "
          @click="applyImport"
          >{{ importMode === 'replace' ? '确认替换' : '确认追加' }}</ElButton
        ></template
      >
    </ElDialog>
  </div>
</template>
<style scoped>
.text-answer-preview {
  padding: 18px;
  white-space: pre-wrap;
  line-height: 1.8;
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
}
.text-answer-preview.essay {
  min-height: 150px;
}
.text-answer-note {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  margin-top: 8px;
}
.paper-editor {
  color: var(--el-text-color-primary);
}
.paper-topbar,
.paper-tools,
.outline-heading,
.paper-question-heading,
.question-heading-title,
.question-actions,
.options-heading,
.import-file,
.import-summary,
.import-mode {
  display: flex;
  align-items: center;
  gap: 12px;
}
.paper-topbar {
  justify-content: space-between;
  padding: 0 0 16px;
  flex-wrap: wrap;
}
.paper-tools {
  gap: 10px;
  font-size: 13px;
}
.paper-tools :deep(.el-button + .el-button) {
  margin-left: 0;
}
.paper-workspace {
  display: grid;
  grid-template-columns: 230px minmax(0, 1fr);
  height: 62vh;
  min-height: 320px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  overflow: hidden;
}
.paper-outline {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--el-fill-color-extra-light);
  border-right: 1px solid var(--el-border-color-lighter);
}
.outline-heading {
  justify-content: space-between;
  padding: 18px 16px 6px;
}
.outline-heading span {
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
.paper-score span {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.score-invalid strong {
  color: var(--el-color-warning);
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
  margin-left: 3px;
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
.outline-list button.active {
  border-color: var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
}
.outline-list button.invalid {
  border-color: var(--el-color-danger-light-7);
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
  background: var(--el-color-warning);
  flex-shrink: 0;
}
.question-dot.complete {
  background: var(--el-color-success);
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
  scroll-behavior: smooth;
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
.paper-cover-label {
  font-size: 12px;
  letter-spacing: 2px;
  color: var(--el-text-color-secondary);
  margin-bottom: 14px;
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
  text-align: center;
  border-top: 1px dashed var(--el-border-color);
  padding-top: 18px;
  margin-top: 22px;
  font-size: 13px;
}
.paper-cover :deep(.el-form-item) {
  margin-bottom: 0;
}
.add-question-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 18px 0;
}
.add-question-bar strong {
  margin-right: auto;
  font-size: 14px;
}
.add-question-bar :deep(.el-button + .el-button) {
  margin-left: 0;
}
.paper-question-heading {
  justify-content: space-between;
  margin-bottom: 18px;
  flex-wrap: wrap;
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
.question-actions {
  gap: 0;
}
.question-actions :deep(.el-button) {
  font-size: 12px;
}
.question-settings {
  display: flex;
  gap: 16px;
}
.question-settings :deep(.el-select) {
  width: 140px;
}
.question-settings :deep(.el-input-number) {
  width: 130px;
}
.options-heading {
  margin-bottom: 10px;
  font-size: 13px;
  flex-wrap: wrap;
}
.options-heading span {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.paper-option {
  display: flex;
  align-items: center;
  gap: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 7px;
  padding: 9px 12px;
  margin: 8px 0;
  background: var(--el-fill-color-extra-light);
}
.paper-option.correct {
  background: var(--el-color-success-light-9);
  border-color: var(--el-color-success-light-7);
}
.answer-marker {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid var(--el-border-color);
  background: var(--el-bg-color);
  flex-shrink: 0;
  cursor: pointer;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.answer-marker.multiple {
  border-radius: 5px;
}
.correct .answer-marker {
  background: var(--el-color-success);
  border-color: var(--el-color-success);
  color: white;
}
.answer-marker:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
.boolean-option {
  flex: 1;
}
.answer-label {
  white-space: nowrap;
  font-size: 11px;
  color: var(--el-color-success);
}
.paper-option :deep(.el-input) {
  flex: 1;
  min-width: 0;
}
.paper-option :deep(.el-button) {
  font-size: 12px;
}
.has-errors {
  border-color: var(--el-color-danger-light-5);
}
.question-errors {
  margin-top: 12px;
  color: var(--el-color-danger);
  font-size: 12px;
}
.preview-title {
  font-size: 16px;
  font-weight: 500;
  line-height: 1.8;
  white-space: pre-wrap;
  margin-bottom: 18px;
  overflow-wrap: anywhere;
}
.preview-option {
  display: flex;
  gap: 12px;
  line-height: 1.8;
  padding: 10px 12px;
  margin: 5px 0;
  border-radius: 6px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.preview-option span:nth-child(2) {
  flex: 1;
}
.preview-option.correct {
  background: var(--el-color-success-light-9);
  color: var(--el-color-success);
}
.paper-end {
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  padding: 12px;
}
.import-file {
  justify-content: space-between;
  margin-bottom: 20px;
}
.import-summary {
  padding: 14px;
  background: var(--el-fill-color-light);
  border-radius: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.import-summary strong {
  margin-right: auto;
}
.import-errors,
.import-preview {
  max-height: 35vh;
  overflow: auto;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
}
.import-errors {
  padding: 12px 16px;
  color: var(--el-color-danger);
  font-size: 13px;
  line-height: 2;
}
.import-preview > div {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 13px;
}
.import-preview p {
  flex: 1;
  line-height: 1.6;
}
.import-preview strong {
  white-space: nowrap;
}
.import-mode {
  margin: 18px 0;
  flex-wrap: wrap;
}
.import-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-top: 12px;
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
  .answer-label {
    display: none;
  }
}
@media (max-width: 600px) {
  .paper-outline {
    display: none;
  }
  .paper-workspace {
    grid-template-columns: 1fr;
  }
  .paper-topbar {
    gap: 10px;
  }
  .paper-tools {
    flex-wrap: wrap;
  }
  .question-actions {
    flex-wrap: wrap;
  }
  .question-settings {
    gap: 10px;
  }
}
.paper-canvas.is-preview {
  background: var(--el-bg-color);
}
.paper-canvas.is-preview .paper-question {
  border: 0;
  border-radius: 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  margin-bottom: 0;
}
</style>
