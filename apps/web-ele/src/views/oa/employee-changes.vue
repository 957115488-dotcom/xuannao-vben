<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { computed, onActivated, onMounted, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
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
import {
  employeeChangesApi,
  type EmployeeChange,
  type ChangeKind,
  type ChangeStatus,
  type ChangeOptions,
} from '#/api/employee-changes';
import type { SalaryAmounts } from './payroll-model';
import { money } from './payroll-model';
import RbacPage from '../rbac/RbacPage.vue';
import ListTable from '#/components/dense-table/ListTable';
import DenseColumn from '#/components/dense-table/DenseColumn.vue';
import type { ColumnSort } from '#/components/dense-table/context';
import { useListPageSize } from '#/components/dense-table/useListPageSize';
import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';
import DepartmentSelect from '../business/DepartmentSelect.vue';
const columnFilters = ref<ColumnFilter[]>([]);

const labels: Record<ChangeStatus, string> = {
  draft: '草稿',
  scheduled: '待生效',
  effective: '已生效',
  cancelled: '已撤销',
  failed: '生效异常',
};
const kinds: Record<ChangeKind, string> = {
  transfer: '调岗',
  salary: '调薪',
  both: '调岗并调薪',
};
const salaryFields: { key: keyof SalaryAmounts; label: string }[] = [
  { key: 'baseSalary', label: '基本薪资' },
  { key: 'allowance', label: '固定津贴' },
  { key: 'performanceBase', label: '绩效基数' },
  { key: 'socialInsurance', label: '个人社保' },
  { key: 'housingFund', label: '个人公积金' },
  { key: 'tax', label: '核定个税' },
];
const emptySalary = (): SalaryAmounts => ({
  baseSalary: 0,
  allowance: 0,
  performanceBase: 0,
  socialInsurance: 0,
  housingFund: 0,
  tax: 0,
});
const options = ref<ChangeOptions>({
  today: '',
  employees: [],
  departments: [],
  grades: [],
});
const rows = ref<EmployeeChange[]>([]),
  total = ref(0),
  counts = ref<Record<ChangeStatus, number>>({
    draft: 0,
    scheduled: 0,
    effective: 0,
    cancelled: 0,
    failed: 0,
  });
const loading = ref(false),
  saving = ref(false),
  error = ref(''),
  query = ref(''),
  kind = ref(''),
  status = ref(''),
  sort = ref(''),
  page = ref(1);
const pageSize = useListPageSize();
const { department, includeChildren } = useDepartmentFilter(
  computed(() => options.value.departments),
);
const allCount = computed(() =>
  Object.values(counts.value).reduce((n, v) => n + v, 0),
);
async function refresh() {
  loading.value = true;
  error.value = '';
  try {
    const result = await employeeChangesApi.list({
      page: page.value,
      size: pageSize.value,
      q: query.value.trim(),
      kind: kind.value,
      status: status.value,
      deptId: department.value,
      includeChildren: includeChildren.value,
      columnFilters: JSON.stringify(columnFilters.value), columnSort: sort.value,
    });
    rows.value = result.items;
    total.value = result.total;
    counts.value = result.counts;
  } catch {
    error.value = '加载异动记录失败，请刷新重试';
  } finally {
    loading.value = false;
  }
}
function search() {
  page.value = 1;
  void refresh();
}
function changeSort(value: ColumnSort | null) {
  sort.value = value ? JSON.stringify(value) : '';
  search();
}
async function initialize() {
  await Promise.all([
    refresh(),
    employeeChangesApi
      .options()
      .then((value) => {
        options.value = value;
      })
      .catch(() => {
        error.value = '加载员工及岗位信息失败，请刷新重试';
      }),
  ]);
}
onMounted(initialize);
onActivated(() => {
  if (options.value.today && !loading.value) void refresh();
});

const open = ref(false),
  detailOpen = ref(false),
  detail = ref<EmployeeChange>(),
  editing = ref<EmployeeChange>();
const form = ref({
  employeeId: '',
  changeType: 'transfer' as ChangeKind,
  effectiveDate: '',
  gradeId: '',
  reason: '',
  salary: emptySalary(),
});
const targetDepartment = ref(''),
  targetPosition = ref('');
const employee = computed(() =>
  options.value.employees.find((e) => e.id === form.value.employeeId),
);
const hasJob = computed(() => form.value.changeType !== 'salary'),
  hasSalary = computed(() => form.value.changeType !== 'transfer');
const availableKinds = computed(() =>
  Object.entries(kinds).filter(
    ([key]) =>
      !employee.value ||
      (key === 'transfer'
        ? employee.value.canTransfer
        : key === 'salary'
          ? employee.value.canSalary
          : employee.value.canTransfer && employee.value.canSalary),
  ),
);
const positions = computed(() => [
  ...new Set(
    options.value.grades
      .filter((g) => g.deptId === targetDepartment.value)
      .map((g) => g.name),
  ),
]);
const grades = computed(() =>
  options.value.grades.filter(
    (g) =>
      g.deptId === targetDepartment.value && g.name === targetPosition.value,
  ),
);
function fillSalary(amounts?: SalaryAmounts | null) {
  form.value.salary = Object.fromEntries(
    salaryFields.map((f) => [f.key, (amounts?.[f.key] || 0) / 100]),
  ) as unknown as SalaryAmounts;
}
function chooseEmployee() {
  const e = employee.value;
  if (!e) return;
  if (!availableKinds.value.some(([key]) => key === form.value.changeType))
    form.value.changeType = availableKinds.value[0]![0] as ChangeKind;
  targetDepartment.value = e.deptId;
  targetPosition.value = e.position;
  form.value.gradeId = e.gradeId;
  fillSalary(e.salary);
}
let optionSequence = 0;
async function reloadOptions(date?: string) {
  const sequence = ++optionSequence;
  const result = await employeeChangesApi.options(date);
  if (sequence === optionSequence) options.value = result;
}
watch(
  () => form.value.effectiveDate,
  (value, old) => {
    if (open.value && value && value !== old)
      void reloadOptions(value).catch(() => {
        ElMessage.error('加载生效日期对应的薪资信息失败，请重新选择日期');
      });
  },
);
async function edit(row?: EmployeeChange) {
  try {
    const current = row ? await employeeChangesApi.get(row.id) : undefined;
    if (current && current.status !== 'draft') {
      ElMessage.warning('记录已更新，请刷新后重试');
      await refresh();
      return;
    }
    await reloadOptions(current?.effectiveDate);
    editing.value = current;
    form.value = {
      employeeId: current?.employeeId || '',
      changeType: current?.changeType || 'transfer',
      effectiveDate: current?.effectiveDate || options.value.today,
      gradeId: current?.after.gradeId || '',
      reason: current?.reason || '',
      salary: emptySalary(),
    };
    targetDepartment.value = current?.after.deptId || '';
    targetPosition.value = current?.after.position || '';
    fillSalary(current?.salaryAfter);
    open.value = true;
  } catch {
    /* request client reports failures */
  }
}
async function save(confirm: boolean) {
  if (
    !employee.value ||
    !form.value.effectiveDate ||
    !form.value.reason.trim()
  ) {
    ElMessage.warning('请选择员工、生效日期并填写异动原因');
    return;
  }
  if (hasJob.value && !grades.value.some((g) => g.id === form.value.gradeId)) {
    ElMessage.warning('请选择目标部门、岗位和职级');
    return;
  }
  if (confirm)
    try {
      await ElMessageBox.confirm(
        `确认办理${employee.value.name}的${kinds[form.value.changeType]}？生效日期为 ${form.value.effectiveDate}${hasSalary.value ? '，薪资按该月份整月生效' : ''}。`,
        '确认员工异动',
        {
          confirmButtonText: '确认办理',
          cancelButtonText: '返回检查',
          type: 'warning',
        },
      );
    } catch {
      return;
    }
  saving.value = true;
  try {
    const result = await employeeChangesApi.save(editing.value?.id, {
      employeeId: form.value.employeeId,
      changeType: form.value.changeType,
      effectiveDate: form.value.effectiveDate,
      gradeId: hasJob.value ? form.value.gradeId : '',
      reason: form.value.reason,
      ...(hasSalary.value ? { salary: form.value.salary } : {}),
      ...(editing.value ? { revision: editing.value.revision } : {}),
    });
    editing.value = result;
    const updated = confirm ? await employeeChangesApi.submit(result) : result;
    ElMessage.success(
      updated.status === 'effective'
        ? '异动已生效，员工档案与相关薪资已同步'
        : updated.status === 'scheduled'
          ? '异动已确认，将于生效日期自动执行'
          : '草稿已保存',
    );
    open.value = false;
    await initialize();
  } catch {
    await refresh();
  } finally {
    saving.value = false;
  }
}
async function view(row: EmployeeChange) {
  try {
    detail.value = await employeeChangesApi.get(row.id);
    detailOpen.value = true;
  } catch {}
}
async function cancel(row: EmployeeChange) {
  try {
    await ElMessageBox.confirm(
      `确认撤销${row.name}的这条异动记录？`,
      '撤销异动',
      {
        type: 'warning',
        confirmButtonText: '撤销异动',
        cancelButtonText: '返回',
      },
    );
  } catch {
    return;
  }
  saving.value = true;
  try {
    await employeeChangesApi.cancel(row);
    ElMessage.success('已撤销');
    await refresh();
  } catch {
  } finally {
    saving.value = false;
  }
}
const tagType = (s: ChangeStatus) =>
  s === 'effective'
    ? 'success'
    : s === 'scheduled'
      ? 'warning'
      : s === 'failed'
        ? 'danger'
        : 'info';
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ query, department, includeChildren, kind });
</script>
<template>
  <RbacPage
    title="员工异动"
    description="办理调岗、调薪，查看调整前后信息与生效记录。"
    :loading="loading"
    :error="error"
    @refresh="initialize"
  >
    <template #actions
      ><ElButton v-if="options.employees.length" type="primary" @click="edit()"
        >＋ 办理异动</ElButton
      ></template
    >
    <div class="change-toolbar">

      <div class="status-tabs" role="group" aria-label="筛选员工异动状态">
        <button
          type="button"
          :aria-pressed="status === ''"
          :class="{ selected: status === '' }"
          @click="
            status = '';
            search();
          "
        >
          全部 <span>{{ allCount }}</span>
        </button>
        <button
          v-for="key in [
            'draft',
            'scheduled',
            'effective',
            'failed',
            'cancelled',
          ] as const"
          :key="key"
          type="button"
          :aria-pressed="status === key"
          :class="{ selected: status === key }"
          @click="
            status = key;
            search();
          "
        >
          {{ labels[key] }} <span>{{ counts[key] }}</span>
        </button>
      </div>
    </div>
    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event"
      table-key="employee-changes"
      :data="rows"
      :remote-total="total"
      v-model:page="page"
      v-model:page-size="pageSize"
      remote-sort
      @column-sort="changeSort"
      @page-change="refresh"
      @size-change="refresh"
      border
     @filters-apply="applyFilterDraft(); search()" @filters-reset="query = ''; status = ''; kind = ''; department = ''; includeChildren = true; search(); resetFilterDraft()">
