<script setup lang="ts">
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import { peopleOfficeStatusType } from '#/components/people-office/status';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import ListTable from '#/components/dense-table/ListTable';
import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import { computed, onMounted, onActivated, onDeactivated, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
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
  ElTabPane,
  ElTabs,
  ElTag,
  ElTimeline,
  ElTimelineItem,
} from 'element-plus';
import { requestClient } from '#/api/request';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import RbacPage from '../rbac/RbacPage.vue';
import TrainingMaterials from './TrainingMaterials.vue';
import { downloadXlsx, previewXlsx } from './xlsx';
import {
  money,
  payrollStatuses as labels,
  salaryLabels,
  type SalaryAmounts,
  type SalaryProfile,
  type PayrollBatch,
  type PayrollLine,
  type BatchSummary,
  type EmployeeOption,
  type Payslip,
} from './payroll-model';
const props = defineProps<{
  view: 'profiles' | 'batches' | 'approvals' | 'payments' | 'slips' | 'legacy';
}>();
const pages = {
  profiles: {
    title: '员工薪资档案',
    description: '查看每位员工当前薪资、职级来源及生效历史，按需办理个人调薪。',
  },
  batches: {
    title: '月度工资批次',
    description: '按月汇总员工薪资、考勤与绩效，逐人核对后提交工资审批。',
  },
  approvals: { title: '工资审批', description: '核对已提交的工资批次，审批通过后进入工资发放。' },
  payments: {
    title: '工资发放',
    description: '登记实际发放结果与凭证，全部发放成功后发布个人工资条。',
  },
  slips: { title: '我的工资条', description: '查看和下载本人已发布的工资条。' },
  legacy: { title: '历史薪资记录', description: '查询旧版独立薪资记录。' },
};
const pageInfo = computed(() => pages[props.view]);
const profileScope = ref('current');
const api = '/oa/payroll';
const leaveLabels: Record<string, string> = {
  annual: '年假',
  personal: '事假',
  sick: '病假',
  other: '其他',
};
const route = useRoute(),
  router = useRouter();
const loading = ref(false),
  busy = ref(false),
  error = ref(''),
  search = ref(''),
  periodFilter = ref(''),
  statusFilter = ref('');
const employees = ref<EmployeeOption[]>([]),
  profiles = ref<SalaryProfile[]>([]),
  batches = ref<BatchSummary[]>([]),
  slips = ref<Payslip[]>([]),
  legacy = ref<Record<string, string>[]>([]),
  canManage = ref(false);
const profileOpen = ref(false),
  generateOpen = ref(false),
  batchOpen = ref(false),
  lineOpen = ref(false),
  paymentOpen = ref(false),
  slipOpen = ref(false);
const selectedProfile = ref<SalaryProfile>(),
  batch = ref<PayrollBatch>(),
  line = ref<PayrollLine>(),
  slip = ref<Payslip>();
const workflow = computed(() => {
  const c = batch.value?.capabilities;
  return {
    edit: props.view === 'batches' && !!c?.edit,
    submit: props.view === 'batches' && !!c?.submit,
    cancel: props.view === 'batches' && !!c?.cancel,
    approve: props.view === 'approvals' && !!c?.approve,
    pay: props.view === 'payments' && !!c?.pay,
    publish: props.view === 'payments' && !!c?.publish,
    export: !!c?.export,
  };
});
const reviewerId = ref(''),
  batchTab = ref('lines'),
  lineTab = ref('amounts'),
  fileKey = ref(0),
  fileEditor = ref<InstanceType<typeof TrainingMaterials>>();
