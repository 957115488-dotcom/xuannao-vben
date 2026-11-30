<script setup lang="ts">
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import ListTable from '#/components/dense-table/ListTable';
import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  ElButton,
  ElDatePicker,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElTag,
  ElMessage,
} from 'element-plus';
import { requestClient } from '#/api/request';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import RbacPage from '../rbac/RbacPage.vue';
import { money, salaryLabels, type SalaryAmounts, type PayrollEvent } from './payroll-model';
interface Grade {
  id: string;
  name: string;
  code: string;
  category: string;
  deptId: string;
  department: string;
  salaryBand: string;
  active: boolean;
  canCreate: boolean;
}
interface Standard extends SalaryAmounts {
  id: string;
  gradeId: string;
  effectiveMonth: string;
  revision: number;
  note: string;
  canEdit: boolean;
  updatedAt: string;
  history: PayrollEvent[];
  versions: (SalaryAmounts & { revision: number; note: string; updatedAt: string })[];
}
const router = useRouter(),
  grades = ref<Grade[]>([]),
  standards = ref<Standard[]>([]),
  loading = ref(false),
  busy = ref(false),
  error = ref(''),
  search = ref(''),
  dialog = ref(false),
  historyOpen = ref(false),
  grade = ref<Grade>(),
  selected = ref<Standard>();
const currentMonth = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
const period = ref(currentMonth()),
  keys = Object.keys(salaryLabels) as (keyof SalaryAmounts)[];
const form = ref({
  effectiveMonth: currentMonth(),
  baseSalary: 0,
  allowance: 0,
  performanceBase: 0,
  socialInsurance: 0,
  housingFund: 0,
  tax: 0,
  note: '',
});
const { department, departments, includeChildren, matches: matchesDepartment } = useDepartmentFilter();
const rows = computed(() =>
  grades.value
    .filter(
      (g) =>
        (!search.value || `${g.name} ${g.code}`.includes(search.value)) &&
        matchesDepartment(g.deptId || g.department),
    )
    .map((g) => ({
      ...g,
      standard: standards.value
        .filter((s) => s.gradeId === g.id && s.effectiveMonth <= period.value)
        .sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth))[0],
    })),
);
const history = computed(() =>
  standards.value
    .filter((s) => s.gradeId === grade.value?.id)
    .sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth))
    .flatMap((s) => [
      { ...s, current: true },
      ...s.versions.map((v) => ({ ...v, effectiveMonth: s.effectiveMonth, current: false })),
    ]),
);
async function refresh() {
  loading.value = true;
  error.value = '';
  try {
    const data = await requestClient.get<{ grades: Grade[]; items: Standard[] }>(
      '/oa/payroll/standards',
    );
    grades.value = data.grades;
    standards.value = data.items;
  } catch {
    error.value = '薪资标准加载失败，请重试';
  } finally {
    loading.value = false;
  }
}
function open(g: Grade, s?: Standard, newVersion = false) {
  grade.value = g;
  selected.value = newVersion ? undefined : s;
  form.value = {
    effectiveMonth: newVersion ? currentMonth() : s?.effectiveMonth || currentMonth(),
    ...Object.fromEntries(keys.map((k) => [k, s ? s[k] / 100 : 0])),
    note: newVersion ? '' : s?.note || '',
  } as typeof form.value;
  dialog.value = true;
}
async function save() {
  if (!grade.value || !form.value.note.trim())
    return void ElMessage.warning('请填写制定或调整原因');
  busy.value = true;
  try {
    const body = {
      ...form.value,
      gradeId: grade.value.id,
      ...(selected.value ? { revision: selected.value.revision } : {}),
    };
    if (selected.value) await requestClient.put(`/oa/payroll/standards/${selected.value.id}`, body);
    else await requestClient.post('/oa/payroll/standards', body);
    dialog.value = false;
    ElMessage.success('职级薪资标准已保存');
    await refresh();
  } catch {
  } finally {
    busy.value = false;
  }
}
onMounted(refresh);
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ department, includeChildren, search, period });
</script>
<template>
  <RbacPage
    title="职级薪资标准"
    description="先为岗位职级设置默认薪资，员工入职选择职级后，按入职月份自动建立薪资档案。"
    :loading="loading"
    :error="error"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton @click="router.push('/oa/job-grade')">维护岗位职级</ElButton
      ><ElButton @click="router.push('/oa/salary-profiles')">员工薪资档案</ElButton></template
    >

    <ListTable :data="rows" border
       @filters-apply="applyFilterDraft(); refresh()" @filters-reset="search = ''; department = ''; includeChildren = true; period = currentMonth(); refresh(); resetFilterDraft()">
