<script setup lang="ts">
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElEmpty,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElTag,
  ElTree,
} from 'element-plus';
import type {
  DepartmentNode,
  TrainingDepartment,
  TrainingEmployee,
  TrainingPerson,
} from './training-participants';
import {
  buildTrainingDepartmentTree,
  mergeTrainingEmployees,
} from './training-participants';

const props = defineProps<{
  modelValue: TrainingPerson[];
  employees: TrainingEmployee[];
  departments: TrainingDepartment[];
  mode: 'plan' | 'people' | 'result';
  editable: boolean;
  loading: boolean;
  error: string;
  showScores?: boolean;
  selectable?: boolean;
  examScores?: Record<string, number | '待阅卷'>;
  scoresReadonly?: boolean;
}>();
const emit = defineEmits<{
  'update:modelValue': [people: TrainingPerson[]];
  retry: [];
}>();
const selecting = ref(props.modelValue.length === 0);
const departmentSearch = ref('');
const employeeSearch = ref('');
const rosterSearch = ref('');
const activeDepartment = ref<DepartmentNode>();
const checkedRows = ref<TrainingPerson[]>([]);
const tree = ref<InstanceType<typeof ElTree>>();
const table = ref<{ clearSelection: () => void }>();
const history = new Map<string, TrainingPerson>();
watch(
  () => props.modelValue,
  (people) => {
    for (const person of people)
      if (person.employeeId) history.set(person.employeeId, person);
  },
  { immediate: true, deep: true },
);
const departmentTree = computed(() =>
  buildTrainingDepartmentTree(props.departments, props.employees),
);
watch(departmentSearch, (value) => tree.value?.filter(value));
const selectionIds = computed(
  () => new Set(props.modelValue.map((p) => p.employeeId)),
);
const employeeMap = computed(
  () => new Map(props.employees.map((e) => [e.id, e])),
);
const members = computed(() =>
  props.employees.filter(
    (e) =>
      !activeDepartment.value ||
      activeDepartment.value.employeeIds.includes(e.id),
  ),
);
const candidates = computed(() =>
  members.value.filter((e) =>
    matches(employeeSearch.value, e.name, e.employeeNo, e.department),
  ),
);
const selectedCount = computed(
  () => candidates.value.filter((e) => selectionIds.value.has(e.id)).length,
);
const allChecked = computed(
  () =>
    candidates.value.length > 0 &&
    selectedCount.value === candidates.value.length,
);
const roster = computed(() =>
  props.modelValue.filter((p) =>
    matches(
      rosterSearch.value,
      p.name,
      p.department,
      employeeMap.value.get(p.employeeId || '')?.employeeNo || '',
    ),
  ),
);
const canSelect = computed(
  () => props.editable && props.mode !== 'result' && props.selectable !== false,
);
const attendance: Record<string, string> = {
  pending: '待登记',
  present: '已出勤',
  absent: '缺席',
  leave: '请假',
};
function matches(search: string, ...values: string[]) {
  return values.join(' ').toLowerCase().includes(search.trim().toLowerCase());
}
function filterDepartment(value: string, data: Record<string, unknown>) {
  return matches(value, String(data.name || ''));
}
function chooseDepartment(data?: DepartmentNode) {
  activeDepartment.value = data;
  employeeSearch.value = '';
}
function add(employees: TrainingEmployee[]) {
  const next = mergeTrainingEmployees(props.modelValue, employees, history);
  if (next.length > 500)
    return void ElMessage.warning('参训名单最多 500 人，请缩小选择范围');
  emit('update:modelValue', next);
}
function toggleEmployee(employee: TrainingEmployee, checked: unknown) {
  if (checked) add([employee]);
  else
    emit(
      'update:modelValue',
      props.modelValue.filter((p) => p.employeeId !== employee.id),
    );
}
function toggleVisible(checked: unknown) {
  if (checked) add(candidates.value);
  else {
    const ids = new Set(candidates.value.map((e) => e.id));
    emit(
      'update:modelValue',
      props.modelValue.filter((p) => !ids.has(p.employeeId || '')),
    );
  }
}
function remove(people: TrainingPerson[]) {
  const ids = new Set(people.map((p) => p.id));
  emit(
    'update:modelValue',
    props.modelValue.filter((p) => !ids.has(p.id)),
  );
  table.value?.clearSelection();
  checkedRows.value = [];
}
function updatePerson(id: string, key: 'attendance' | 'score', value: unknown) {
  emit(
    'update:modelValue',
    props.modelValue.map((p) => (p.id === id ? { ...p, [key]: value } : p)),
  );
}
</script>