const thisMonth = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
const emptyAmounts = (): SalaryAmounts => ({
  baseSalary: 0,
  allowance: 0,
  performanceBase: 0,
  socialInsurance: 0,
  housingFund: 0,
  tax: 0,
});
const form = ref({ ...emptyAmounts(), employeeId: '', effectiveMonth: thisMonth(), note: '' });
const generate = ref({ period: thisMonth(), employeeIds: [] as string[] });
const editLine = ref({
  bonus: 0,
  deduction: 0,
  adjustment: 0,
  socialInsurance: 0,
  housingFund: 0,
  tax: 0,
  adjustmentNote: '',
  checked: false,
  checkNote: '',
});
const payment = ref({
  status: 'success',
  amount: 0,
  paidAt: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' }),
  receiptNo: '',
  note: '',
});
const salaryKeys = Object.keys(salaryLabels) as (keyof SalaryAmounts)[];
const adjustmentLabels = {
  bonus: '绩效奖金',
  adjustment: '其他调整（可为负数）',
  deduction: '考勤及其他扣款',
  socialInsurance: '个人社保',
  housingFund: '个人公积金',
  tax: '核定个税',
};
const adjustmentKeys = Object.keys(adjustmentLabels) as (keyof typeof adjustmentLabels)[];
const { department: profileDepartment, departments, includeChildren, matches: matchesDepartment } = useDepartmentFilter();
const filteredProfiles = computed(() => {
  let data: (SalaryProfile & { missing?: boolean })[] = profiles.value;
  if (profileScope.value === 'current')
    data = [...new Set(data.map((p) => p.employeeId))].flatMap((id) => {
      const all = data
        .filter((p) => p.employeeId === id)
        .sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth));
      const current = all.find((p) => p.effectiveMonth <= thisMonth());
      return current ? [current] : [];
    });
  if (profileScope.value === 'current')
    for (const e of employees.value.filter((e) => e.eligible))
      if (!data.some((p) => p.employeeId === e.id))
        data.push({
          ...emptyAmounts(),
          id: 'missing:' + e.id,
          employeeId: e.id,
          name: e.name,
          deptId: e.deptId,
          department: e.department,
          currentGradeCode: e.currentGradeCode,
          effectiveMonth: '—',
          note: '',
          revision: 0,
          canEdit: false,
          history: [],
          versions: [],
          missing: true,
        });
  return data.filter((p) => matchesDepartment(p.deptId || p.department) && (!search.value || p.name.includes(search.value)));
});
const filteredBatches = computed(() =>
  batches.value.filter(
    (b) =>
      (props.view === 'approvals'
        ? b.status === 'submitted'
        : props.view === 'payments'
          ? ['approved', 'paying', 'paid', 'published'].includes(b.status)
          : true) &&
      (!periodFilter.value || b.period === periodFilter.value) &&
      (!statusFilter.value || b.status === statusFilter.value),
  ),
);
const filteredSlips = computed(() =>
  slips.value.filter((s) => !periodFilter.value || s.period === periodFilter.value),
);
const totalNet = computed(() => batch.value?.lines.reduce((sum, l) => sum + l.netPay, 0) || 0);
const checkedCount = computed(() => batch.value?.lines.filter((l) => l.checked).length || 0);
const previewNet = computed(() =>
  line.value
    ? (line.value.baseSalary + line.value.allowance) / 100 +
      editLine.value.bonus +
      editLine.value.adjustment -
      editLine.value.deduction -
      editLine.value.socialInsurance -
      editLine.value.housingFund -
      editLine.value.tax
    : 0,
);
const profileVersions = computed(() =>
  selectedProfile.value
    ? profiles.value
        .filter((p) => p.employeeId === selectedProfile.value?.employeeId)
        .sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth))
        .flatMap((p) => [
          { ...p, updatedAt: p.effectiveMonth + ' 生效 · 当前修订' },
          ...p.versions.slice().reverse(),
        ])
    : [],
);
const availableEmployees = computed(() =>
  employees.value.filter(
    (e) => e.eligible && (!e.joinDate || e.joinDate.slice(0, 7) <= generate.value.period),
  ),
);
function hasProfile(id: string) {
  return profiles.value.some(
    (p) => p.employeeId === id && p.effectiveMonth <= generate.value.period,
  );
}
function department(id: string) {
  return employees.value.find((e) => e.deptId === id)?.department || id;
}
function date(value: string) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';
}
async function refresh() {
  loading.value = true;
  error.value = '';
  try {
    const opts = await requestClient.get<{ employees: EmployeeOption[]; canManage: boolean }>(
      `${api}/options`,
    );
    employees.value = opts.employees;
    canManage.value = opts.canManage;
    const [p, b, s, l] = await Promise.all([
      ['profiles', 'batches'].includes(props.view)
        ? requestClient.get<{ items: SalaryProfile[] }>(`${api}/profiles`)
        : Promise.resolve({ items: [] as SalaryProfile[] }),
      ['batches', 'approvals', 'payments'].includes(props.view)
        ? requestClient.get<{ items: BatchSummary[] }>(`${api}/batches`)
        : Promise.resolve({ items: [] as BatchSummary[] }),
      props.view === 'slips'
        ? requestClient.get<{ items: Payslip[] }>(`${api}/slips`)
        : Promise.resolve({ items: [] as Payslip[] }),
      props.view === 'legacy'
        ? requestClient.get<{ items: Record<string, string>[] }>(`${api}/legacy`)
        : Promise.resolve({ items: [] as Record<string, string>[] }),
    ]);
    profiles.value = p.items;
    batches.value = b.items;
    slips.value = s.items;
    legacy.value = l.items;
  } catch {
    error.value = '薪资数据加载失败，请刷新重试。';
  } finally {
    loading.value = false;
  }
}
function openProfile(row?: SalaryProfile, version = false) {
  selectedProfile.value = version ? undefined : row;
  form.value = {
    employeeId: row?.employeeId || '',
    effectiveMonth: version ? thisMonth() : row?.effectiveMonth || thisMonth(),
    note: '',
    ...Object.fromEntries(salaryKeys.map((k) => [k, row ? row[k] / 100 : 0])),
  } as typeof form.value;
  if (row && !version) form.value.note = row.note;
  profileOpen.value = true;
}
function openMissingProfile(employeeId: string) {
  openProfile();
  form.value.employeeId = employeeId;
}
async function saveProfile() {
  if (!form.value.employeeId || !form.value.effectiveMonth || !form.value.note.trim())
    return void ElMessage.warning('请选择员工、生效月份，并填写建档或调薪原因');
  busy.value = true;
  try {
    if (selectedProfile.value)
      await requestClient.put(`${api}/profiles/${selectedProfile.value.id}`, {
        ...form.value,
        revision: selectedProfile.value.revision,
      });
    else await requestClient.post(`${api}/profiles`, form.value);
    profileOpen.value = false;
    ElMessage.success('薪资档案已保存');
    await refresh();
  } catch {
  } finally {
    busy.value = false;
  }
}
async function createBatch() {
  busy.value = true;
  try {
    batch.value = await requestClient.post<PayrollBatch>(`${api}/batches`, generate.value);
    generateOpen.value = false;
    batchTab.value = 'lines';
    reviewerId.value = '';
    batchOpen.value = true;
    await refresh();
  } catch {
  } finally {
    busy.value = false;
  }
}
async function showBatch(id: string) {
  try {
    batch.value = await requestClient.get<PayrollBatch>(`${api}/batches/${id}`);
    reviewerId.value = '';
    batchTab.value = 'lines';
    batchOpen.value = true;
  } catch {}
}
async function batchAction(action: string, body: Record<string, unknown> = {}) {
  if (!batch.value) return;
  busy.value = true;
  try {
    batch.value = await requestClient.post<PayrollBatch>(
      `${api}/batches/${batch.value.id}/${action}`,
      { revision: batch.value.revision, ...body },
    );
    ElMessage.success('操作成功');
    await refresh();
    return true;
  } catch {
    return false;
  } finally {
    busy.value = false;
  }
}
async function confirmAction(action: string, message: string) {
  try {
    await ElMessageBox.confirm(message, '确认操作', {
      confirmButtonText: '确认',
      cancelButtonText: '取消',
      type: 'warning',
    });
  } catch {
    return;
  }
  await batchAction(action);
}
async function withNote(action: string, title: string) {
  try {
    const { value } = await ElMessageBox.prompt('请填写处理意见，系统会保留操作记录。', title, {
      inputType: 'textarea',
      inputValidator: (v) => !!v?.trim() || '请填写处理意见',
      confirmButtonText: '确认',
      cancelButtonText: '取消',
    });
    await batchAction(action, { note: value });
  } catch {}
}
function showLine(row: PayrollLine) {
  line.value = row;
  lineTab.value = 'amounts';
  editLine.value = {
    bonus: row.bonus / 100,
    deduction: row.deduction / 100,
    adjustment: row.adjustment / 100,
    socialInsurance: row.socialInsurance / 100,
    housingFund: row.housingFund / 100,
    tax: row.tax / 100,
    adjustmentNote: row.adjustmentNote,
    checked: row.checked,
    checkNote: row.checkNote,
  };
  lineOpen.value = true;
}
async function saveLine() {
  if (await batchAction('line', { lineId: line.value!.id, ...editLine.value }))
    lineOpen.value = false;
}
function showPayment(row: PayrollLine) {
  line.value = row;
  payment.value = {
    status: 'success',
    amount: row.netPay / 100,
    paidAt: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' }),
    receiptNo: '',
    note: '',
  };
  fileKey.value++;
  paymentOpen.value = true;
}
async function savePayment() {
  if (!batch.value || !line.value) return;
  busy.value = true;
  try {
    const materials = (await fileEditor.value?.payload()) || [];
    batch.value = await requestClient.post<PayrollBatch>(
      `${api}/batches/${batch.value.id}/payment`,
      { revision: batch.value.revision, lineId: line.value.id, ...payment.value, materials },
    );
    fileEditor.value?.markSaved();
    paymentOpen.value = false;
    ElMessage.success('发放结果已登记');
    await refresh();
  } catch {
  } finally {
    busy.value = false;
  }
}
function goSource(path: string) {
  lineOpen.value = false;
  batchOpen.value = false;
  void router.push(path);
}
function showSlip(row: Payslip) {
  slip.value = row;
  slipOpen.value = true;
}
async function exportBatch() {
  if (!batch.value) return;
  try {
    const data = await requestClient.get<PayrollBatch>(`${api}/batches/${batch.value.id}/export`);
    downloadXlsx(
      `${data.period}工资核对表`,
      '工资明细',
      [
        '姓名',
        '部门',
        '基本薪资',
        '津贴',
        '绩效奖金',
        '其他调整',
        '扣款',
        '社保',
        '公积金',
        '个税',
        '应发',
        '实发',
        '核对说明',
        '发放结果',
      ],
      data.lines.map((l) => [
        l.name,
        l.department,
        ...[
          l.baseSalary,
          l.allowance,
          l.bonus,
          l.adjustment,
          l.deduction,
          l.socialInsurance,
          l.housingFund,
          l.tax,
          l.grossPay,
          l.netPay,
        ].map(money),
        l.checkNote,
        l.payment?.status === 'success'
          ? '成功'
          : l.payment?.status === 'failed'
            ? '失败'
            : '待发放',
      ]),
    );
  } catch {}
}
function exportSlip(preview: unknown = false) {
  if (!slip.value) return;
  const s = slip.value;
  (preview === true ? previewXlsx : downloadXlsx)(
    `${s.period}个人工资条`,
    '工资条',
    [
      '月份',
      '姓名',
      '部门',
      '基本薪资',
      '固定津贴',
      '绩效奖金',
      '其他调整',
      '扣款',
      '个人社保',
      '公积金',
      '个税',
      '应发',
      '实发',
      '实际到账',
      '发放日期',
    ],
    [
      [
        s.period,
        s.name,
        s.department,
        ...[
          s.baseSalary,
          s.allowance,
          s.bonus,
          s.adjustment,
          s.deduction,
          s.socialInsurance,
          s.housingFund,
          s.tax,
          s.grossPay,
          s.netPay,
          s.paidAmount,
        ].map(money),
        s.paidAt,
      ],
    ],
  );
}
async function linked() {
  if (typeof route.query.batchId === 'string') await showBatch(route.query.batchId);
  if (typeof route.query.slipId === 'string') {
    try {
      showSlip(await requestClient.get<Payslip>(`${api}/slips/${route.query.slipId}`));
    } catch {}
  }
}
let initialized = false;
onActivated(() => {
  if (initialized) void refresh();
});
onDeactivated(() => {
  if (!busy.value) {
    profileOpen.value = false;
    generateOpen.value = false;
    batchOpen.value = false;
    lineOpen.value = false;
    paymentOpen.value = false;
    slipOpen.value = false;
  }
});
onMounted(async () => {
  await refresh();
  await linked();
  initialized = true;
});
watch(() => [route.query.batchId, route.query.slipId], linked);
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ periodFilter, statusFilter, search, profileDepartment, includeChildren, profileScope });
</script>
<template>
  <RbacPage
    :title="pageInfo.title"
    :description="pageInfo.description"
    :loading="loading"
    :error="error"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton v-if="view === 'profiles'" @click="router.push('/oa/salary-standards')"
        >职级薪资标准</ElButton
      ><ElButton v-if="view === 'batches'" @click="router.push('/oa/salary-profiles')"
        >员工薪资档案</ElButton
      ><ElButton v-if="view === 'profiles'" @click="router.push('/oa/payroll-history')"
        >旧版记录</ElButton
      ><ElButton v-if="view === 'profiles' && employees.length" @click="openProfile()"
        >维护薪资档案</ElButton
      ><ElButton :icon="actionIcons.add"
        v-if="view === 'batches' && employees.length"
        type="primary"
        @click="
          generate = { period: thisMonth(), employeeIds: [] };
          generateOpen = true;
        "
        >生成月度批次</ElButton
      ></template
    >
    <div>
      <section v-if="['batches', 'approvals', 'payments'].includes(view)">

        <ListTable :data="filteredBatches" border
           @filters-apply="applyFilterDraft(); refresh()" @filters-reset="search = ''; periodFilter = ''; statusFilter = ''; profileDepartment = ''; includeChildren = true; profileScope = 'current'; refresh(); resetFilterDraft()">