<template #filter-prefix><DepartmentFilter data-filter-key="deptId" v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren" :departments="departments"  />
<ElInput data-filter-key="search" :prefix-icon="actionIcons.search" @keyup.enter="applyFilterDraft(); refresh()"
        v-model="filterDraft.search"
        placeholder="搜索岗位 / 职级编码"
        clearable
        style="width: 230px"
      />
<ElDatePicker data-filter-key="period"
        v-model="filterDraft.period"
        type="month"
        value-format="YYYY-MM"
        :clearable="false"
        style="width: 170px"
      />
<span class="standard-muted">查看指定月份生效的标准</span></template>
<ElTableColumn prop="department" :filter-keys="['deptId','department']" :filter-departments="departments" label="部门" min-width="120" /><ElTableColumn
        prop="name" :filter-options="[...new Set(grades.map(g => g.name))]" filter-kind="select"
        label="岗位"
        min-width="130"
      /><ElTableColumn prop="code" :filter-options="[...new Set(grades.map(g => g.code))]" filter-kind="select" label="职级" width="90" /><ElTableColumn
        prop="salaryBand"
        label="参考薪资带宽"
        min-width="130"
      /><ElTableColumn :sort-value="row => row.standard?.baseSalary" filter-kind="number" :filter-scale="100" label="基本薪资（元）" width="140" align="right"
        ><template #default="{ row }">{{
          row.standard ? money(row.standard.baseSalary) : '—'
        }}</template></ElTableColumn
      ><ElTableColumn :sort-value="row => row.standard ? [row.standard.allowance,row.standard.performanceBase] : []" filter-kind="number" :filter-scale="100" label="津贴 / 绩效基数" min-width="160" align="right"
        ><template #default="{ row }">{{
          row.standard
            ? `${money(row.standard.allowance)} / ${money(row.standard.performanceBase)}`
            : '—'
        }}</template></ElTableColumn
      ><ElTableColumn :sort-value="row => row.standard?.effectiveMonth" label="生效月份" width="120"
        ><template #default="{ row }">{{
          row.standard?.effectiveMonth || '—'
        }}</template></ElTableColumn
      ><ElTableColumn :sort-value="row => !row.active ? '职级已停用' : row.standard ? '已配置' : '待配置'" :filter-options="['职级已停用','已配置','待配置']" label="配置状态" width="115"
        ><template #default="{ row }"
          ><ElTag :type="!row.active ? 'info' : row.standard ? 'success' : 'warning'">{{
            !row.active ? '职级已停用' : row.standard ? '已配置' : '待配置'
          }}</ElTag></template
        ></ElTableColumn
      ><ElTableColumn label="操作" width="220" fixed="right"
        ><template #default="{ row }"
          ><ElButton
            v-if="row.active && (row.standard?.canEdit || (!row.standard && row.canCreate))"
            link
            type="primary"
            @click="open(row, row.standard)"
            >{{ row.standard ? '编辑标准' : '设置薪资' }}</ElButton
          ><ElButton :icon="actionIcons.add"
            v-if="row.active && row.standard && row.canCreate"
            link
            type="primary"
            @click="open(row, row.standard, true)"
            >新增生效版本</ElButton
          ><ElButton
            link
            type="primary"
            @click="
              grade = row;
              historyOpen = true;
            "
            >历史</ElButton
          ></template
        ></ElTableColumn
      ></ListTable
    >
    <ElEmpty
      v-if="!grades.length"
      description="暂无可维护的职级，请检查岗位职级和薪资权限"
      :image-size="64"
    />
    <template #dialogs>
      <ElDialog
        v-model="dialog"
        :title="`${grade?.name || ''} · ${grade?.code || ''} 薪资标准`"
        width="780px"
        top="5vh"
        class="salary-standard-dialog"
        :close-on-click-modal="false"
        :show-close="!busy"
        :close-on-press-escape="!busy"
      >
        <p class="standard-muted">
          {{ grade?.department }} · {{ grade?.category }} · 参考带宽：{{
            grade?.salaryBand || '未设置'
          }}
        </p>
        <ElForm label-position="top" :disabled="busy"
          ><div class="standard-grid">
            <ElFormItem label="生效月份" required
              ><ElDatePicker
                v-model="form.effectiveMonth"
                type="month"
                value-format="YYYY-MM"
                :disabled="!!selected"
            /></ElFormItem>
            <div class="standard-muted standard-note">
              根据员工入职月份，采用不晚于该月份的最近一版标准。
            </div>
            <ElFormItem
              v-for="key in keys"
              :key="key"
              :label="`${salaryLabels[key]}（元/月）`"
              required
              ><ElInputNumber
                v-model="form[key]"
                :min="0"
                :max="999999999"
                :precision="2"
                controls-position="right" /></ElFormItem
            ><ElFormItem label="制定 / 调整原因" required class="standard-full"
              ><ElInput v-model="form.note" maxlength="500"
            /></ElFormItem></div
        ></ElForm>
        <p class="standard-muted">
          绩效基数参与月度绩效核算；个人社保、公积金及个税为默认核定金额，可在工资核对时调整。
        </p>
        <template #footer
          ><ElButton :disabled="busy" @click="dialog = false">取消</ElButton
          ><ElButton :icon="actionIcons.save" type="primary" :loading="busy" @click="save">保存标准</ElButton></template
        >
      </ElDialog>
      <ElDialog :read-only="true"
        v-model="historyOpen"
        :title="`${grade?.name || ''} ${grade?.code || ''} · 薪资标准历史`"
        width="920px"
        top="6vh"
        class="salary-standard-dialog"
        ><ElTable :data="history" border
          ><ElTableColumn prop="effectiveMonth" label="生效月份" width="110" /><ElTableColumn
            prop="revision"
            label="修订版"
            width="80" /><ElTableColumn
            v-for="key in keys"
            :key="key"
            :label="salaryLabels[key]"
            min-width="110"
            ><template #default="{ row }">{{ money(row[key]) }}</template></ElTableColumn
          ><ElTableColumn prop="note" label="原因" min-width="170" /></ElTable
        ><template #footer
          ><ElButton @click="historyOpen = false">关闭</ElButton></template
        ></ElDialog
      >
    </template>
  </RbacPage>
</template>
<style scoped>
.standard-toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.standard-muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.7;
}
.standard-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 20px;
  margin-top: 12px;
}
.standard-grid :deep(.el-input-number),
.standard-grid :deep(.el-date-editor) {
  width: 100%;
}
.standard-grid :deep(.el-form-item) {
  margin-bottom: 14px;
}
.standard-note {
  align-self: center;
}
.standard-full {
  grid-column: 1/-1;
}
</style>
<style>
.salary-standard-dialog.el-dialog {
  display: flex;
  flex-direction: column;
  max-width: calc(100vw - 32px);
  max-height: 90vh;
}
.salary-standard-dialog .el-dialog__body {
  overflow: auto;
  min-height: 0;
}
.salary-standard-dialog .el-dialog__header,
.salary-standard-dialog .el-dialog__footer {
  flex-shrink: 0;
}
</style>