<template>
  <section class="participants-block">
    <header class="participants-header">
      <div>
        <h3>
          {{ mode === 'plan' && canSelect ? '目标参训人员' : '参训名单' }}
          <span class="total-badge">{{ modelValue.length }} 人</span>
        </h3>
      </div>
      <ElButton
        v-if="canSelect"
        :type="selecting ? 'default' : 'primary'"
        plain
        @click="selecting = !selecting"
        >{{ selecting ? '收起选人' : '选择人员' }}</ElButton
      >
    </header>
    <div v-if="selecting && canSelect" class="selection-panel">
      <ElAlert v-if="error" :title="error" type="error" :closable="false"
        ><ElButton link type="primary" @click="emit('retry')"
          >重新加载</ElButton
        ></ElAlert
      >
      <div v-else v-loading="loading" class="selection-columns">
        <aside class="department-panel">
          <div class="panel-label">公司部门 <span>含下级部门</span></div>
          <ElInput
            v-model="departmentSearch"
            clearable
            placeholder="搜索部门"
            aria-label="搜索目标部门"
          />
          <button
            class="all-departments"
            :class="{ active: !activeDepartment }"
            @click="chooseDepartment()"
          >
            全部员工 <span>{{ employees.length }}</span>
          </button>
          <ElTree
            ref="tree"
            :data="departmentTree"
            node-key="id"
            :props="{ label: 'name', children: 'children' }"
            :filter-node-method="filterDepartment"
            default-expand-all
            :expand-on-click-node="false"
            :highlight-current="!!activeDepartment"
            :current-node-key="activeDepartment?.id"
            empty-text="暂无可选部门"
            @node-click="chooseDepartment"
          >
            <template #default="{ data }"
              ><span class="department-node"
                ><span :title="data.name">{{ data.name }}</span
                ><small>{{ data.employeeIds.length }}</small></span
              ></template
            >
          </ElTree>
        </aside>
        <div class="employee-panel">
          <div class="employee-heading">
            <strong>{{ activeDepartment?.name || '全部员工' }}</strong
            ><span>{{ members.length }} 人可选</span>
          </div>
          <ElInput
            v-model="employeeSearch"
            clearable
            placeholder="搜索姓名、工号或部门"
            aria-label="搜索目标员工"
          />
          <div class="selection-toolbar">
            <ElCheckbox
              :model-value="allChecked"
              :indeterminate="selectedCount > 0 && !allChecked"
              :disabled="loading || !candidates.length"
              @change="toggleVisible"
              >全选</ElCheckbox
            ><span>已选 {{ selectedCount }} / {{ candidates.length }} 人</span>
          </div>
          <div class="employee-list">
            <ElCheckbox
              v-for="employee in candidates"
              :key="employee.id"
              class="employee-choice"
              :class="{ chosen: selectionIds.has(employee.id) }"
              :model-value="selectionIds.has(employee.id)"
              :disabled="loading"
              @change="(value) => toggleEmployee(employee, value)"
            >
              <span class="employee-avatar" aria-hidden="true">{{
                employee.name.slice(-2)
              }}</span
              ><span class="employee-info"
                ><strong>{{ employee.name }}</strong
                ><small
                  >{{ employee.employeeNo || '未设工号' }} ·
                  {{ employee.department }}</small
                ></span
              ><span v-if="selectionIds.has(employee.id)" class="chosen-label"
                >已加入</span
              >
            </ElCheckbox>
            <ElEmpty
              v-if="!candidates.length && !loading"
              :image-size="48"
              description="没有匹配的员工"
            />
          </div>
        </div>
      </div>
    </div>
    <div class="roster-card">
      <div class="roster-toolbar">
        <strong
          >已选名单 <span>{{ modelValue.length }}</span></strong
        >
        <div class="roster-actions">
          <ElInput
            v-model="rosterSearch"
            clearable
            placeholder="搜索已选人员"
            aria-label="搜索已选人员"
          /><ElButton
            v-if="canSelect"
            :disabled="!checkedRows.length"
            type="danger"
            plain
            @click="remove(checkedRows)"
            >移除所选{{
              checkedRows.length ? ` (${checkedRows.length})` : ''
            }}</ElButton
          >
        </div>
      </div>
      <ElTable table-key="TrainingParticipants-1"
        ref="table"
        :data="roster"
        row-key="id"
        max-height="300"
        class="roster-table"
        @selection-change="(value: TrainingPerson[]) => (checkedRows = value)"
      >
        <ElTableColumn v-if="canSelect" type="selection" width="44" />
        <ElTableColumn :sort-keys="['name', 'employeeId']" :sort-value="row => `${row.name} ${employeeMap.get(row.employeeId)?.employeeNo || ''}`" label="员工" min-width="180"
          ><template #default="{ row }"
            ><div class="roster-person">
              <span class="employee-avatar" aria-hidden="true">{{
                row.name.slice(-2)
              }}</span
              ><span class="employee-info"
                ><strong
                  >{{ row.name }}
                  <ElTag v-if="!row.employeeId" size="small" type="info"
                    >历史手填</ElTag
                  ></strong
                ><small v-if="employeeMap.get(row.employeeId)?.employeeNo">{{
                  employeeMap.get(row.employeeId)?.employeeNo
                }}</small></span
              >
            </div></template
          ></ElTableColumn
        >
        <ElTableColumn
          prop="department"
          label="所属部门"
          min-width="150"
          show-overflow-tooltip
        />
        <ElTableColumn :sort-keys="['attendance']" :sort-labels="attendance" label="出勤状态" width="130"
          ><template #default="{ row }"
            ><ElSelect
              v-if="mode === 'people' && editable"
              :model-value="row.attendance"
              aria-label="出勤状态"
              @update:model-value="
                (value) => updatePerson(row.id, 'attendance', value)
              "
              ><ElOption
                v-for="(label, key) in attendance"
                :key="key"
                :value="key"
                :label="label" /></ElSelect
            ><ElTag
              v-else
              :type="
                row.attendance === 'present'
                  ? 'success'
                  : row.attendance === 'absent'
                    ? 'danger'
                    : 'info'
              "
              effect="light"
              round
              >{{ attendance[row.attendance] || '待登记' }}</ElTag
            ></template
          ></ElTableColumn
        >
        <ElTableColumn :sort-keys="['score', 'employeeId']" v-if="showScores" :sort-value="row => scoresReadonly ? (examScores?.[row.employeeId] ?? '未考试') : (row.score ?? '未考核')" label="成绩（百分制）" width="170"
          ><template #default="{ row }"
            ><ElInputNumber
              v-if="editable && !scoresReadonly"
              :model-value="row.score"
              :min="0"
              :max="100"
              :precision="1"
              :disabled="!editable"
              controls-position="right"
              placeholder="未考核"
              style="width: 145px"
              @update:model-value="
                (value) => updatePerson(row.id, 'score', value)
              "
            /><span v-else>{{
              scoresReadonly
                ? (examScores?.[row.employeeId] ?? '未考试')
                : (row.score ?? '未考核')
            }}</span></template
          ></ElTableColumn
        >
        <ElTableColumn v-if="canSelect" label="操作" width="76" align="right"
          ><template #default="{ row }"
            ><ElButton
              link
              type="danger"
              @click="remove([row as TrainingPerson])"
              >移除</ElButton
            ></template
          ></ElTableColumn
        >
        <template #empty
          ><ElEmpty
            :image-size="52"
            :description="
              modelValue.length ? '未找到匹配的已选人员' : '还未选择参训人员'
            "
            ><ElButton
              v-if="canSelect && !modelValue.length && !selecting"
              type="primary"
              plain
              @click="selecting = true"
              >选择人员</ElButton
            ></ElEmpty
          ></template
        >
      </ElTable>
    </div>
  </section>
