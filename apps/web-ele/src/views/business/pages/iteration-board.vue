<script setup lang="ts">
import { bt } from '#/locales/business';
import { preferences } from '@vben/preferences';
import { computed, onActivated, onMounted, ref } from 'vue';
import {selectedResearchProduct as productId} from '../research-product-selection';
import ResearchRecordDialog from '../ResearchRecordDialog.vue';
import {
  ElButton,
  ElSelect,
  ElOption,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInputNumber,
  ElDatePicker,
  ElMessage,
  ElMessageBox,
} from 'element-plus';
import { businessApi, type BusinessRow, type BusinessContext } from '#/api/business';
import { allResearchRows } from '../research-data';
const recordDialog = ref<InstanceType<typeof ResearchRecordDialog>>();
const productOptions=ref<BusinessContext['relations']['productId']>([]);
const canCreateIteration=ref(false),canCreateTask=ref(false);
const iterations = ref<BusinessRow[]>([]),
  tasks = ref<BusinessRow[]>([]),
  selected = ref(''),
  loading = ref(false),
  failure = ref(''),
  saving = ref(false),
  editing = ref<BusinessRow>();
const assignment = ref({
  iterationId: '',
  startDate: '',
  dueDate: '',
  estimatedHours: 0,
});
const columns = [
  { status: 'draft', label: '待开始' },
  { status: 'active', label: '开发中' },
  { status: 'review', label: '待验收' },
  { status: 'completed', label: '已完成' },
];
const current = computed(() =>
  iterations.value.find((r) => r.id === selected.value),
);
const scoped = computed(() =>
  tasks.value.filter(
    (r) => r.iterationId === selected.value && r.status !== 'cancelled',
  ),
);
const used = computed(() =>
  scoped.value.reduce(
    (n, r) => n + (typeof r.estimatedHours === 'number' ? r.estimatedHours : 0),
    0,
  ),
);
const unknown = computed(() =>
  scoped.value.some((r) => typeof r.estimatedHours !== 'number'),
);
const unplanned = computed(() =>
  tasks.value.filter(
    (r) =>
      !r.iterationId && !['cancelled', 'completed'].includes(r.status || ''),
  ),
);
let loadId=0, loadedProduct='';
onActivated(()=>{if(loadedProduct&&loadedProduct!==productId.value)void load();});
async function load() {
  const ticket=++loadId;
  loading.value = true;
  failure.value = '';
  try {
    const [iterationContext,taskContext]=await Promise.all([businessApi.context('iterations'),businessApi.context('tasks')]);
    if(ticket!==loadId)return;
    productOptions.value=iterationContext.relations.productId||[];
    canCreateIteration.value=iterationContext.create.allowed;canCreateTask.value=taskContext.create.allowed;
    if(!productOptions.value.some(p=>p.id===productId.value))productId.value=productOptions.value.find(p=>(iterationContext.productCounts?.[p.id]||0)>0)?.id||productOptions.value[0]?.id||'';
    if(!productId.value){iterations.value=[];tasks.value=[];return;}
    const params={businessFilters:JSON.stringify({productId:productId.value})};
    const [i, t] = await Promise.all([
      allResearchRows('iterations',params),
      allResearchRows('tasks',params),
    ]);
    if(ticket!==loadId)return;
    loadedProduct=productId.value;
    iterations.value = i.filter(r => r.status !== 'cancelled');
    tasks.value = t;
    if (!iterations.value.some((r) => r.id === selected.value))
      selected.value = iterations.value.find(r=>r.status==='active')?.id || iterations.value.find(r=>r.status==='draft')?.id || iterations.value[0]?.id || '';
  } catch {
    failure.value = '加载失败，请重试';
  } finally {
    if(ticket===loadId)loading.value = false;
  }
}
function canSchedule(row: BusinessRow) {
  return ['iterationId', 'releaseId', 'startDate', 'dueDate', 'estimatedHours']
    .every((key) => row._access.writable.includes(key));
}
function edit(row: BusinessRow) {
  if (!canSchedule(row)) return;
  editing.value = row;
  assignment.value = {
    iterationId: row.iterationId || selected.value,
    startDate: row.startDate || current.value?.startDate || '',
    dueDate: row.dueDate || current.value?.dueDate || '',
    estimatedHours:
      typeof row.estimatedHours === 'number' ? row.estimatedHours : 0,
  };
}
async function save() {
  if (!editing.value) return;
  saving.value = true;
  try {
    const iteration = iterations.value.find(
      (i) => i.id === assignment.value.iterationId,
    );
    if (!iteration) {
      ElMessage.warning(bt('请选择迭代'));
      return;
    }
    await businessApi.save('tasks', editing.value.id, {
      version: editing.value.version,
      ...assignment.value,
      releaseId: iteration.releaseId,
    });
    editing.value = undefined;
    await load();
    ElMessage.success(bt('排期已保存'));
  } finally {
    saving.value = false;
  }
}
async function advance(row: BusinessRow, action: string) {
  try {
    const { value } = await ElMessageBox.prompt(bt('填写办理说明'), bt('推进任务'), {
      confirmButtonText: bt('确定'), cancelButtonText: bt('取消'),
      inputValidator: (v) => !!v?.trim() || bt('请填写办理说明'),
    });
    saving.value = true;
    await businessApi.transition('tasks', row.id, {
      version: row.version,
      action,
      note: value,
    });
    await load();
  } catch {
  } finally {
    saving.value = false;
  }
}
function detail(key: string, id?: string) {
  void recordDialog.value?.show(key,id,undefined,{productId:productId.value,...(key==='tasks'&&current.value&&['draft','active'].includes(current.value.status||'')?{iterationId:current.value.id,releaseId:current.value.releaseId}: {})});
}
onMounted(load);
</script>
<template>
  <section class="planning" v-loading="loading" :style="{'--planning-footer-height':`${preferences.footer.enable ? preferences.footer.height : 0}px`}">
    <header>
      <div>
        <h1>{{ bt("迭代排期与看板") }}</h1>
      </div>
      <div>
        <ElButton @click="load">{{ bt("刷新") }}</ElButton
        ><ElButton v-if="canCreateIteration" :disabled="!productId" @click="detail('iterations')">{{ bt("新增迭代") }}</ElButton
        ><ElButton v-if="canCreateTask" :disabled="!productId" type="primary" @click="detail('tasks')"
          >{{ bt("新增研发任务") }}</ElButton
        >
      </div>
    </header>
    <p v-if="failure" role="alert">{{ bt(failure) }}</p>
    <div class="board-panel">
    <div class="plan-bar">
      <ElSelect v-model="productId" :aria-label="bt('选择产品')" :placeholder="bt('选择产品')" filterable style="width:220px" @change="load"><ElOption v-for="product in productOptions" :key="product.id" :label="product.name" :value="product.id" /></ElSelect>
      <ElSelect
        v-model="selected"
        :aria-label="bt('选择迭代')"
        :placeholder="bt('选择迭代')"
        style="width: 260px"
        ><ElOption
          v-for="i in iterations"
          :key="i.id"
          :label="i.name || bt('未命名迭代')"
          :value="i.id" /></ElSelect
      ><template v-if="current"
        ><span>{{ current.startDate }} — {{ current.dueDate }}</span
        ><span
          >{{ bt('当前可见任务 {used}h / 团队容量 {capacity}h', {used, capacity: typeof current.capacityHours === 'number' ? current.capacityHours : bt('不可见')}) }} {{ unknown ? bt('（部分工时不可见）') : '' }}</span
        ><ElButton link @click="detail('iterations', current.id)"
          >{{ bt("查看详情") }}</ElButton
        ></template
      >
    </div>
    <div class="layout">
      <aside>
        <h2>{{ bt("待排期任务") }}<small>{{ unplanned.length }}</small>
        </h2>
        <p>{{ bt("来自授权范围内的现有研发任务") }}</p>
        <article v-for="task in unplanned" :key="task.id">
          <strong>{{ task.name }}</strong>
          <p>{{ task._memberNames?.[task.assigneeId] || bt('待指派 / 不可见') }}</p>
          <ElButton
            size="small"
            v-if="canSchedule(task)"
            :disabled="!current"
            @click="edit(task)"
            >{{ bt("安排迭代") }}</ElButton
          ><ElButton size="small" link @click="detail('tasks', task.id)"
            >{{ bt("详情") }}</ElButton
          >
        </article>
        <p v-if="!unplanned.length">{{ bt("暂无待排期任务") }}</p>
      </aside>
      <main>
        <div v-for="col in columns" :key="col.status" class="column">
          <h2>
            {{ bt(col.label) }}
            <small>{{
              scoped.filter((t) => t.status === col.status).length
            }}</small>
          </h2>
          <article
            v-for="task in scoped.filter((t) => t.status === col.status)"
            :key="task.id"
          >
            <strong>{{ task.name }}</strong>
            <p>
              {{ task._memberNames?.[task.assigneeId] || bt('待指派 / 不可见') }}
            </p>
            <p>{{ task.startDate || '—' }} → {{ task.dueDate || '—' }}</p>
            <p>{{ bt('预计 {estimated}h · 实际 {actual}h', {estimated: task.estimatedHours ?? '—', actual: task.actualHours ?? '—'}) }}</p>
            <p v-if="task.blockedReason" class="blocked">{{ bt("阻塞：") }}{{ task.blockedReason }}
            </p>
            <div class="task-actions">
            <ElButton size="small" link @click="detail('tasks', task.id)"
              >{{ bt(task._access.writable.length ? '详情 / 编辑' : '详情') }}</ElButton
            ><ElButton
              v-if="canSchedule(task)"
              size="small"
              link
              @click="edit(task)"
              >{{ bt("调整排期") }}</ElButton
            >
              <ElButton
                v-for="step in task._access.transitions.filter(
                  (s) => s.key !== 'cancel',
                )"
                :key="step.key"
                size="small"
                :disabled="saving"
                @click="advance(task, step.key)"
                >{{ bt(step.label) }}</ElButton
              >
            </div>
          </article>
        </div>
      </main>
    </div>
    </div>
    <ResearchRecordDialog ref="recordDialog" @changed="load" />
    <ElDialog
      :model-value="!!editing"
      :title="bt('任务排期')"
      width="480px"
      :close-on-click-modal="false"
      :before-close="
        (done) => {
          if (!saving) done();
        }
      "
      @closed="editing = undefined"
      ><ElForm label-position="top"
        ><ElFormItem :label="bt('所属迭代')"
          ><ElSelect v-model="assignment.iterationId" :aria-label="bt('所属迭代')"
            ><ElOption
              v-for="i in iterations.filter((i) =>
                ['draft', 'active'].includes(i.status || ''),
              )"
              :key="i.id"
              :label="i.name || i.id"
              :value="i.id" /></ElSelect></ElFormItem
        ><ElFormItem :label="bt('计划开始')"
          ><ElDatePicker
            v-model="assignment.startDate"
            value-format="YYYY-MM-DD"
            :aria-label="bt('计划开始')" /></ElFormItem
        ><ElFormItem :label="bt('截止日期')"
          ><ElDatePicker
            v-model="assignment.dueDate"
            value-format="YYYY-MM-DD"
            :aria-label="bt('截止日期')" /></ElFormItem
        ><ElFormItem :label="bt('预计工时')"
          ><ElInputNumber
            v-model="assignment.estimatedHours"
            :min="0"
            :precision="2"
            :aria-label="bt('预计工时')" /></ElFormItem></ElForm
      ><template #footer
        ><ElButton :disabled="saving" @click="editing = undefined"
          >{{ bt("取消") }}</ElButton
        ><ElButton type="primary" :loading="saving" @click="save"
          >{{ bt("保存排期") }}</ElButton
        ></template
      ></ElDialog
    >
  </section>