<template #filter-prefix><ElDatePicker data-filter-key="period"
            v-model="filterDraft.periodFilter"
            type="month"
            value-format="YYYY-MM"
            placeholder="全部月份"
            clearable
          />
<ElSelect data-filter-key="status" v-model="filterDraft.statusFilter" placeholder="全部状态" clearable style="width: 160px"
            ><ElOption
              v-for="(label, key) in labels"
              :key="key"
              :label="label"
              :value="key" /></ElSelect
          >
<span class="muted">核对前可调整；审批通过后金额锁定。</span></template>
<ElTableColumn prop="period" label="工资月份" width="125" /><ElTableColumn
            prop="name"
            label="批次名称"
            min-width="180"
          /><ElTableColumn prop="count" label="人数" width="90" /><ElTableColumn
            prop="total" filter-kind="number" :filter-scale="100"
            label="实发合计（元）"
            width="160"
            ><template #default="{ row }">{{ money(row.total) }}</template></ElTableColumn
          ><ElTableColumn :filter-keys="['paid','count']" filter-kind="number" label="发放进度" width="120"
            ><template #default="{ row }">{{ row.paid }} / {{ row.count }}</template></ElTableColumn
          ><ElTableColumn prop="status" :sort-labels="labels" label="状态" width="110"
            ><template #default="{ row }"
              ><ElTag
                :type="peopleOfficeStatusType(row.status)"
                >{{ labels[row.status] }}</ElTag
              ></template
            ></ElTableColumn
          ><ElTableColumn label="操作" width="155"
            ><template #default="{ row }"
              ><ElButton :icon="actionIcons.view" link type="primary" @click="showBatch(row.id)">{{
                view === 'approvals' && row.capabilities?.approve
                  ? '核对审批'
                  : view === 'payments' && row.capabilities?.pay
                    ? '登记发放'
                    : view === 'payments' && row.capabilities?.publish
                      ? '发布工资条'
                      : '查看批次'
              }}</ElButton></template
            ></ElTableColumn
          >
        <template #empty><ElEmpty
          :description="
            view === 'batches'
              ? '先维护员工薪资档案，再生成首个月度工资批次'
              : view === 'approvals'
                ? '暂无待审批工资批次'
                : '审批通过的批次将在此登记发放'
          "
          :image-size="64"
        /></template></ListTable>
      </section>
      <section v-if="view === 'profiles'">

        <ListTable :data="filteredProfiles" border
           @filters-apply="applyFilterDraft(); refresh()" @filters-reset="search = ''; periodFilter = ''; statusFilter = ''; profileDepartment = ''; includeChildren = true; profileScope = 'current'; refresh(); resetFilterDraft()">
