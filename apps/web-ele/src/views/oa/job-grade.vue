<script setup lang="ts">
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, onMounted, ref } from 'vue';
import {
  ElButton,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTag,
  ElTree,
  ElTreeSelect,
} from 'element-plus';
import type { OaContext, OaRow } from '#/api/oa';
import { oaApi } from '#/api/oa';
import { hrApi, hrFieldLabels } from '#/api/hr';
import type { HrRow } from '#/api/hr';
import RbacPage from '../rbac/RbacPage.vue';
import { compareText } from './table-sort';
import { departmentDisplayRow } from './department-display';
import { downloadXlsx, type ExcelCellValue } from './xlsx';

interface DepartmentNode extends HrRow {
  children: DepartmentNode[];
}

interface PositionSummary {
  name: string;
  employeeCount: number;
  gradeCount: number;
}

const context = ref<OaContext>();
const loading = ref(false);
const saving = ref(false);
const failure = ref('');
const departmentRows = ref<HrRow[]>([]);
const employeeRows = ref<OaRow[]>([]);
const gradeRows = ref<HrRow[]>([]);
const jobGradeCategories = ['管理岗', '技术岗'];
const selectedDepartmentName = ref('');
const selectedPositionName = ref('');
const editorOpen = ref(false);
const editingId = ref('');
const values = ref<Record<string, any>>({});
const positionEditorOpen = ref(false);
const positionValues = ref({ category: '技术岗', deptId: '', name: '' });

const canCreate = computed(
  () => !!context.value?.create.oa_job_grade?.allowed,
);

const canExport = computed(() =>
  gradeRows.value.some((row) => row._access.canExport),
);