</template>

<style scoped>
.participants-block {
  margin-top: 24px;
}
.participants-header,
.employee-heading,
.selection-toolbar,
.roster-toolbar,
.roster-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.participants-header {
  margin-bottom: 16px;
}
h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.total-badge {
  display: inline-block;
  margin-left: 8px;
  padding: 2px 9px;
  border-radius: 12px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 12px;
  font-weight: 500;
}
.selection-panel {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  overflow: hidden;
  margin-bottom: 18px;
}
.selection-columns {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
}
.department-panel {
  padding: 16px 12px;
  background: var(--el-fill-color-light);
  border-right: 1px solid var(--el-border-color-lighter);
  min-width: 0;
}
.panel-label {
  display: flex;
  justify-content: space-between;
  font-weight: 600;
  margin-bottom: 12px;
}
.panel-label span,
.employee-heading > span,
.selection-toolbar > span {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  font-weight: 400;
}
.all-departments {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  margin-top: 12px;
  padding: 8px 10px;
  border-radius: 6px;
  text-align: left;
}
.all-departments.active {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-weight: 600;
}
.all-departments span {
  font-size: 12px;
}
.department-panel :deep(.el-tree) {
  background: transparent;
  height: 244px;
  overflow: auto;
  margin-top: 4px;
}
.department-panel :deep(.el-tree-node__content) {
  height: 34px;
  border-radius: 5px;
}
.department-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex: 1;
  min-width: 0;
  padding-right: 8px;
}
.department-node > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.department-node small {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.employee-panel {
  padding: 16px;
  min-width: 0;
}
.employee-heading {
  margin-bottom: 12px;
}
.selection-toolbar {
  margin: 8px 0;
}
.employee-list {
  height: 248px;
  overflow: auto;
  padding-right: 4px;
}
.employee-choice {
  display: flex;
  box-sizing: border-box;
  width: 100%;
  height: 58px;
  margin: 0 0 4px;
  padding: 8px 12px;
  border: 1px solid transparent;
  border-radius: 7px;
}
.employee-choice:hover {
  background: var(--el-fill-color-light);
}
.employee-choice.chosen {
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-8);
}
.employee-choice :deep(.el-checkbox__label) {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
}
.employee-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: 8px;
  background: var(--el-fill-color);
  color: var(--el-color-primary);
  font-size: 12px;
}
.employee-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.employee-info strong {
  color: var(--el-text-color-primary);
  font-size: 14px;
  font-weight: 500;
}
.employee-info small {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chosen-label {
  margin-left: auto;
  font-size: 12px;
  color: var(--el-color-primary);
}
.roster-card {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  overflow: hidden;
}
.roster-toolbar {
  padding: 12px 16px;
  flex-wrap: wrap;
}
.roster-toolbar > strong {
  font-size: 14px;
}
.roster-toolbar > strong span {
  color: var(--el-text-color-secondary);
  margin-left: 6px;
  font-weight: 400;
}
.roster-actions :deep(.el-input) {
  width: 200px;
}
.roster-person {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 0;
}
.roster-table :deep(th.el-table__cell) {
  background: var(--el-fill-color-light);
  font-weight: 500;
}
.roster-table :deep(.el-table__cell:first-child .cell) {
  padding-left: 16px;
}
@media (max-width: 700px) {
  .selection-columns {
    grid-template-columns: 1fr;
  }
  .department-panel {
    border-right: 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }
  .department-panel :deep(.el-tree) {
    height: 150px;
  }
  .roster-actions {
    width: 100%;
  }
  .roster-actions :deep(.el-input) {
    flex: 1;
    width: 0;
  }
  .chosen-label {
    display: none;
  }
}
</style>