<template #filter-prefix><ElInput data-filter-key="search" :prefix-icon="actionIcons.search" @keyup.enter="applyFilterDraft(); refresh()"
            v-model="filterDraft.search"
            placeholder="搜索员工姓名"
            clearable
            style="width: 240px"
          />
<DepartmentFilter data-filter-key="deptId" v-model="filterDraft.profileDepartment" v-model:include-children="filterDraft.includeChildren" :departments="departments" />
<ElSelect data-filter-key="profileScope" v-model="filterDraft.profileScope" style="width: 150px"
            ><ElOption label="当前生效薪资" value="current" /><ElOption
              label="全部生效版本"
              value="all" /></ElSelect
          >
</template>
<ElTableColumn prop="name" label="员工" min-width="130" fixed /><ElTableColumn
            :filter-keys="['department','deptId']" :filter-departments="departments" label="部门"
            width="120"
            ><template #default="{ row }">{{
              row.department || department(row.deptId)
            }}</template></ElTableColumn
          ><ElTableColumn prop="effectiveMonth" label="生效月份" width="110" /><ElTableColumn
            prop="currentGradeCode" :filter-options="[...new Set(profiles.map(p => p.currentGradeCode).filter((value): value is string => !!value && value !== '***'))]" filter-kind="select" label="当前职级"
            width="100"
            ><template #default="{ row }">{{
              row.currentGradeCode || '未关联'
            }}</template></ElTableColumn
          ><ElTableColumn :sort-value="(row: any) => row.missing ? '尚无生效档案' : row.standardId ? row.gradeName + ' ' + row.gradeCode + ' 标准' : '人工建档'" label="薪资来源" min-width="160"
            ><template #default="{ row }"
              >{{
                row.missing
                  ? '尚无生效档案'
                  : row.standardId
                    ? row.gradeName + ' ' + row.gradeCode + ' 标准'
                    : '人工建档'
              }}{{ row.standardId && row.revision > 1 ? ' / 已调整' : '' }}</template
            ></ElTableColumn
          ><ElTableColumn
            v-for="key in salaryKeys"
            :key="key"
            :label="salaryLabels[key]" :prop="key" filter-kind="number" :filter-scale="100" align="right"
            min-width="115"
            ><template #default="{ row }">{{
              row.missing ? '—' : money(row[key])
            }}</template></ElTableColumn
          ><ElTableColumn label="操作" width="170" fixed="right"
            ><template #default="{ row }"
              ><ElButton :icon="row.missing ? actionIcons.add : row.canEdit ? actionIcons.edit : actionIcons.view"
                link
                type="primary"
                @click="row.missing ? openMissingProfile(row.employeeId) : openProfile(row)"
                >{{ row.missing ? '建立档案' : row.canEdit ? '编辑 / 历史' : '查看历史' }}</ElButton
              ><ElButton v-if="row.canEdit" link type="primary" @click="openProfile(row, true)"
                >调薪</ElButton
              ></template
            ></ElTableColumn
          ></ListTable
        >
      </section>
      <section v-if="view === 'slips'">

        <ListTable :data="filteredSlips" border
           @filters-apply="applyFilterDraft(); refresh()" @filters-reset="search = ''; periodFilter = ''; statusFilter = ''; profileDepartment = ''; includeChildren = true; profileScope = 'current'; refresh(); resetFilterDraft()">
<template #filter-prefix><ElDatePicker data-filter-key="periodFilter"
            v-model="filterDraft.periodFilter"
            type="month"
            value-format="YYYY-MM"
            placeholder="全部月份"
            clearable
          /></template>