<template #filter-prefix><ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
          v-model="filterDraft.query"
          placeholder="搜索姓名、工号、岗位或异动原因"
          clearable
          @keyup.enter="applyFilterDraft(); search()"

        />
<DepartmentFilter data-filter-key="deptId"
          v-model="filterDraft.department"
          v-model:include-children="filterDraft.includeChildren"
          :departments="options.departments"

        />
<ElSelect data-filter-key="kind"
          v-model="filterDraft.kind"
          clearable
          placeholder="全部异动类型"

          ><ElOption
            v-for="(label, key) in kinds"
            :key="key"
            :value="key"
            :label="label" /></ElSelect
        ></template>

      <DenseColumn prop="name" label="员工" min-width="140"
        ><template #default="{ row }"
          ><strong>{{ row.name }}</strong>
          <div class="muted">{{ row.employeeNo }}</div></template
        ></DenseColumn
      >
      <DenseColumn
        prop="changeType"
        :sort-labels="kinds"
        label="异动类型"
        width="120"
        ><template #default="{ row }">{{
          kinds[row.changeType as ChangeKind]
        }}</template></DenseColumn
      >
      <DenseColumn
        :sort-keys="['beforeDepartment', 'beforePosition']"
        label="调整前"
        min-width="220"
        ><template #default="{ row }"
          ><div>
            {{ row.before.department }} · {{ row.before.position }}
            {{ row.before.gradeCode }}
          </div>
          <div v-if="row.salaryBefore" class="muted">
            基本薪资 ¥ {{ money(row.salaryBefore.baseSalary) }} · 津贴 ¥
            {{ money(row.salaryBefore.allowance) }}
          </div>
          <span v-else-if="row.salaryAfter" class="muted"
            >尚无薪资档案</span
          ></template
        ></DenseColumn
      >
      <DenseColumn
        :sort-keys="['afterDepartment', 'afterPosition']"
        label="调整后"
        min-width="220"
        ><template #default="{ row }"
          ><div>
            {{ row.after.department }} · {{ row.after.position }}
            {{ row.after.gradeCode }}
          </div>
          <div v-if="row.salaryAfter" class="muted">
            基本薪资 ¥ {{ money(row.salaryAfter.baseSalary) }} · 津贴 ¥
            {{ money(row.salaryAfter.allowance) }}
          </div></template
        ></DenseColumn
      >
      <DenseColumn
        prop="effectiveDate"
        label="生效日期"
        width="120"
      /><DenseColumn
        prop="reason"
        label="异动原因"
        min-width="180"
        show-overflow-tooltip
      />
      <DenseColumn prop="status" :sort-labels="labels" label="状态" width="110"
        ><template #default="{ row }"
          ><ElTag :type="tagType(row.status)">{{
            labels[row.status as ChangeStatus]
          }}</ElTag></template
        ></DenseColumn
      >
      <DenseColumn label="操作" width="175"
        ><template #default="{ row }"
          ><ElButton
            v-if="row.status === 'draft'"
            link
            type="primary"
            @click="edit(row)"
            >编辑办理</ElButton
          ><ElButton :icon="actionIcons.view" v-else link type="primary" @click="view(row)"
            >查看详情</ElButton
          ><ElButton
            v-if="['draft', 'scheduled', 'failed'].includes(row.status)"
            link
            type="danger"
            :disabled="saving"
            @click="cancel(row)"
            >撤销</ElButton
          ></template
        ></DenseColumn
      >
      <template #empty
        ><ElEmpty description="暂无员工异动记录" :image-size="70"
      /></template>
    </ListTable>
    <template #dialogs>
      <ElDialog
        v-model="open"
        :title="editing ? '编辑员工异动' : '办理员工异动'"
        width="1000px"
        top="5vh"
        class="employee-change-dialog"
        :close-on-click-modal="false"
        :close-on-press-escape="!saving"
        :show-close="!saving"
      >
        <ElForm label-position="top" class="change-form" :disabled="saving">
          <ElFormItem label="员工" required
            ><ElSelect
              v-model="form.employeeId"
              filterable
              placeholder="搜索姓名或工号"
              @change="chooseEmployee"
              ><ElOption
                v-for="e in options.employees"
                :key="e.id"
                :value="e.id"
                :label="`${e.name} · ${e.employeeNo} · ${e.department}`" /></ElSelect
          ></ElFormItem>
          <ElFormItem label="异动类型" required
            ><ElSelect v-model="form.changeType"
              ><ElOption
                v-for="[key, label] in availableKinds"
                :key="key"
                :value="key"
                :label="label" /></ElSelect
          ></ElFormItem>
          <ElFormItem label="生效日期" required
            ><ElDatePicker
              v-model="form.effectiveDate"
              type="date"
              value-format="YYYY-MM-DD"
              :clearable="false"
              :disabled-date="
                (day: Date) =>
                  day.getTime() <
                  new Date(options.today + 'T00:00:00').getTime()
              "
          /></ElFormItem>
          <ElFormItem v-if="employee" label="当前岗位"
            ><div>
              {{ employee.department }} · {{ employee.position }}
              {{ employee.gradeCode }}
            </div></ElFormItem
          >
          <section v-if="hasJob" class="change-section full">
            <h3>岗位调整</h3>
            <div class="job-fields">
              <ElFormItem label="目标部门" required
                ><DepartmentSelect
                  v-model="targetDepartment"
                  :departments="options.departments"
                  :disabled="saving"
                  @update:model-value="
                    targetPosition = '';
                    form.gradeId = '';
                  " /></ElFormItem
              ><ElFormItem label="目标岗位" required
                ><ElSelect
                  v-model="targetPosition"
                  filterable
                  :disabled="!targetDepartment"
                  @change="form.gradeId = ''"
                  ><ElOption
                    v-for="p in positions"
                    :key="p"
                    :value="p"
                    :label="p" /></ElSelect></ElFormItem
              ><ElFormItem label="目标职级" required
                ><ElSelect
                  v-model="form.gradeId"
                  filterable
                  :disabled="!targetPosition"
                  ><ElOption
                    v-for="g in grades"
                    :key="g.id"
                    :value="g.id"
                    :label="g.code" /></ElSelect
              ></ElFormItem>
            </div>
          </section>
          <section v-if="hasSalary" class="change-section full">
            <h3>薪资调整 <small>单位：元／月</small></h3>
            <p class="salary-note">
              自
              {{ form.effectiveDate.slice(0, 7) || '所选月份' }}
              整月生效；已生成的工资批次不变。
            </p>
            <table class="salary-compare">
              <thead>
                <tr>
                  <th>序号</th><th>薪资项目</th>
                  <th>调整前</th>
                  <th>调整后</th>
                  <th>变化</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(field, index) in salaryFields" :key="field.key">
                  <td>{{ index + 1 }}</td>
                  <td>{{ field.label }}</td>
                  <td>
                    {{
                      employee?.salary ? money(employee.salary[field.key]) : '—'
                    }}
                  </td>
                  <td>
                    <ElInputNumber
                      v-model="form.salary[field.key]"
                      :min="0"
                      :max="999999999.99"
                      :precision="2"
                      controls-position="right"
                      :aria-label="`调整后${field.label}`"
                    />
                  </td>
                  <td
                    :class="{
                      'amount-up':
                        form.salary[field.key] * 100 >
                        (employee?.salary?.[field.key] || 0),
                    }"
                  >
                    {{
                      employee?.salary
                        ? money(
                            Math.round(form.salary[field.key] * 100) -
                              employee.salary[field.key],
                          )
                        : '新建'
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
          <ElFormItem label="异动原因" class="full" required
            ><ElInput
              v-model="form.reason"
              type="textarea"
              :rows="3"
              maxlength="1000"
              show-word-limit
              placeholder="填写调岗、调薪的原因"
          /></ElFormItem>
        </ElForm>
        <template #footer
          ><ElButton :disabled="saving" @click="open = false">取消</ElButton
          ><ElButton :icon="actionIcons.save" :loading="saving" @click="save(false)">保存草稿</ElButton
          ><ElButton type="primary" :loading="saving" @click="save(true)"
            >确认办理</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog :read-only="true"
        v-model="detailOpen"
        title="员工异动详情"
        width="900px"
        top="5vh"
        class="employee-change-dialog"
      >
        <template v-if="detail"
          ><div class="detail-heading">
            <strong>{{ detail.name }} · {{ detail.employeeNo }}</strong
            ><ElTag :type="tagType(detail.status)">{{
              labels[detail.status]
            }}</ElTag
            ><span
              >{{ kinds[detail.changeType] }} ·
              {{ detail.effectiveDate }} 生效</span
            >
          </div>
          <ElAlert
            v-if="detail.error"
            :title="detail.error"
            type="error"
            :closable="false"
            class="mb-3"
          />
          <table class="salary-compare">
            <thead>
              <tr>
                <th>序号</th><th>项目</th>
                <th>调整前</th>
                <th>调整后</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>1</td><td>部门</td>
                <td>{{ detail.before.department }}</td>
                <td>{{ detail.after.department }}</td>
              </tr>
              <tr>
                <td>2</td><td>岗位／职级</td>
                <td>
                  {{ detail.before.position }} {{ detail.before.gradeCode }}
                </td>
                <td>
                  {{ detail.after.position }} {{ detail.after.gradeCode }}
                </td>
              </tr>
              <tr
                v-for="(field, index) in detail.salaryAfter ? salaryFields : []"
                :key="field.key"
              >
                <td>{{ index + 3 }}</td><td>{{ field.label }}（元／月）</td>
                <td>
                  {{
                    detail.salaryBefore
                      ? money(detail.salaryBefore[field.key])
                      : '未建档'
                  }}
                </td>
                <td>{{ money(detail.salaryAfter![field.key]) }}</td>
              </tr>
            </tbody>
          </table>
          <h3 class="detail-label">异动原因</h3>
          <p class="reason">{{ detail.reason }}</p>
          <h3 class="detail-label">办理记录</h3>
          <div
            v-for="(event, index) in detail.history"
            :key="index"
            class="history-row"
          >
            <span>{{
              new Date(event.time).toLocaleString('zh-CN', {
                hour12: false,
                timeZone: 'Asia/Shanghai',
              })
            }}</span
            ><strong>{{ event.action }}</strong
            ><span>{{ event.actor }}</span>
          </div> </template
        ><template #footer
          ><ElButton @click="detailOpen = false">关闭</ElButton></template
        >
      </ElDialog>
    </template>
  </RbacPage>
</template>
<style scoped>
.change-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-bottom: 12px;
}
.status-tabs {
  display: inline-flex;
  max-width: 100%;
  gap: 2px;
  padding: 2px;
  overflow-x: auto;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 9px;
  background: var(--el-fill-color-light);
  vertical-align: top;
}
.status-tabs button {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 28px;
  padding: 3px 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-family: inherit;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s,
    box-shadow 0.15s;
}
.status-tabs button:hover {
  color: var(--el-color-primary);
  background: var(--el-fill-color-blank);
}
.status-tabs button:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}
.status-tabs .selected {
  color: var(--el-color-primary);
  background: var(--el-fill-color-blank);
  border-color: var(--el-border-color-lighter);
  box-shadow: var(--el-box-shadow-lighter);
  font-weight: 500;
}
.status-tabs span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  border-radius: 5px;
  background: var(--el-fill-color);
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}
.status-tabs .selected span {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.change-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 540px;
  min-width: 0;
  flex-wrap: wrap;
}
.change-filters > .el-input {
  width: 260px;
  max-width: 100%;
}
.change-filters > .el-select {
  width: 140px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.change-form {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 20px;
}
.full {
  grid-column: 1/-1;
}
.change-form :deep(.el-select),
.change-form :deep(.el-date-editor) {
  width: 100%;
}
.change-section {
  border: 1px solid var(--el-border-color-lighter);
  padding: 16px;
  border-radius: 8px;
  margin-bottom: 18px;
}
.change-section h3 {
  font-weight: 600;
  margin-bottom: 12px;
}
.change-section small {
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
  margin-left: 10px;
}
.job-fields {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 16px;
}
.job-fields :deep(.el-form-item) {
  margin-bottom: 0;
}
.salary-note {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-bottom: 12px;
}
.salary-compare {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.salary-compare th,
.salary-compare td {
  padding: 8px 12px;
  border: 1px solid var(--el-border-color-lighter);
  text-align: left;
}
.salary-compare th {
  background: var(--el-fill-color-light);
  font-weight: 500;
}
.salary-compare .el-input-number {
  width: 180px;
}
.amount-up {
  color: var(--el-color-primary);
}
.detail-heading {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 20px;
  flex-wrap: wrap;
}
.detail-label {
  font-weight: 600;
  margin: 18px 0 10px;
}
.reason {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.history-row {
  display: flex;
  gap: 20px;
  padding: 8px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 13px;
}
.history-row span {
  color: var(--el-text-color-secondary);
}
:global(.employee-change-dialog) {
  max-width: calc(100vw - 32px);
}
:global(.employee-change-dialog .el-dialog__body) {
  max-height: 70vh;
  overflow: auto;
}
@media (max-width: 700px) {
  .change-form,
  .job-fields {
    grid-template-columns: 1fr;
  }
  .salary-compare th,
  .salary-compare td {
    padding: 6px;
  }
  .salary-compare .el-input-number {
    width: 120px;
  }
}
</style>