</template>
<style scoped>
.planning {
  display: flex;
  flex-direction: column;
  padding: 8px 18px 14px;
  min-height: calc(var(--vben-viewport-height,100dvh) - var(--vben-header-height,88px) - var(--planning-footer-height,0px));
}
header,
.plan-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
h1 {
  font-size: 20px;
  font-weight: 650;
}
header p,
aside > p {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-top: 6px;
}
.plan-bar {
  padding: 10px 12px;
  margin-bottom: 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 13px;
  justify-content: flex-start;
  flex-shrink: 0;
}
.plan-bar :deep(.el-select__wrapper) {
  min-height: 28px;
  padding-top: 2px;
  padding-bottom: 2px;
}
.board-panel {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  overflow: hidden;
}
.layout {
  display: flex;
  flex: 1;
  gap: 10px;
  padding: 12px;
  min-height: 300px;
  overflow: auto;
}
aside {
  width: 220px;
  flex-shrink: 0;
  background: var(--el-fill-color-light);
  padding: 10px;
  border-radius: 8px;
}
main {
  display: grid;
  grid-template-columns: repeat(4, minmax(220px, 1fr));
  gap: 10px;
  flex: 1;
}
h2 {
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 8px;
}
small {
  color: var(--el-text-color-secondary);
  margin-left: 8px;
}
.column {
  background: var(--el-fill-color-light);
  padding: 10px;
  border-radius: 8px;
}
article {
  padding: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color);
  margin: 8px 0;
  font-size: 13px;
}
article strong {
  display: block;
  line-height: 1.5;
}
article p {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin: 5px 0;
  line-height: 1.5;
}
article .el-button {
  margin: 3px 4px 0 0;
}
.task-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-top: 7px;
}
.task-actions .el-button {
  margin: 0;
}
.blocked {
  color: var(--el-color-danger);
}
</style>