<ElTableColumn prop="period" label="工资月份" /><ElTableColumn
            prop="name"
            label="员工"
          /><ElTableColumn prop="grossPay" :filter-scale="100" filter-kind="number" label="应发金额"
            ><template #default="{ row }">¥ {{ money(row.grossPay) }}</template></ElTableColumn
          ><ElTableColumn prop="netPay" :filter-scale="100" filter-kind="number" label="实发金额"
            ><template #default="{ row }"
              ><strong>¥ {{ money(row.netPay) }}</strong></template
            ></ElTableColumn
          ><ElTableColumn prop="paidAt" label="发放日期" /><ElTableColumn label="操作" width="120"
            ><template #default="{ row }"
              ><ElButton :icon="actionIcons.view" link type="primary" @click="showSlip(row)">查看工资条</ElButton></template
            ></ElTableColumn
          ><template #empty><ElEmpty description="暂无符合条件的工资条" :image-size="64" /></template></ListTable>
      </section>
      <section v-if="view === 'legacy'">
        <ElAlert
          title="旧版独立记录仅保留查阅，不作为已审批或已发布的工资条。新工资请通过月度批次办理。"
          type="info"
          :closable="false"
        /><ListTable :data="legacy" border class="mt-4"
          ><ElTableColumn prop="name" label="员工" /><ElTableColumn
            prop="period"
            label="月份" /><ElTableColumn prop="baseSalary" label="基本薪资" /><ElTableColumn
            prop="netPay"
            label="实发金额" /><ElTableColumn prop="status" label="原状态"
        /></ListTable>
      </section>
    </div>
    <template #dialogs>
      <ElDialog :read-only="!!selectedProfile && !selectedProfile.canEdit && !busy"
        v-model="profileOpen"
        :title="selectedProfile ? '薪资档案与调整记录' : '维护员工薪资档案'"
        width="790px"
        top="5vh"
        class="payroll-dialog"

        :show-close="!busy"
        :close-on-press-escape="!busy"
        destroy-on-close
      >
        <ElTabs
          ><ElTabPane label="薪资设置"
            ><ElForm
              label-position="top"
              :disabled="busy || (!!selectedProfile && !selectedProfile.canEdit)"
              ><div class="payroll-grid">
                <ElFormItem label="员工" required
                  ><ElSelect
                    v-model="form.employeeId"
                    filterable
                    placeholder="选择员工档案"
                    :disabled="!!selectedProfile"
                    ><ElOption
                      v-if="
                        selectedProfile &&
                        !employees.some((e) => e.eligible && e.id === selectedProfile?.employeeId)
                      "
                      :value="selectedProfile.employeeId"
                      :label="selectedProfile.name" />
                    <ElOption
                      v-for="e in employees.filter((e) => e.eligible)"
                      :key="e.id"
                      :value="e.id"
                      :label="`${e.name} · ${e.department} · ${e.employeeNo || '无工号'}`" /></ElSelect
                ></ElFormItem>
                <ElFormItem label="生效月份" required
                  ><ElDatePicker
                    v-model="form.effectiveMonth"
                    type="month"
                    value-format="YYYY-MM"
                    :disabled="!!selectedProfile"
                /></ElFormItem>
                <ElFormItem
                  v-for="key in salaryKeys"
                  :key="key"
                  :label="`${salaryLabels[key]}（元/月）`"
                  required
                  ><ElInputNumber
                    v-model="form[key]"
                    :min="0"
                    :max="999999999"
                    :precision="2"
                    controls-position="right"
                /></ElFormItem>
                <ElFormItem class="full" label="建档或调薪原因" required
                  ><ElInput
                    v-model="form.note"
                    maxlength="500"
                    placeholder="例如：转正调薪，自本月起生效"
                /></ElFormItem></div
            ></ElForm>
            <p class="muted">
              绩效奖金 = 绩效基数 × 本月已确认绩效评分 ÷
              100。社保、公积金和个税为核定金额，可在月度核对时调整。
            </p></ElTabPane
          >
          <ElTabPane v-if="selectedProfile" label="调整记录"
            ><ElTable :data="profileVersions" border
              ><ElTableColumn prop="updatedAt" label="版本时间" min-width="150" /><ElTableColumn
                label="基本薪资"
                ><template #default="{ row }">{{ money(row.baseSalary) }}</template></ElTableColumn
              ><ElTableColumn label="绩效基数"
                ><template #default="{ row }">{{
                  money(row.performanceBase)
                }}</template></ElTableColumn
              ><ElTableColumn prop="note" label="原因" min-width="180" /></ElTable
            ><ElTimeline class="payroll-history"
              ><ElTimelineItem
                v-for="(h, i) in selectedProfile.history"
                :key="i"
                :timestamp="date(h.time)"
                >{{ h.actor }} · {{ h.action }}
                <p>{{ h.note }}</p></ElTimelineItem
              ></ElTimeline
            ></ElTabPane
          ></ElTabs
        >
        <template #footer
          ><ElButton :disabled="busy" @click="profileOpen = false">关闭</ElButton
          ><ElButton :icon="actionIcons.save"
            v-if="!selectedProfile || selectedProfile.canEdit"
            type="primary"
            :loading="busy"
            @click="saveProfile"
            >保存薪资档案</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog
        v-model="generateOpen"
        title="生成月度工资批次"
        width="680px"
        top="8vh"
        class="payroll-dialog"
        :close-on-click-modal="false"
        :show-close="!busy"
        :close-on-press-escape="!busy"
      >
        <ElForm label-position="top" :disabled="busy"
          ><ElFormItem label="工资月份" required
            ><ElDatePicker
              v-model="generate.period"
              type="month"
              value-format="YYYY-MM"
              @change="generate.employeeIds = []" /></ElFormItem
          ><ElFormItem label="核算员工" required
            ><ElSelect
              v-model="generate.employeeIds"
              multiple
              filterable
              collapse-tags
              collapse-tags-tooltip
              placeholder="选择已建立薪资档案的员工"
              style="width: 100%"
              ><ElOption
                v-for="e in availableEmployees"
                :key="e.id"
                :value="e.id"
                :disabled="!hasProfile(e.id)"
                :label="`${e.name} · ${e.department}${hasProfile(e.id) ? '' : '（缺少生效薪资档案）'}`" /></ElSelect></ElFormItem
        ></ElForm>
        <div class="payroll-toolbar">
          <ElButton
            size="small"
            :disabled="busy"
            @click="
              generate.employeeIds = availableEmployees
                .filter((e) => hasProfile(e.id))
                .map((e) => e.id)
            "
            >选择全部可核算员工</ElButton
          ><span class="muted">已选 {{ generate.employeeIds.length }} 人</span>
        </div>
        <ElAlert
          title="系统汇总本月考勤、已批准请假与已确认月度绩效。入职折算、异常考勤和其他奖扣项需逐人核对。"
          :closable="false"
          type="info"
        />
        <template #footer
          ><ElButton :disabled="busy" @click="generateOpen = false">取消</ElButton
          ><ElButton :icon="actionIcons.add"
            type="primary"
            :loading="busy"
            :disabled="!generate.employeeIds.length"
            @click="createBatch"
            >生成待核对批次</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog
        v-model="batchOpen"
        :title="batch?.name || '工资批次'"
        width="1180px"
        top="3vh"
        class="payroll-dialog payroll-batch-dialog"
        :close-on-click-modal="false"
        :show-close="!busy"
        :close-on-press-escape="!busy"
      >
        <template v-if="batch">
          <div class="payroll-summary">
            <div>
              <span>批次状态</span><ElTag>{{ labels[batch.status] }}</ElTag>
            </div>
            <div>
              <span>核算人数</span><strong>{{ batch.lines.length }} 人</strong>
            </div>
            <div>
              <span>已核对</span><strong>{{ checkedCount }} / {{ batch.lines.length }}</strong>
            </div>
            <div>
              <span>实发合计</span><strong>¥ {{ money(totalNet) }}</strong>
            </div>
          </div>
          <ElAlert
            v-if="batch.status === 'rejected'"
            :title="`审批驳回：${batch.reviewNote}`"
            type="error"
            :closable="false"
          />
          <ElTabs v-model="batchTab"
            ><ElTabPane label="工资明细" name="lines"
              ><div class="payroll-toolbar">
                <ElButton
                  v-if="workflow.edit"
                  :disabled="busy"
                  @click="
                    confirmAction(
                      'refresh',
                      '重新汇总会重算绩效奖金并清除核对标记，其他调整保留。确认继续？',
                    )
                  "
                  >重新汇总考勤 / 绩效</ElButton
                ><ElButton :icon="actionIcons.download" v-if="workflow.export" @click="exportBatch">导出核对表</ElButton
                ><span class="muted">{{
                  workflow.edit
                    ? '点击核对，查看来源并确认每位员工金额。'
                    : '金额已锁定；实际发放记录可在明细中查看。'
                }}</span>
              </div>
              <ElTable :data="batch.lines" border max-height="330"
                ><ElTableColumn
                  prop="name"
                  label="员工"
                  min-width="130"
                  fixed="left"
                /><ElTableColumn prop="department" :filter-keys="['department','deptId']" :filter-departments="departments" label="部门" width="110" /><ElTableColumn
                  label="应发"
                  width="125"
                  ><template #default="{ row }">{{ money(row.grossPay) }}</template></ElTableColumn
                ><ElTableColumn label="扣减合计" width="125"
                  ><template #default="{ row }">{{
                    money(row.deduction + row.socialInsurance + row.housingFund + row.tax)
                  }}</template></ElTableColumn
                ><ElTableColumn label="实发" width="125"
                  ><template #default="{ row }"
                    ><strong>{{ money(row.netPay) }}</strong></template
                  ></ElTableColumn
                ><ElTableColumn label="核对" width="110"
                  ><template #default="{ row }"
                    ><ElTag :type="row.checked ? 'success' : 'warning'">{{
                      row.checked ? '已核对' : '待核对'
                    }}</ElTag></template
                  ></ElTableColumn
                ><ElTableColumn label="发放结果" width="110"
                  ><template #default="{ row }">{{
                    row.payment?.status === 'success'
                      ? '已成功'
                      : row.payment?.status === 'failed'
                        ? '失败待重试'
                        : '待发放'
                  }}</template></ElTableColumn
                ><ElTableColumn label="操作" width="185" fixed="right"
                  ><template #default="{ row }"
                    ><ElButton link type="primary" :disabled="busy" @click="showLine(row)">{{
                      workflow.edit ? '核对 / 调整' : '明细'
                    }}</ElButton
                    ><ElButton
                      v-if="workflow.pay && row.payment?.status !== 'success'"
                      link
                      type="primary"
                      :disabled="busy"
                      @click="showPayment(row)"
                      >{{ row.payment ? '重新登记' : '登记发放' }}</ElButton
                    ></template
                  ></ElTableColumn
                ></ElTable
              > </ElTabPane
            ><ElTabPane label="操作记录" name="history"
              ><ElTimeline class="payroll-history"
                ><ElTimelineItem v-for="(h, i) in batch.history" :key="i" :timestamp="date(h.time)"
                  >{{ h.actor }} · {{ h.action }}
                  <p>{{ h.note }}</p></ElTimelineItem
                ></ElTimeline
              ></ElTabPane
            ></ElTabs
          >
        </template>
        <template #footer
          ><div v-if="batch" class="payroll-footer">
            <div class="payroll-submit">
              <template v-if="workflow.submit"
                ><ElSelect
                  v-model="reviewerId"
                  placeholder="选择审批人"
                  style="width: 180px"
                  :disabled="busy"
                  ><ElOption
                    v-for="u in batch.reviewers"
                    :key="u.id"
                    :value="u.id"
                    :label="u.name" /></ElSelect
                ><span v-if="!batch.reviewers.length" class="muted"
                  >暂无独立审批人，请在角色权限中授权其他人员。</span
                ></template
              >
            </div>
            <div class="payroll-buttons">
              <ElButton
                v-if="view !== 'approvals' && batch.status === 'submitted'"
                :disabled="busy"
                @click="
                  batchOpen = false;
                  router.push({ path: '/oa/payroll-approvals', query: { batchId: batch.id } });
                "
                >前往工资审批</ElButton
              ><ElButton
                v-if="
                  view !== 'payments' &&
                  ['approved', 'paying', 'paid', 'published'].includes(batch.status)
                "
                :disabled="busy"
                @click="
                  batchOpen = false;
                  router.push({ path: '/oa/payroll-payments', query: { batchId: batch.id } });
                "
                >前往工资发放</ElButton
              >
              <ElButton :disabled="busy" @click="batchOpen = false">关闭</ElButton
              ><ElButton
                v-if="workflow.cancel"
                :disabled="busy"
                @click="withNote('cancel', '作废批次')"
                >作废</ElButton
              ><ElButton
                v-if="workflow.submit"
                type="primary"
                :loading="busy"
                :disabled="!reviewerId || checkedCount !== batch.lines.length"
                @click="batchAction('submit', { reviewerId })"
                >提交审批</ElButton
              ><template v-if="workflow.approve"
                ><ElButton type="danger" :disabled="busy" @click="withNote('reject', '驳回批次')"
                  >驳回</ElButton
                ><ElButton type="primary" :loading="busy" @click="withNote('approve', '审批通过')"
                  >审批通过</ElButton
                ></template
              ><ElButton
                v-if="workflow.publish"
                type="primary"
                :loading="busy"
                @click="
                  confirmAction(
                    'publish',
                    '确认向本批次员工发布个人工资条并发送站内提醒？发布后不可修改。',
                  )
                "
                >发布个人工资条</ElButton
              >
            </div>
          </div></template
        >
      </ElDialog>
      <ElDialog :read-only="!workflow.edit && !busy"
        v-model="lineOpen"
        :title="`${line?.name || ''} · 工资核对`"
        width="850px"
        top="5vh"
        class="payroll-dialog"
        append-to-body

        :show-close="!busy"
        :close-on-press-escape="!busy"
      >
        <template v-if="line && batch"
          ><ElTabs v-model="lineTab"
            ><ElTabPane label="薪资核对" name="amounts"
              ><div class="payroll-summary">
                <div>
                  <span>基本薪资</span><strong>{{ money(line.baseSalary) }}</strong>
                </div>
                <div>
                  <span>固定津贴</span><strong>{{ money(line.allowance) }}</strong>
                </div>
                <div>
                  <span>绩效基数</span><strong>{{ money(line.performanceBase) }}</strong>
                </div>
                <div>
                  <span>核算实发（元）</span><strong>{{ previewNet.toFixed(2) }}</strong>
                </div>
              </div>
              <ElForm label-position="top" :disabled="busy || !workflow.edit"
                ><div class="payroll-grid line-grid">
                  <ElFormItem
                    v-for="key in adjustmentKeys"
                    :key="key"
                    :label="adjustmentLabels[key]"
                    ><ElInputNumber
                      v-model="editLine[key]"
                      :min="key === 'adjustment' ? -999999999 : 0"
                      :max="999999999"
                      :precision="2"
                      controls-position="right" /></ElFormItem
                  ><ElFormItem label="调整 / 扣款说明" class="line-note"
                    ><ElInput
                      v-model="editLine.adjustmentNote"
                      maxlength="500"
                      placeholder="调整金额时必填，注明依据" /></ElFormItem
                  ><ElFormItem label="核对说明" class="line-note" :required="editLine.checked"
                    ><ElInput
                      v-model="editLine.checkNote"
                      maxlength="500"
                      placeholder="记录考勤异常处理、奖金与税费核定依据"
                  /></ElFormItem>
                </div>
                <ElCheckbox v-model="editLine.checked"
                  >已核对来源、调整项和实发金额</ElCheckbox
                ></ElForm
              >
              <p class="muted">
                薪资来源：{{ line.profileMonth }} 生效档案 · 第 {{ line.profileRevision }} 版。应发
                = 基本薪资 + 津贴 + 绩效奖金 + 调整；实发 = 应发 − 扣款 − 社保 − 公积金 − 个税。
              </p> </ElTabPane
            ><ElTabPane label="考勤与绩效来源" name="sources"
              ><div class="payroll-toolbar">
                <span class="muted">汇总时间：{{ date(line.source.capturedAt) }}</span
                ><ElButton link type="primary" @click="goSource('/oa/attendance')"
                  >考勤记录</ElButton
                ><ElButton link type="primary" @click="goSource('/oa/performance')"
                  >绩效考核</ElButton
                >
              </div>
              <ElAlert
                v-for="warning in line.source.warnings"
                :key="warning"
                :title="warning"
                type="warning"
                :closable="false"
                class="mb-2"
              />
              <h3>已确认绩效</h3>
              <ElTable :data="line.source.performance" border
                ><ElTableColumn prop="period" label="月份" /><ElTableColumn
                  prop="score"
                  label="评分" /><ElTableColumn prop="rating" label="等级"
              /></ElTable>
              <h3>考勤记录（{{ line.source.attendance.length }} 条）</h3>
              <ElTable :data="line.source.attendance" border max-height="180"
                ><ElTableColumn prop="date" label="日期" /><ElTableColumn
                  prop="checkIn"
                  label="签到" /><ElTableColumn prop="checkOut" label="签退"
              /></ElTable>
              <h3>已批准请假（{{ line.source.leaves.length }} 条）</h3>
              <ElTable :data="line.source.leaves" border max-height="140"
                ><ElTableColumn label="类型"
                  ><template #default="{ row }">{{
                    leaveLabels[row.type] || row.type
                  }}</template></ElTableColumn
                ><ElTableColumn prop="startAt" label="开始" /><ElTableColumn
                  prop="endAt"
                  label="结束"
              /></ElTable> </ElTabPane
            ><ElTabPane label="实际发放记录" name="payments"
              ><ElEmpty
                v-if="!line.paymentHistory.length"
                description="尚未登记发放结果"
                :image-size="60" />
              <div v-for="(p, i) in line.paymentHistory" :key="i" class="payroll-payment">
                <div class="payroll-toolbar">
                  <ElTag :type="p.status === 'success' ? 'success' : 'danger'">{{
                    p.status === 'success' ? '发放成功' : '发放失败'
                  }}</ElTag><strong>¥ {{ money(p.amount) }}</strong
                  ><span>{{ p.paidAt || '—' }} · {{ p.recordedBy }}</span>
                </div>
                <p>{{ p.note }}</p>
                <p class="muted">
                  凭证编号：{{ p.receiptNo || '—' }} · 登记时间：{{ date(p.recordedAt) }}
                </p>
                <TrainingMaterials
                  :initial="p.materials"
                  :editable="false"
                  :busy="false"
                  compact
                  :download-base="`${api}/batches/${batch.id}/files`"
                /></div></ElTabPane></ElTabs
        ></template>
        <template #footer
          ><ElButton :disabled="busy" @click="lineOpen = false">关闭</ElButton
          ><ElButton :icon="actionIcons.save" v-if="workflow.edit" type="primary" :loading="busy" @click="saveLine"
            >保存核对结果</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog
        v-model="paymentOpen"
        :title="`${line?.name || ''} · 登记实际发放`"
        width="720px"
        top="6vh"
        class="payroll-dialog"
        append-to-body
        destroy-on-close
        :close-on-click-modal="false"
        :show-close="!busy"
        :close-on-press-escape="!busy"
      >
        <ElAlert
          title="请按实际转账或付款结果登记。本操作不会向银行发起付款。"
          type="info"
          :closable="false"
          class="mb-4"
        /><ElForm label-position="top" :disabled="busy"
          ><div class="payroll-grid">
            <ElFormItem label="发放结果" required
              ><ElSelect v-model="payment.status"
                ><ElOption label="发放成功" value="success" /><ElOption
                  label="发放失败"
                  value="failed" /></ElSelect></ElFormItem
            ><ElFormItem label="核准实发金额"
              ><strong>¥ {{ money(line?.netPay || 0) }}</strong></ElFormItem
            ><template v-if="payment.status === 'success'"
              ><ElFormItem label="实际发放金额（元）" required
                ><ElInputNumber
                  v-model="payment.amount"
                  :min="0"
                  :precision="2"
                  controls-position="right" /></ElFormItem
              ><ElFormItem label="实际发放日期" required
                ><ElDatePicker v-model="payment.paidAt" value-format="YYYY-MM-DD" /></ElFormItem
              ><ElFormItem label="银行流水号 / 发放凭证编号" class="full" required
                ><ElInput v-model="payment.receiptNo" maxlength="100" /></ElFormItem></template
            ><ElFormItem
              :label="payment.status === 'failed' ? '失败原因' : '发放说明'"
              class="full"
              required
              ><ElInput v-model="payment.note" maxlength="500"
            /></ElFormItem></div
        ></ElForm>
        <TrainingMaterials
          v-if="paymentOpen"
          :key="fileKey"
          ref="fileEditor"
          :initial="[]"
          :editable="true"
          :busy="busy"
          inline
          title="发放凭证"
          upload-base="/oa/payroll-uploads"
        />
        <template #footer
          ><ElButton :disabled="busy" @click="paymentOpen = false">取消</ElButton
          ><ElButton :icon="actionIcons.save" type="primary" :loading="busy" @click="savePayment"
            >保存发放结果</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog :read-only="true" v-model="slipOpen" title="个人工资条" width="680px" top="8vh" class="payroll-dialog"
        ><template v-if="slip"
          ><div class="payslip-heading">
            <div>
              <h2>{{ slip.period }} 工资条</h2>
              <p>{{ slip.name }} · {{ slip.department }}</p>
            </div>
            <ElTag type="success">已发放</ElTag>
          </div>
          <div class="payslip-net">
            <span>实际发放（元）</span><strong>{{ money(slip.paidAmount) }}</strong>
          </div>
          <div class="payslip-details">
            <div
              v-for="(label, key) in {
                baseSalary: '基本薪资',
                allowance: '固定津贴',
                bonus: '绩效奖金',
                adjustment: '其他调整',
                deduction: '考勤及其他扣款',
                socialInsurance: '个人社保',
                housingFund: '个人公积金',
                tax: '个税',
                grossPay: '应发合计',
                netPay: '实发合计',
              }"
              :key="key"
            >
              <span>{{ label }}</span><strong>{{ money(slip[key]) }}</strong>
            </div>
          </div>
          <p v-if="slip.adjustmentNote" class="muted">调整说明：{{ slip.adjustmentNote }}</p>
          <p class="muted">
            发放日期：{{ slip.paidAt }} · 发布时间：{{ date(slip.publishedAt) }}
          </p></template
        ><template #footer
          ><ElButton @click="slipOpen = false">关闭</ElButton
          ><FilePreviewButton name="工资条.xlsx" @preview="exportSlip(true)" /><ElButton type="primary" @click="exportSlip">下载工资条</ElButton></template
        ></ElDialog
      >
    </template>
  </RbacPage>