const positionOptions = computed(() =>
  [
    ...new Set([
      ...employeeRows.value
        .filter((row) => row.deptId === values.value.deptId && row.status !== 'left')
        .map((row) => String(row.position || '')),
      ...gradeRows.value
        .filter((row) => row.deptId === values.value.deptId)
        .map((row) => String(row.name || '')),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'zh-CN')),
);

const departmentTree = computed<DepartmentNode[]>(() => {
  const nodes = new Map<string, DepartmentNode>();
  for (const row of departmentRows.value) {
    if (row.status === 'inactive') continue;
    const name = String(row.name || '');
    if (!name) continue;
    nodes.set(name, { ...row, children: [] });
  }
  const childrenByParent = new Map<string, DepartmentNode[]>();
  for (const node of nodes.values()) {
    const parent = String(node.parentId || '');
    if (!parent || parent === '无' || !nodes.has(parent)) continue;
    if (!childrenByParent.has(parent)) childrenByParent.set(parent, []);
    childrenByParent.get(parent)!.push(node);
  }
  const attach = (node: DepartmentNode): DepartmentNode => {
    node.children = (childrenByParent.get(String(node.name)) || [])
      .map(attach)
      .sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-CN'));
    return node;
  };
  return [...nodes.values()]
    .filter(
      (node) =>
        !node.parentId ||
        String(node.parentId) === '无' ||
        !nodes.has(String(node.parentId)),
    )
    .map(attach)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-CN'));
});

const positionSummariesByDepartment = computed(() => {
  const result = new Map<string, Map<string, PositionSummary>>();
  const ensure = (department: string, position: string) => {
    if (!result.has(department)) result.set(department, new Map());
    const positions = result.get(department)!;
    if (!positions.has(position))
      positions.set(position, {
        name: position,
        employeeCount: 0,
        gradeCount: 0,
      });
    return positions.get(position)!;
  };
  for (const employee of employeeRows.value) {
    const department = String(employee.deptId || '');
    const position = String(employee.position || '');
    if (!department || !position || employee.status === 'left') continue;
    ensure(department, position).employeeCount += 1;
  }
  for (const grade of gradeRows.value) {
    const department = String(grade.deptId || '');
    const position = String(grade.name || '');
    if (!department || !position) continue;
    ensure(department, position).gradeCount += 1;
  }
  return result;
});

const positions = computed(() => {
  const summaries =
    positionSummariesByDepartment.value.get(selectedDepartmentName.value) ||
    new Map<string, PositionSummary>();
  return [...summaries.values()].sort((a, b) =>
    a.name.localeCompare(b.name, 'zh-CN'),
  );
});

const selectedGrades = computed(() =>
  gradeRows.value
    .filter(
      (row) =>
        String(row.deptId || '') === selectedDepartmentName.value &&
        String(row.name || '') === selectedPositionName.value,
    )
    .sort((a, b) => gradeCodeRank(a.code) - gradeCodeRank(b.code)),
);

function gradeCodeRank(code: string) {
  const level = Number(/[0-9]+$/.exec(code)?.[0]);
  return Number.isFinite(level) ? level : 0;
}

function selectDepartment(node: DepartmentNode) {
  selectedDepartmentName.value = String(node.name || '');
  selectedPositionName.value = positions.value[0]?.name || '';
}

function selectPosition(position: PositionSummary) {
  selectedPositionName.value = position.name;
}

async function loadPage<T extends { items: HrRow[]; total: number }>(
  request: (page: number) => Promise<T>,
) {
  const rows: HrRow[] = [];
  let currentPage = 1;
  let total = Number.POSITIVE_INFINITY;
  while (rows.length < total) {
    const result = await request(currentPage);
    rows.push(...result.items);
    total = result.total;
    currentPage += 1;
  }
  return rows;
}

async function loadAllEmployees() {
  const rows: OaRow[] = [];
  let currentPage = 1;
  let total = Number.POSITIVE_INFINITY;
  while (rows.length < total) {
    const result = await oaApi.list('employees', { page: currentPage });
    rows.push(...result.items);
    total = result.total;
    currentPage += 1;
  }
  return rows;
}

async function refresh() {
  loading.value = true;
  failure.value = '';
  try {
    const [loadedContext, departments, employees, grades] = await Promise.all([
      oaApi.context(),
      loadPage((page) => hrApi.list('organization', { page })),
      loadAllEmployees(),
      loadPage((page) => hrApi.list('job-grade', { page })),
    ]);
    context.value = loadedContext;
    departmentRows.value = departments.map(row => departmentDisplayRow(row, loadedContext.depts));
    employeeRows.value = employees.map(row => departmentDisplayRow(row, loadedContext.depts));
    gradeRows.value = grades.map(row => departmentDisplayRow(row, loadedContext.depts));
    if (!selectedDepartmentName.value)
      selectedDepartmentName.value = departmentTree.value[0]?.name || '';
    if (!selectedPositionName.value)
      selectedPositionName.value = positions.value[0]?.name || '';
  } catch {
    failure.value = '加载失败，请刷新重试。';
  } finally {
    loading.value = false;
  }
}

function canEdit(row: HrRow) {
  return row._access?.writable?.includes('code');
}

function editGrade(row?: HrRow) {
  editingId.value = row?.id || '';
  values.value = {
    deptId: row?.deptId || selectedDepartmentName.value,
    name: row?.name || selectedPositionName.value,
    code: row?.code || '',
    category: row?.category || '',
    salaryBand: row?.salaryBand || '',
    requirements: row?.requirements || '',
    status: row?.status || 'active',
  };
  editorOpen.value = true;
}

function openPositionEditor() {
  positionValues.value = {
    category: '技术岗',
    deptId: selectedDepartmentName.value,
    name: '',
  };
  positionEditorOpen.value = true;
}

function statusLabel(value: string) {
  return value === 'inactive' ? '停用' : value === 'active' ? '正常' : value;
}

function excelCellValue(row: HrRow, key: string): ExcelCellValue {
  if (!Object.hasOwn(row, key)) return null;
  const value = row[key];
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  if (key === 'status') return statusLabel(value);
  return value;
}

async function saveGrade() {
  const requiredFields = ['deptId', 'name', 'code', 'category'];
  if (requiredFields.some((field) => values.value[field] === '' || values.value[field] == null)) {
    ElMessage.warning('请选择部门、岗位、类型并填写职级编码');
    return;
  }
  saving.value = true;
  try {
    await hrApi.save('job-grade', editingId.value, values.value);
    ElMessage.success(editingId.value ? '岗位职级已保存' : '岗位职级已创建');
    editorOpen.value = false;
    await refresh();
    selectedDepartmentName.value = String(values.value.deptId || '');
    selectedPositionName.value = String(values.value.name || '');
  } catch {
    /* request client displays the error */
  } finally {
    saving.value = false;
  }
}

async function savePosition() {
  const requiredFields: Array<keyof typeof positionValues.value> = [
    'deptId',
    'name',
    'category',
  ];
  if (requiredFields.some((field) => !positionValues.value[field])) {
    ElMessage.warning('请选择部门、类型并填写岗位名称');
    return;
  }
  saving.value = true;
  try {
    await hrApi.createPosition(positionValues.value);
    ElMessage.success('岗位已创建，默认职级已生成');
    positionEditorOpen.value = false;
    await refresh();
    selectedDepartmentName.value = positionValues.value.deptId;
    selectedPositionName.value = positionValues.value.name;
  } catch {
    /* request client displays the error */
  } finally {
    saving.value = false;
  }
}

async function exportRows() {
  try {
    const data = await hrApi.export('job-grade', {});
    const fields = hrFieldLabels.oa_job_grade!;
    const exportedColumns = Object.keys(fields).filter(
      (key) =>
        key !== 'ownerId' && data.some((row) => Object.hasOwn(row, key)),
    );
    const headers = exportedColumns.map((key) => fields[key] || key);
    const excelRows = data.map((row) =>
      exportedColumns.map((key) => excelCellValue(row, key)),
    );
    downloadXlsx('岗位职级', '岗位职级', headers, excelRows);
    ElMessage.success(`已导出 ${data.length} 条授权数据`);
  } catch {
    /* request client displays the error */
  }
}

onMounted(refresh);
</script>

<template>
  <RbacPage
    title="岗位职级"
    description="按部门选择岗位，再维护该岗位对应的职级、薪资带宽和任职要求。"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions>
      <ElButton :icon="actionIcons.download" v-if="canExport" @click="exportRows">导出数据</ElButton>
      <ElButton :icon="actionIcons.add" v-if="canCreate" type="primary" @click="openPositionEditor">
        新增岗位
      </ElButton>
      <ElButton :icon="actionIcons.add" v-if="canCreate" @click="editGrade()">
        新增职级
      </ElButton>
    </template>

    <div v-loading="loading" class="job-grade-layout">
      <section class="job-grade-panel is-department">
        <header class="job-grade-panel-header">
          <span>部门结构</span>
          <span class="job-grade-summary-pill">
            {{ departmentRows.filter(row => row.status !== 'inactive').length }} 个部门
          </span>
        </header>
        <ElTree
          v-if="departmentTree.length"
          :data="departmentTree"
          node-key="name"
          default-expand-all
          highlight-current
          :current-node-key="selectedDepartmentName"
          :expand-on-click-node="false"
          @node-click="selectDepartment"
        >
          <template #default="{ data }">
            <div class="department-node">
              <span class="department-name">{{ data.name }}</span>
              <span class="department-meta">
                {{ positionSummariesByDepartment.get(data.name)?.size || 0 }}岗
              </span>
            </div>
          </template>
        </ElTree>
        <ElEmpty v-else description="暂无部门数据" :image-size="72" />
      </section>

      <section class="job-grade-panel is-position">
        <header class="job-grade-panel-header">
          <span>岗位</span>
          <span class="job-grade-summary-pill">
            {{ positions.length }} 个岗位
          </span>
        </header>
        <div class="position-list">
          <button
            v-for="position in positions"
            :key="position.name"
            type="button"
            class="position-item"
            :class="{ 'is-active': position.name === selectedPositionName }"
            @click="selectPosition(position)"
          >
            <span class="position-name">{{ position.name }}</span>
            <span class="position-meta">
              {{ position.gradeCount }}职级
            </span>
          </button>
          <ElEmpty
            v-if="!positions.length"
            :description="`${
              selectedDepartmentName || '当前部门'
            }暂无岗位，可先从员工岗位同步`"
            :image-size="72"
          />
        </div>
      </section>

      <section class="job-grade-panel is-grade">
        <header class="job-grade-detail-header">
          <div>
            <h2>{{ selectedPositionName || '请选择岗位' }}</h2>
            <p>{{ selectedDepartmentName || '请选择部门' }}</p>
          </div>
          <span class="job-grade-summary-pill">
            {{ selectedGrades.length }} 个职级
          </span>
        </header>
        <ElTable table-key="job-grade-1"
          :data="selectedGrades"
          border
          class="grade-table"
          height="100%"
          size="small"
          stripe
          empty-text="当前岗位暂无职级"
        >
          <ElTableColumn prop="code" :filter-options="[...new Set(selectedGrades.map(g => g.code))]" filter-kind="select" label="职级编码" width="120" sortable />
          <ElTableColumn prop="category" :filter-options="jobGradeCategories" filter-kind="select" label="类型" min-width="110" sortable />
          <ElTableColumn
            prop="salaryBand"
            label="薪资带宽"
            min-width="120"
            sortable
          />
          <ElTableColumn
            prop="requirements"
            label="任职要求"
            min-width="220"
            sortable
            show-overflow-tooltip
          />
          <ElTableColumn
            :sort-labels="{active:'启用',inactive:'停用'}" label="状态"
            prop="status"
            width="90"
            sortable
            :sort-method="
              (rowA: HrRow, rowB: HrRow) =>
                compareText(statusLabel(rowA.status), statusLabel(rowB.status))
            "
          >
            <template #default="{ row }">
              <ElTag
                :type="row.status === 'inactive' ? 'danger' : 'success'"
                size="small"
              >
                {{ statusLabel(row.status) }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn v-if="selectedGrades.some(canEdit)" label="操作" width="80" fixed="right">
            <template #default="{ row }">
              <ElButton :icon="actionIcons.edit"
                link
                type="primary"
                v-if="canEdit(row as HrRow)"
                @click="editGrade(row as HrRow)"
              >
                编辑
              </ElButton>
            </template>
          </ElTableColumn>
        </ElTable>
      </section>
    </div>

    <template #dialogs>
      <ElDialog
        v-model="positionEditorOpen"
        title="新增岗位"
        width="min(520px, 94vw)"
        top="8vh"
        class="job-grade-position-dialog"
      >
        <ElForm label-position="top">
          <ElFormItem label="所属部门" required>
            <ElTreeSelect
              v-model="positionValues.deptId"
              :data="departmentTree"
              :props="{ label: 'name', children: 'children' }"
              node-key="name"
              check-strictly
              default-expand-all
              filterable
              placeholder="选择部门"
              style="width: 100%"
            />
          </ElFormItem>
          <ElFormItem label="岗位名称" required>
            <ElInput
              v-model="positionValues.name"
              maxlength="50"
              placeholder="输入新岗位名称"
            />
          </ElFormItem>
          <ElFormItem label="类型" required>
            <ElSelect v-model="positionValues.category" placeholder="选择类型">
              <ElOption
                v-for="category in jobGradeCategories"
                :key="category"
                :label="category"
                :value="category"
              />
            </ElSelect>
          </ElFormItem>
        </ElForm>
        <p class="position-dialog-hint">
          保存后将自动生成 3 个默认职级：管理岗 M3-M5，技术岗 P3-P5。创建后可继续维护薪资带宽和任职要求。
        </p>
        <template #footer>
          <ElButton @click="positionEditorOpen = false">取消</ElButton>
          <ElButton type="primary" :loading="saving" @click="savePosition">
            创建岗位
          </ElButton>
        </template>
      </ElDialog>
      <ElDialog
        v-model="editorOpen"
        :title="editingId ? '编辑岗位职级' : '新增岗位职级'"
        width="min(640px, 94vw)"
        top="4vh"
        class="job-grade-editor-dialog"
      >
        <ElForm label-position="top">
          <ElFormItem label="所属部门" required>
            <ElTreeSelect
              v-model="values.deptId"
              @change="values.name = ''"
              :data="departmentTree"
              :props="{ label: 'name', children: 'children' }"
              node-key="name"
              check-strictly
              default-expand-all
              filterable
              placeholder="选择部门"
              style="width: 100%"
            />
          </ElFormItem>
          <ElFormItem label="岗位名称" required>
            <ElSelect
              v-model="values.name"
              :disabled="!values.deptId"
              filterable
              allow-create
              default-first-option
              placeholder="选择或输入岗位"
            >
              <ElOption
                v-for="position in positionOptions"
                :key="position"
                :label="position"
                :value="position"
              />
            </ElSelect>
          </ElFormItem>
          <ElFormItem label="职级编码" required>
            <ElInput v-model="values.code" maxlength="50" placeholder="P6" />
          </ElFormItem>
          <ElFormItem label="类型" required>
            <ElSelect v-model="values.category" placeholder="选择类型">
              <ElOption
                v-for="category in jobGradeCategories"
                :key="category"
                :label="category"
                :value="category"
              />
            </ElSelect>
          </ElFormItem>
          <ElFormItem label="薪资带宽">
            <ElInput v-model="values.salaryBand" maxlength="50" placeholder="25K-45K" />
          </ElFormItem>
          <ElFormItem v-if="editingId" label="状态" required>
            <ElSelect v-model="values.status">
              <ElOption label="正常" value="active" />
              <ElOption label="停用" value="inactive" />
            </ElSelect>
          </ElFormItem>
          <ElFormItem label="任职要求" class="is-wide">
            <ElInput
              v-model="values.requirements"
              type="textarea"
              :rows="4"
              maxlength="2000"
              show-word-limit
              placeholder="填写该职级的能力、经验和职责要求"
            />
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton @click="editorOpen = false">取消</ElButton>
          <ElButton :icon="actionIcons.save" type="primary" :loading="saving" @click="saveGrade">
            保存
          </ElButton>
        </template>
      </ElDialog>
    </template>
  </RbacPage>
</template>

<style scoped>
.job-grade-layout {
  display: grid;
  grid-template-columns: minmax(220px, 250px) minmax(230px, 270px) 1fr;
  gap: 12px;
  min-height: 680px;
}

.job-grade-panel {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color);
}

.job-grade-panel.is-department,
.job-grade-panel.is-position {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.job-grade-panel.is-department :deep(.el-tree),
.position-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.job-grade-panel-header,
.job-grade-detail-header {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.job-grade-panel-header > span {
  color: var(--el-text-color-primary);
  font-size: 14px;
  font-weight: 600;
}

.job-grade-summary-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: 68px;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--el-fill-color);
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}


.job-grade-panel.is-grade {
  display: flex;
  flex-direction: column;
  min-height: 560px;
}

.job-grade-detail-header h2 {
  margin: 0;
  color: var(--el-text-color-primary);
  font-size: 16px;
  font-weight: 600;
}

.job-grade-detail-header p {
  margin: 4px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.grade-table {
  flex: 1;
  min-height: 0;
}

.department-node {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  line-height: 20px;
}

.job-grade-panel.is-department :deep(.el-tree-node__content) {
  height: 30px;
  padding-right: 2px;
}

.department-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.department-meta {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.position-item {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  padding: 9px 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-blank);
  color: inherit;
  cursor: pointer;
  text-align: left;
}

.position-item:hover,
.position-item.is-active {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}

.position-name {
  overflow: hidden;
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.position-meta {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

:global(.job-grade-editor-dialog) {
  --el-dialog-margin-top: 4vh;
  display: flex;
  flex-direction: column;
  max-height: 92vh;
  margin-bottom: 0;
}

:global(.job-grade-editor-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

:global(.job-grade-editor-dialog .el-dialog__footer) {
  flex-shrink: 0;
}

:global(.job-grade-editor-dialog .el-form) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 14px;
}

:global(.job-grade-editor-dialog .el-form-item.is-wide) {
  grid-column: 1 / -1;
}

:global(.job-grade-position-dialog) {
  --el-dialog-margin-top: 8vh;
  display: flex;
  flex-direction: column;
  max-height: 86vh;
  margin-bottom: 0;
}

:global(.job-grade-position-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

:global(.job-grade-position-dialog .el-dialog__footer) {
  flex-shrink: 0;
}

.position-dialog-hint {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 1100px) {
  .job-grade-layout {
    grid-template-columns: 1fr;
    min-height: 0;
  }

  .job-grade-panel.is-department,
  .job-grade-panel.is-position {
    max-height: 280px;
  }
}

@media (max-width: 720px) {
  .job-grade-layout {
    grid-template-columns: 1fr;
  }

  .job-grade-panel.is-position {
    display: flex;
    max-height: 220px;
  }

  :global(.job-grade-editor-dialog .el-form) {
    grid-template-columns: 1fr;
  }
}
</style>