</template>
<style scoped>
.payroll-flow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 15px 20px;
  margin-bottom: 12px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  color: var(--el-text-color-regular);
  font-size: 13px;
}
.payroll-flow b {
  color: var(--el-text-color-placeholder);
}
.payroll-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin: 0 0 16px;
}
.muted {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.7;
}
.payroll-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 20px;
}
.payroll-grid.three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.line-grid {
  grid-template-columns: repeat(6, minmax(0, 1fr));
}
.line-grid > * {
  grid-column: span 2;
}
.line-grid > .line-note {
  grid-column: span 3;
}
.full {
  grid-column: 1/-1;
}
.payroll-grid :deep(.el-select),
.payroll-grid :deep(.el-input-number),
.payroll-grid :deep(.el-date-editor) {
  width: 100%;
}
.payroll-grid :deep(.el-form-item) {
  margin-bottom: 16px;
}
.payroll-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 20px;
  padding: 16px 20px;
  background: var(--el-fill-color-light);
  border-radius: 8px;
  margin-bottom: 16px;
}
.payroll-summary > div {
  display: flex;
  flex-direction: column;
  gap: 7px;
  align-items: flex-start;
}
.payroll-summary span {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.payroll-summary strong {
  font-size: 18px;
}
.payroll-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.payroll-submit {
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
  flex: 1;
}
.payroll-buttons {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}
.payroll-history {
  padding: 16px 12px;
}
.payroll-payment {
  padding: 16px;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  margin-bottom: 12px;
}
h3 {
  font-weight: 600;
  margin: 16px 0 8px;
}
.payslip-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.payslip-heading h2 {
  font-size: 22px;
  font-weight: 600;
}
.payslip-heading p {
  margin: 7px 0;
  color: var(--el-text-color-secondary);
}
.payslip-net {
  padding: 20px;
  margin: 18px 0;
  background: var(--el-color-primary-light-9);
  border-radius: 8px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.payslip-net strong {
  font-size: 30px;
  color: var(--el-color-primary);
}
.payslip-details {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 26px;
  margin-bottom: 14px;
}
.payslip-details > div {
  padding: 12px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  display: flex;
  justify-content: space-between;
}
.payslip-details span {
  color: var(--el-text-color-secondary);
}
@media (max-width: 760px) {
  .payroll-flow {
    overflow-x: auto;
    white-space: nowrap;
  }
  .payroll-grid.three {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .payroll-footer,
  .payroll-submit {
    flex-wrap: wrap;
  }
  .payroll-summary {
    gap: 10px;
    padding: 12px;
  }
  .payroll-summary strong {
    font-size: 15px;
  }
}
</style>
<style>
.payroll-dialog.el-dialog {
  display: flex;
  flex-direction: column;
  max-width: calc(100vw - 32px);
  max-height: 90vh;
  padding: 22px;
}
.payroll-dialog .el-dialog__body {
  overflow-y: auto;
  min-height: 0;
  padding-top: 12px;
}
.payroll-dialog .el-dialog__footer {
  padding-top: 16px;
  flex-shrink: 0;
}
.payroll-dialog .el-dialog__header {
  flex-shrink: 0;
  padding-bottom: 8px;
}
.payroll-batch-dialog.el-dialog {
  max-height: 94vh;
}
</style>
