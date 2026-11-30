<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { employeeFieldRequired } from './employee-validation';
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import { createLatestRequest } from '#/components/people-office/latest-request';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { fileBlob } from '#/components/file-preview/open';

import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import EmployeeGradeSelect from './EmployeeGradeSelect.vue';
import type { ColumnSort } from '#/components/dense-table/context';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  ElButton,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElLoading,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPopover,
  ElSelect,
  ElTag,
  ElTooltip,
  ElTreeSelect,
} from 'element-plus';
import type {
  OaAttachment,
  OaAttendanceEmployee,
  OaAttendanceOverview,
  OaContext,
  OaRow,
} from '#/api/oa';
import {
  employeeEducationLabels,
  employeeGenderLabels,
  leaveTypes,
  oaApi,
  oaFieldLabels,
  statusLabels,
} from '#/api/oa';
import EmployeeMaterials from './EmployeeMaterials.vue';
import RbacPage from '../rbac/RbacPage.vue';
import AttendanceCalendar from './AttendanceCalendar.vue';
import {
  buildAttendanceOverview,
  withAttendanceWorkedMs,
} from './attendance-overview';
import { downloadXlsx, type ExcelCellValue } from './xlsx';
const columnFilters = ref<ColumnFilter[]>([]);

const props = defineProps<{
  kind: 'employees' | 'attendance' | 'leaves' | 'approvals';
}>();
const settings = {
  employees: {
    title: '员工档案',
    description: '维护员工任职与联系方式；姓名、部门与关联账号保持一致。',
    type: 'oa_employee',
  },
  attendance: {
    title: '考勤记录',
    description: '按北京时间查看每日打卡情况，默认显示今天，可按员工和日期范围筛选签到记录与工时。',
    type: 'oa_attendance',
  },
  leaves: {
    title: '请假申请',
    description: '提交请假、查看处理结果，待审批的本人申请可以撤回。',
    type: 'oa_leave',
  },
  approvals: {
    title: '审批中心',
    description: '处理授权范围内的请假申请，本人提交的申请由其他审批人处理。',
    type: 'oa_leave',
  },
};
const config = computed(() => settings[props.kind]);
const labels = computed<Record<string, string>>(() => {
  const base = oaFieldLabels[config.value.type]!;
  if (props.kind !== 'attendance') return base;
  const { status = '状态', ...fields } = base;
  return { ...fields, workedMs: '工时', status };
});
const context = ref<OaContext>();
const loading = ref(false),
  saving = ref(false),
  failure = ref('');
const rows = ref<OaRow[]>([]),
  total = ref(0),
  page = ref(1),
  query = ref('');
const status = ref(props.kind === 'approvals' ? 'pending' : '');
const vLoading = ElLoading.directive;
const columns = computed(() =>
  Object.keys(labels.value).filter((key) => key !== 'ownerId'),
);
const listLoading = ref(false);
const rowRequests = createLatestRequest();
const overviewRequests = createLatestRequest();
const refreshRequests = createLatestRequest();
onBeforeUnmount(() => { rowRequests.invalidate(); overviewRequests.invalidate(); refreshRequests.invalidate(); });

const canExport = computed(() =>
  rows.value.some((row) => row._access.canExport),
);
const canApply = computed(
  () =>
    context.value?.create.oa_leave?.allowed &&
    ['leaveType', 'startAt', 'endAt', 'reason'].every((f) =>
      context.value?.create.oa_leave?.writable.includes(f),
    ),
);
const attendanceRange = ref<[string, string] | null>(null);
const attendanceEmployee = ref('');
const attendanceOverview = ref<OaAttendanceOverview>();
const attendanceOverviewLoading = ref(false);
const legacyAttendanceApi = ref(false);
const selectedAttendanceDate = ref('');
const attendanceInitialized = ref(false);
let attendanceActivated = false;
const attendanceEmployeeNames = ref<Record<string, string>>({});
const attendanceExpectedCount = ref(0);
const emptyAttendanceSummary = {
  attendedDays: 0,
  employeeCount: 0,
  recordCount: 0,
  totalWorkedMs: 0,
  openCount: 0,
};
const attendanceSummary = computed(() => {
  if (selectedAttendanceDate.value) {
    const day = attendanceOverview.value?.days.find(
      (item) => item.workDate === selectedAttendanceDate.value,
    );
    if (!day) return emptyAttendanceSummary;
    return {
      attendedDays: 1,
      employeeCount: day.employeeCount,
      recordCount: day.recordCount,
      totalWorkedMs: day.workedMs,
      openCount: day.openCount,
    };
  }
  return attendanceOverview.value?.summary ?? emptyAttendanceSummary;
});
const attendanceEmployeeOptions = computed<OaAttendanceEmployee[]>(() => {
  const options = [...(attendanceOverview.value?.employees || [])];
  if (
    attendanceEmployee.value &&
    !options.some((employee) => employee.ownerId === attendanceEmployee.value)
  ) {
    options.unshift({
      ownerId: attendanceEmployee.value,
      name: attendanceEmployeeNames.value[attendanceEmployee.value] || '当前员工',
      deptId: '',
    });
  }
  return options;
});
const attendanceCalendarMonth = ref('');
const attendanceMonth = computed(
  () =>
    attendanceCalendarMonth.value ||
    attendanceRange.value?.[0]?.slice(0, 7) ||
    '',
);

const statusOptions = computed(() =>
  props.kind === 'employees'
    ? ['active', 'probation', 'left']
    : props.kind === 'attendance'
      ? ['checked_in', 'checked_out']
      : ['pending', 'approved', 'rejected', 'cancelled'],
);
const editorOpen = ref(false),
  employeeId = ref('');
const materialsEditor = ref<InstanceType<typeof EmployeeMaterials>>();
const employeeMaterials = ref<OaAttachment[]>([]);
const attachmentLabels: Record<string, string> = { contract: '合同', idPhoto: '证件照', certificate: '证书资料', other: '其他资料' };
function materialSummary(attachments: OaAttachment[] = []) {
  return [...new Set(attachments.map((item) => attachmentLabels[item.category] || item.category))].join(' · ');
}
function materialSize(size: number) {
  return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.ceil(size / 1024))} KB`;
}
async function downloadEmployeeMaterial(employee: OaRow, attachment: OaAttachment) {
  try {
    const file = await oaApi.attachment(employee.id, attachment.id);
    const blob = new Blob([Uint8Array.from(atob(file.data), (character) => character.charCodeAt(0))], { type: file.mimeType });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = file.name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { /* The request client displays the error. */ }
}
const values = ref<Record<string, string>>({}),
  writable = ref<string[]>([]);
interface DepartmentNode {
  value: string;
  label: string;
  children: DepartmentNode[];
}
const departmentTree = computed(() => {
  const depts = context.value?.depts || [];
  const nodes = new Map<string, DepartmentNode>(
    depts.map((dept) => [dept.id, { value: dept.id, label: dept.name, children: [] }]),
  );
  const roots: DepartmentNode[] = [];
  for (const dept of depts) {
    const node = nodes.get(dept.id)!;
    const ancestors = new Set([dept.id]);
    let parentId = dept.parentId;
    let cyclic = false;
    while (parentId && nodes.has(parentId)) {
      if (ancestors.has(parentId)) { cyclic = true; break; }
      ancestors.add(parentId);
      parentId = depts.find((item) => item.id === parentId)?.parentId || '';
    }
    const parent = cyclic ? undefined : nodes.get(dept.parentId);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
});
const originalPosition = ref({ name: '', deptId: '' });
const employeePositionOptions = computed(() => {
  const deptId = values.value.deptId;
  if (!deptId) return [];
  const deptName = context.value?.depts.find((dept) => dept.id === deptId)?.name;
  const positions = (context.value?.employeePositions || [])
    .filter((position) => position.deptId === deptId || position.deptId === deptName)
    .map((position) => position.name);
  if (originalPosition.value.deptId === deptId && originalPosition.value.name)
    positions.push(originalPosition.value.name);
  return [...new Set(positions)].sort((a, b) => a.localeCompare(b, 'zh-CN'));
});
function changeEmployeeDepartment() {
  if (writable.value.includes('position') && !employeePositionOptions.value.includes(values.value.position || ''))
    values.value.position = '';
}
const employeeFields = [
  'name',
  'deptId',
  'employeeNo',
  'position',
  'gradeId',
  'joinDate',
  'status',
  'phone',
  'email',
  'gender',
  'birthDate',
  'idNumber',
  'education',
  'residence',
  'bankCard',
  'emergencyContact',
  'emergencyContactPhone',
  'notes',
];
const originalEmployee = ref<Record<string, unknown> | null>(null);
const requiredEmployeeField = (field: string) => employeeFieldRequired(field, originalEmployee.value);
const leaveOpen = ref(false);
const editingLeaveId = ref<string | null>(null);
const leave = ref({
  leaveType: 'annual',
  startDate: '',
  startPeriod: 'am',
  endDate: '',
  endPeriod: 'pm',
  reason: '',
});
const reviewOpen = ref(false),
  reviewRow = ref<OaRow>(),
  decision = ref('approved'),
  reviewNote = ref('');

function formatWorkedDuration(ms: number) {
  const minutes = Math.round(Math.max(0, ms) / 60_000);
  if (!minutes) return '0 小时';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
}
function monthRange(month: string): [string, string] {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return [
    `${month}-01`,
    `${month}-${String(lastDay).padStart(2, '0')}`,
  ];
}
function currentMonthRange() {
  const today = context.value?.today;
  if (today) return monthRange(today.slice(0, 7));
  const now = new Date();
  return monthRange(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
  );
}
function employeeOptionLabel(employee: OaAttendanceEmployee) {
  const dept = context.value?.depts.find(
    (item) => item.id === employee.deptId,
  )?.name;
  return dept ? `${employee.name} · ${dept}` : employee.name;
}
function display(row: OaRow, key: string) {
  const value = row[key];
  if (!Object.hasOwn(row, key)) return '无权查看';
  if (key === 'workedMs') {
    if (row.checkIn && !row.checkOut) return '进行中';
    return value === undefined ? '—' : formatWorkedDuration(Number(value));
  }
  if (!value) return '—';
  if (row._access.fields[key] === 'mask') return value;
  if (key === 'deptId')
    return context.value?.depts.find((d) => d.id === value)?.name || value;
  if (key === 'gradeId') return context.value?.employeeGrades.find(g=>g.id===value)?.code || '原关联职级';
  if (key === 'status') return statusLabels[value] || value;
  if (key === 'leaveType') return leaveTypes[value] || value;
  if (key === 'gender') return employeeGenderLabels[value] || value;
  if (key === 'education') return employeeEducationLabels[value] || value;
  if (['checkIn', 'checkOut', 'startAt', 'endAt', 'reviewedAt'].includes(key))
    return new Date(value).toLocaleString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      hour12: false,
    });
  return value;
}

function excelCellValue(row: OaRow, key: string): ExcelCellValue {
  if (!Object.hasOwn(row, key)) return null;
  const value = row[key];
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  if (key === 'workedMs') return display(row, key);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return display(row, key);
}

function attendanceListParams() {
  const params: Record<string, unknown> = {
    q: query.value,
    ...(props.kind === 'leaves' ? { deptId: department.value, includeChildren: includeChildren.value } : {}),
    size: listPageSize.value, page: page.value,
    status: status.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
  };
  if (props.kind === 'attendance') {
    if (selectedAttendanceDate.value) {
      params.startDate = selectedAttendanceDate.value;
      params.endDate = selectedAttendanceDate.value;
    } else if (attendanceRange.value) {
      params.startDate = attendanceRange.value[0];
      params.endDate = attendanceRange.value[1];
    }
    if (attendanceEmployee.value) params.ownerId = attendanceEmployee.value;
  }
  return params;
}
function isNotFoundError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    (error as { response?: { status?: number } }).response?.status === 404
  );
}
async function listAllOaRows(
  table: 'attendance' | 'employees' | 'leaves' | 'approvals',
  params: Record<string, unknown>,
) {
  const items: OaRow[] = [];
  const seen = new Set<string>();
  let pageNumber = 1;
  let total = 0;
  do {
    const result = await oaApi.list(table, {
      ...params,
      page: pageNumber,
    });
    total = result.total;
    let added = 0;
    for (const item of result.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
      added += 1;
    }
    if (added === 0) break;
    pageNumber += 1;
  } while (items.length < total && pageNumber <= 100);
  return items;
}
async function listAllAttendanceRows(params: Record<string, unknown>) {
  return listAllOaRows('attendance', params);
}
async function loadRows() {
  const isCurrent = rowRequests.begin();
  const requestParams = attendanceListParams();
  const requestedSize = listPageSize.value;
  const requestedPage = page.value;
  listLoading.value = true;
  failure.value = '';
  try {
    if (
      props.kind === 'attendance' &&
      legacyAttendanceApi.value
    ) {
      const params = { ...requestParams };
      const startDate = (params.startDate as string) || '';
      const endDate = (params.endDate as string) || '';
      const ownerId = String(params.ownerId || '');
      delete params.page;
      delete params.ownerId;
      delete params.startDate;
      delete params.endDate;
      const allRows = await listAllAttendanceRows(params);
      if (!isCurrent()) return;
      const filtered = allRows.filter(
        (row) =>
          (!ownerId || row.ownerId === ownerId) &&
          (!startDate ||
            (typeof row.workDate === 'string' &&
              row.workDate >= startDate &&
              row.workDate <= endDate)),
      );
      const start = (requestedPage - 1) * requestedSize;
      rows.value = filtered
        .slice(start, start + requestedSize)
        .map((row) => withAttendanceWorkedMs(row));
      total.value = filtered.length;
      return;
    }
    const result = await oaApi.list(props.kind, requestParams);
    if (!isCurrent()) return;
    rows.value =
      props.kind === 'attendance'
        ? result.items.map((row) => withAttendanceWorkedMs(row))
        : result.items;
    total.value = result.total;
  } catch {
    if (!isCurrent()) return;
    rows.value = [];
    total.value = 0;
    failure.value = '加载失败，请刷新重试。';
  } finally {
    if (isCurrent()) listLoading.value = false;
  }
}
async function loadExpectedAttendanceCount() {
  if (props.kind !== 'attendance') return;
  try {
    const employees = await listAllOaRows('employees', {});
    attendanceExpectedCount.value = employees.filter(
      (row) => typeof row.status === 'string' && row.status !== 'left',
    ).length;
  } catch {
    attendanceExpectedCount.value = 0;
  }
}
async function loadAttendanceOverview() {
  if (props.kind !== 'attendance' || !attendanceRange.value) return;
  const isCurrent = overviewRequests.begin();
  attendanceOverviewLoading.value = true;
  const startDate = attendanceRange.value[0];
  const endDate = attendanceRange.value[1];
  const ownerId = attendanceEmployee.value;
  const applyOverview = (overview: OaAttendanceOverview) => {
    if (!isCurrent()) return;
    attendanceOverview.value = overview;
    for (const employee of overview.employees)
      attendanceEmployeeNames.value[employee.ownerId] = employee.name;
  };
  const loadOverviewFromRows = async () => {
    const allRows = await listAllAttendanceRows({ startDate, endDate });
    const rangedRows = allRows.filter(
      (row) =>
        typeof row.workDate === 'string' &&
        row.workDate >= startDate &&
        row.workDate <= endDate,
    );
    applyOverview(
      buildAttendanceOverview(rangedRows, startDate, endDate, ownerId),
    );
  };
  try {
    if (legacyAttendanceApi.value) {
      await loadOverviewFromRows();
      return;
    }
    const overview = await oaApi.attendanceOverview({
      startDate,
      endDate,
      ...(ownerId ? { ownerId } : {}),
    });
    if (!isCurrent()) return;
    legacyAttendanceApi.value = false;
    applyOverview(overview);
  } catch (error) {
    if (!isCurrent()) return;
    if (!isNotFoundError(error)) {
      attendanceOverview.value = undefined;
      return;
    }
    legacyAttendanceApi.value = true;
    try {
      await loadOverviewFromRows();
    } catch {
      if (isCurrent()) attendanceOverview.value = undefined;
    }
  } finally {
    if (isCurrent()) attendanceOverviewLoading.value = false;
  }
}
async function refresh(resetToToday = false) {
  const isCurrent = refreshRequests.begin();
  rowRequests.invalidate();
  overviewRequests.invalidate();
  listLoading.value = false;
  attendanceOverviewLoading.value = false;
  loading.value = true;
  failure.value = '';
  try {
    const nextContext = await oaApi.context();
    if (!isCurrent()) return;
    context.value = nextContext;
    if (props.kind === 'attendance') {
      if (!attendanceRange.value) attendanceRange.value = currentMonthRange();
      if (resetToToday || !attendanceInitialized.value) {
        attendanceInitialized.value = true;
        const today = context.value?.today || '';
        if (today) {
          selectedAttendanceDate.value = today;
          attendanceRange.value = currentMonthRange();
          attendanceCalendarMonth.value = today.slice(0, 7);
        }
      }
      const [startMonth, endMonth] = [
        attendanceRange.value[0].slice(0, 7),
        attendanceRange.value[1].slice(0, 7),
      ];
      if (
        !attendanceCalendarMonth.value ||
        attendanceCalendarMonth.value < startMonth ||
        attendanceCalendarMonth.value > endMonth
      )
        attendanceCalendarMonth.value = startMonth;
      const wasLegacy = legacyAttendanceApi.value;
      await Promise.all([
        loadRows(),
        loadAttendanceOverview(),
        loadExpectedAttendanceCount(),
      ]);
      if (isCurrent() && !wasLegacy && legacyAttendanceApi.value) await loadRows();
    } else {
      await loadRows();
    }
  } catch {
    if (!isCurrent()) return;
    rows.value = [];
    total.value = 0;
    failure.value = '加载失败，请刷新重试。';
  } finally {
    if (isCurrent()) loading.value = false;
  }
}
function search() {
  page.value = 1;
  void refresh();
}
function resetAttendanceFilters() {
  attendanceEmployee.value = '';
  attendanceRange.value = currentMonthRange();
  attendanceCalendarMonth.value = attendanceRange.value[0].slice(0, 7);
  selectedAttendanceDate.value = context.value?.today || '';
  query.value = '';
  status.value = '';
  page.value = 1;
  void refresh();
}
function changeAttendanceMonth(month: string) {
  const range = attendanceRange.value;
  if (range) {
    const startMonth = range[0].slice(0, 7);
    const endMonth = range[1].slice(0, 7);
    if (month >= startMonth && month <= endMonth) {
      attendanceCalendarMonth.value = month;
      if (selectedAttendanceDate.value) {
        selectedAttendanceDate.value = '';
        page.value = 1;
        void loadRows();
      }
      return;
    }
  }
  attendanceRange.value = monthRange(month);
  attendanceCalendarMonth.value = month;
  selectedAttendanceDate.value = '';
  page.value = 1;
  void refresh();
}
function toggleAttendanceDate(workDate: string) {
  selectedAttendanceDate.value =
    selectedAttendanceDate.value === workDate ? '' : workDate;
  page.value = 1;
  void loadRows();
}
function clearAttendanceDate() {
  selectedAttendanceDate.value = '';
  page.value = 1;
  void loadRows();
}


async function mutate(operation: () => Promise<unknown>, success: string) {
  saving.value = true;
  try {
    await operation();
    ElMessage.success(success);
    await refresh();
    return true;
  } catch {
    return false;
  } finally {
    saving.value = false;
  }
}
function handleClockChange() {
  void refresh();
}
async function editEmployee(row?: OaRow) {
  if (!row) {
    try {
      context.value = await oaApi.context();
    } catch {
      return;
    }
  }
  employeeId.value = row?.id || '';
  originalEmployee.value = row ? { ...row } : null;
  employeeMaterials.value = [...(row?._attachments || [])];
  originalPosition.value = { name: row?.position || '', deptId: row?.deptId || '' };
  writable.value =
    row?._access.writable || context.value?.create.oa_employee?.writable || [];
  values.value = Object.fromEntries(
    employeeFields.map((f) => [f, row?.[f] ?? (f === 'status' ? 'active' : '')]),
  );
  if (!row) values.value.employeeNo = context.value?.nextEmployeeNo || '';
  editorOpen.value = true;
}
async function saveEmployee() {
  const missingRequired = writable.value.filter(
    (f) =>
      requiredEmployeeField(f) && !String(values.value[f] ?? '').trim(),
  );
  if (missingRequired.length) {
    ElMessage.warning(
      `请填写：${missingRequired.map((f) => labels.value[f]).join('、')}`,
    );
    return;
  }
  const payload = Object.fromEntries(
    writable.value.map((f) => [f, values.value[f] ?? '']),
  );
  if (
    await mutate(
      async () => {
        let attachments: Awaited<ReturnType<NonNullable<typeof materialsEditor.value>['payload']>> | undefined;
        try {
          attachments = await materialsEditor.value?.payload();
        } catch (error) {
          ElMessage.warning(error instanceof Error ? error.message : '资料读取失败，请重新选择');
          throw error;
        }
        const result = await oaApi.employee(employeeId.value, { ...payload, ...(attachments?.length ? { attachments } : {}) });
        if (result.username) {
          editorOpen.value = false;
          await ElMessageBox.alert(
            `登录账号：${result.username}\n初始密码：${result.initialPassword}\n请通知员工首次登录后修改密码。`,
            '员工账号已创建',
            { confirmButtonText: '我已记录', closeOnClickModal: false, closeOnPressEscape: false, showClose: false },
          );
        }
      },
      '员工档案已保存',
    )
  )
    editorOpen.value = false;
}
function applyLeave() {
  editingLeaveId.value = null;
  leave.value = {
    leaveType: 'annual',
    startDate: '',
    startPeriod: 'am',
    endDate: '',
    endPeriod: 'pm',
    reason: '',
  };
  leaveOpen.value = true;
}
function leaveDateFromTimestamp(value: string) {
  return new Date(value).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Shanghai',
  });
}
function leaveHourFromTimestamp(value: string) {
  return Number(
    new Date(value).toLocaleString('en-GB', {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      hour12: false,
    }),
  );
}
function editLeave(row: OaRow) {
  editingLeaveId.value = row.id;
  leave.value = {
    leaveType: row.leaveType || 'annual',
    startDate: leaveDateFromTimestamp(row.startAt),
    startPeriod: leaveHourFromTimestamp(row.startAt) < 12 ? 'am' : 'pm',
    endDate: leaveDateFromTimestamp(row.endAt),
    endPeriod: leaveHourFromTimestamp(row.endAt) >= 15 ? 'pm' : 'am',
    reason: row.reason || '',
  };
  leaveOpen.value = true;
}
function leaveTimestamp(date: string, time: string) {
  return new Date(`${date}T${time}`).toISOString();
}
function leavePeriodTime(period: string, isEnd: boolean) {
  if (period === 'am') return isEnd ? '13:00' : '09:00';
  return isEnd ? '18:00' : '13:00';
}
const leaveDurationDays = computed(() => {
  const start = leave.value.startDate;
  const end = leave.value.endDate;
  if (!start || !end) return null;
  const startDay = new Date(`${start}T00:00:00`).getTime();
  const endDay = new Date(`${end}T00:00:00`).getTime();
  if (endDay < startDay) return null;
  const dayDiff = Math.round((endDay - startDay) / 86400000);
  const startSlot = leave.value.startPeriod === 'am' ? 0 : 1;
  const endSlot = leave.value.endPeriod === 'am' ? 0 : 1;
  const slots = dayDiff * 2 + (endSlot - startSlot) + 1;
  return slots > 0 ? slots / 2 : null;
});
const leaveDurationText = computed(() => {
  const days = leaveDurationDays.value;
  return days === null ? '' : String(days);
});
function leaveDateOnly(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(date.getDate()).padStart(2, "0")}`;
}
function leaveStartDisabledDate(date: Date) {
  return !!leave.value.endDate && leaveDateOnly(date) > leave.value.endDate;
}
function leaveEndDisabledDate(date: Date) {
  return !!leave.value.startDate && leaveDateOnly(date) < leave.value.startDate;
}
watch(
  () => leave.value.startDate,
  (date) => {
    if (date && !leave.value.endDate) leave.value.endDate = date;
  },
);
const leaveDurationDetailOpen = ref(false);
const leaveWorkSchedule = [
  { name: '夏令时', am: '09:00–13:00', pm: '13:00–18:00' },
  { name: '冬令时', am: '08:30–12:30', pm: '12:30–17:30' },
];
function showDurationDetail() {
  leaveDurationDetailOpen.value = true;
}
async function submitLeave() {
  if (
    !leave.value.startDate ||
    !leave.value.endDate ||
    !leave.value.reason.trim()
  ) {
    ElMessage.warning('请完整填写请假日期、时间和事由');
    return;
  }
  const days = leaveDurationDays.value;
  if (days === null || days <= 0) {
    ElMessage.warning('结束时间必须晚于开始时间');
    return;
  }
  const startAt = leaveTimestamp(
    leave.value.startDate,
    leavePeriodTime(leave.value.startPeriod, false),
  );
  const endAt = leaveTimestamp(
    leave.value.endDate,
    leavePeriodTime(leave.value.endPeriod, true),
  );
  const payload = {
    leaveType: leave.value.leaveType,
    startAt,
    endAt,
    reason: leave.value.reason,
  };
  const success = editingLeaveId.value
    ? await mutate(
        () => oaApi.updateLeave(editingLeaveId.value!, payload),
        '请假申请已修改',
      )
    : await mutate(() => oaApi.leave(payload), '请假申请已提交');
  if (success) {
    leaveOpen.value = false;
    editingLeaveId.value = null;
  }
}
async function cancel(row: OaRow) {
  try {
    await ElMessageBox.confirm('确认撤回这条请假申请？', '撤回申请', {
      confirmButtonText: '撤回',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }
  await mutate(() => oaApi.cancel(row.id), '申请已撤回');
}
function openReview(row: OaRow) {
  reviewRow.value = row;
  decision.value = 'approved';
  reviewNote.value = '';
  reviewOpen.value = true;
}
async function submitReview() {
  if (!reviewRow.value) return;
  if (decision.value === 'rejected' && !reviewNote.value.trim()) {
    ElMessage.warning('驳回时请填写审批意见');
    return;
  }
  if (
    await mutate(
      () => oaApi.review(reviewRow.value!.id, decision.value, reviewNote.value),
      '审批结果已保存',
    )
  )
    reviewOpen.value = false;
}
async function exportRows() {
  try {
    const params = attendanceListParams();
    delete params.page;
    let data: OaRow[] = await oaApi.export(props.kind, params);
    if (props.kind === 'attendance')
      data = data.map((row) => withAttendanceWorkedMs(row));
    const exportedColumns = Object.keys(labels.value).filter(
      (key) =>
        key !== 'ownerId' && data.some((row) => Object.hasOwn(row, key)),
    );
    const headers = exportedColumns.map((key) => labels.value[key] || key);
    const excelRows = data.map((row) =>
      exportedColumns.map((key) => excelCellValue(row, key)),
    );
    downloadXlsx(config.value.title, config.value.title, headers, excelRows);
    ElMessage.success(`已导出 ${data.length} 条授权数据`);
  } catch {
    /* request client displays the error */
  }
}
onMounted(() => {
  refresh();
  if (props.kind === 'attendance')
    window.addEventListener('oa:clock', handleClockChange);
});
onActivated(() => {
  if (props.kind !== 'attendance') return;
  if (!attendanceActivated) {
    attendanceActivated = true;
    return;
  }
  page.value = 1;
  void refresh(true);
});
onBeforeUnmount(() => {
  window.removeEventListener('oa:clock', handleClockChange);
});

const columnSort = ref('');
function onColumnSort(sort: ColumnSort | null) { columnSort.value = sort ? JSON.stringify(sort) : ''; page.value = 1; void loadRows(); }
const listPageSize = useListPageSize();
const { department, departments: departmentOptions, includeChildren } = useDepartmentFilter(computed(() => context.value?.depts ?? []));
const { draft: filterDraft, apply: commitFilterDraft, reset: resetFilterDraft } = useFilterDraft({ attendanceEmployee, attendanceRange, query, status, department, includeChildren });
function applyFilterDraft() {
  const rangeChanged = JSON.stringify(attendanceRange.value) !== JSON.stringify(filterDraft.attendanceRange);
  commitFilterDraft();
  if (props.kind === 'attendance' && rangeChanged) {
    selectedAttendanceDate.value = '';
    attendanceCalendarMonth.value = attendanceRange.value?.[0].slice(0, 7) || '';
  }
}
</script>

<template>
  <RbacPage
    :class="{ 'attendance-page': kind === 'attendance' }"
    :title="config.title"
    :description="config.description"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template v-if="kind === 'attendance'" #actions-prefix>
      <span class="muted attendance-time">北京时间 · {{ context?.today }}</span>
    </template>
    <template #actions>
      <ElButton :icon="actionIcons.download" v-if="canExport" @click="exportRows">导出数据</ElButton>
      <ElButton :icon="actionIcons.add"
        v-if="kind === 'employees' && context?.create.oa_employee?.allowed"
        type="primary"
        @click="editEmployee()"
        >新增员工档案</ElButton
      >
      <ElButton
        v-if="kind === 'leaves' && canApply"
        type="primary"
        @click="applyLeave"
        >申请请假</ElButton
      >
    </template>
    <section v-if="kind === 'attendance'" class="attendance-overview">

    </section>
    <div
      class="attendance-content"
      :class="{ 'is-split': kind === 'attendance' }"
    >
      <aside v-if="kind === 'attendance'" class="attendance-calendar-panel">
        <AttendanceCalendar
          :month="attendanceMonth"
          :days="attendanceOverview?.days || []"
          :today="context?.today || ''"
          :selected-date="selectedAttendanceDate"
          :range-start="attendanceRange?.[0] || ''"
          :range-end="attendanceRange?.[1] || ''"
          :has-employee="!!attendanceEmployee"
          :expected-count="attendanceExpectedCount"
          :loading="attendanceOverviewLoading"
          @select="toggleAttendanceDate"
          @update:month="changeAttendanceMonth"
        />
      </aside>
      <div class="attendance-list-panel">
        <div v-if="kind === 'attendance'" class="attendance-summary" role="group" aria-label="考勤范围与统计">
          <span class="attendance-summary-date" title="当前考勤日期范围">{{ selectedAttendanceDate || attendanceRange?.join(' ～ ') || '全部日期' }}</span>
          <div class="attendance-stat">
            <span>出勤天数</span>
            <strong>{{ attendanceSummary.attendedDays }} 天</strong>
          </div>
          <div class="attendance-stat">
            <span>总工时</span>
            <strong>{{ formatWorkedDuration(attendanceSummary.totalWorkedMs) }}</strong>
          </div>
          <div class="attendance-stat">
            <span>{{ attendanceEmployee ? '打卡次数' : '涉及员工' }}</span>
            <strong>{{
              attendanceEmployee
                ? `${attendanceSummary.recordCount} 次`
                : `${attendanceSummary.employeeCount} 人`
            }}</strong>
          </div>
          <div class="attendance-stat">
            <span>未签退</span>
            <strong :class="{ warning: attendanceSummary.openCount }">
              {{ attendanceSummary.openCount }} 条
            </strong>
          </div>
          <ElButton v-if="selectedAttendanceDate" class="attendance-summary-reset" link type="primary" @click="clearAttendanceDate"
            >查看整个时间段</ElButton
          >
        </div>

    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" v-model:page="page" v-model:page-size="listPageSize" :remote-total="total" @page-change="loadRows" @size-change="loadRows" table-key="OaList-1" remote-sort @column-sort="onColumnSort"
      :data="rows"
      v-loading="loading || listLoading"
      border
      row-key="id"
      size="small"
      stripe
     @filters-apply="applyFilterDraft(); search()" @filters-reset="kind === 'attendance' ? resetAttendanceFilters() : (query = '', status = '', department = '', includeChildren = true, search()); resetFilterDraft()">
<template #filter-prefix><template v-if="kind === 'attendance'"><ElSelect data-filter-key="ownerId"
          v-model="filterDraft.attendanceEmployee"
          placeholder="全部员工"
          clearable
          filterable
          style="width: 180px"

        >
          <ElOption label="全部员工" value="" />
          <ElOption
            v-for="employee in attendanceEmployeeOptions"
            :key="employee.ownerId"
            :label="employeeOptionLabel(employee)"
            :value="employee.ownerId"
          />
        </ElSelect>
<ElDatePicker data-filter-key="date"
          v-model="filterDraft.attendanceRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          :clearable="false"
          unlink-panels
          style="width: 260px"

        />
<ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
          v-model="filterDraft.query"
          placeholder="搜索姓名、工号或关键词"
          clearable
          style="width: 200px"
          @keyup.enter="applyFilterDraft(); search()"

        />
<ElSelect data-filter-key="status"
          v-model="filterDraft.status"
          placeholder="全部状态"
          clearable
          style="width: 140px"

          ><ElOption
            v-for="key in statusOptions"
            :key="key"
            :label="statusLabels[key]"
            :value="key"
        /></ElSelect></template>
<template v-if="kind !== 'attendance'"><DepartmentFilter data-filter-key="deptId" v-if="kind === 'leaves'" v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren" :departments="departmentOptions"  />
<ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
              v-model="filterDraft.query"
              placeholder="搜索姓名、工号或关键词"
              clearable
              style="width: 250px"
              @keyup.enter="applyFilterDraft(); search()"

            />
<ElSelect data-filter-key="status"
              v-model="filterDraft.status"
              placeholder="全部状态"
              clearable
              style="width: 150px"

              ><ElOption
                v-for="key in statusOptions"
                :key="key"
                :label="statusLabels[key]"
                :value="key"
            /></ElSelect></template></template>

      <ElTableColumn
        v-for="key in columns"
        :key="key"
        :prop="key" :filter-departments="key === 'deptId' ? context?.depts || [] : undefined" :filter-kind="['position','gradeId'].includes(key) ? 'select' : undefined" :filter-options="key === 'position' ? [...new Set((context?.employeePositions || []).map(p => p.name))] : key === 'gradeId' ? (context?.employeeGrades || []).map(g => ({value:g.id,label:g.code + ' · ' + g.name + ' · ' + g.department})) : undefined" :filter-scale="key === 'workedMs' ? 3600000 : 1" :sort-labels="key === 'status' ? statusLabels : key === 'leaveType' ? leaveTypes : key === 'gender' ? employeeGenderLabels : key === 'education' ? employeeEducationLabels : key === 'deptId' ? Object.fromEntries((context?.depts || []).map(d => [d.id,d.name])) : undefined"
        :label="labels[key]"
        sortable="custom"
        :min-width="
          ['startAt', 'endAt', 'checkIn', 'checkOut', 'reviewedAt'].includes(
            key,
          )
            ? 185
            : 145
        "
        show-overflow-tooltip
      >
        <template #default="{ row }"
          ><ElTag
            v-if="key === 'status' && row._access.fields.status === 'full'"
            size="small"
            :type="
              ['approved', 'active', 'checked_out'].includes(row.status)
                ? 'success'
                : ['rejected', 'left'].includes(row.status)
                  ? 'danger'
                  : 'info'
            "
            >{{ display(row as OaRow, key) }}</ElTag
          ><span v-else>{{ display(row as OaRow, key) }}</span></template
        >
      </ElTableColumn>
      <ElTableColumn :sort-keys="['_attachments', 'name']" :filter-keys="['attachmentNames']"
        v-if="kind === 'employees'"
        label="入职资料"
        width="260"
      >
        <template #default="{ row }">
          <ElPopover
            v-if="row._attachments?.length"
            trigger="click"
            placement="bottom-end"
            :width="380"
            :popper-style="{ maxWidth: 'calc(100vw - 32px)' }"
          >
            <template #reference>
              <div class="employee-material-summary">
                <ElButton link type="primary" class="employee-material-count" :aria-label="`查看${row.name || '员工'}的 ${row._attachments.length} 份入职资料`">
                  {{ row._attachments.length }} 份资料
                </ElButton>
                <span class="employee-material-categories" :title="materialSummary(row._attachments)">{{ materialSummary(row._attachments) }}</span>
              </div>
            </template>
            <div class="employee-material-heading">
              <strong>入职资料</strong>
              <span>{{ row._attachments.length }} 个文件</span>
            </div>
            <div class="employee-material-list">
              <div v-for="attachment in row._attachments" :key="attachment.id" class="employee-material-file">
                <span class="employee-material-format">{{ attachment.mimeType === 'application/pdf' ? 'PDF' : 'IMG' }}</span>
                <div class="employee-material-info">
                  <ElTooltip :content="attachment.name" placement="top" :show-after="300">
                    <div class="employee-material-name" tabindex="0">{{ attachment.name }}</div>
                  </ElTooltip>
                  <div class="employee-material-meta">{{ attachmentLabels[attachment.category] || attachment.category }} · {{ materialSize(attachment.size) }}</div>
                </div>
                <FilePreviewButton :name="attachment.name" :load="async () => fileBlob(await oaApi.attachment(row.id, attachment.id))" /><ElButton link type="primary" size="small" :aria-label="`下载 ${attachment.name}`" @click="downloadEmployeeMaterial(row as OaRow, attachment)">下载</ElButton>
              </div>
            </div>
          </ElPopover>
          <span v-else class="employee-material-empty">暂无资料</span>
        </template>
      </ElTableColumn>
      <ElTableColumn
        v-if="kind !== 'attendance'"
        label="操作"
        fixed="right"
        width="140"
        ><template #default="{ row }">
          <ElButton :icon="actionIcons.edit"
            v-if="kind === 'employees' && row._access.writable.length"
            link
            type="primary"
            @click="editEmployee(row as OaRow)"
            >编辑</ElButton
          >
          <ElButton
            v-if="kind === 'approvals' && row._access.canApprove"
            link
            type="primary"
            @click="openReview(row as OaRow)"
            >审批</ElButton
          >
          <ElButton
            v-if="kind === 'leaves' && row._access.canEdit"
            link
            type="primary"
            :disabled="saving"
            @click="editLeave(row as OaRow)"
            >修改</ElButton
          >
          <ElButton
            v-if="kind === 'leaves' && row._access.canCancel"
            link
            type="warning"
            :disabled="saving"
            @click="cancel(row as OaRow)"
            >撤回</ElButton
          >
        </template></ElTableColumn
      >
      <template #empty
        ><ElEmpty
          :description="
            kind === 'approvals' ? '暂无需要你处理的申请' : '当前范围内暂无记录'
          "
      /></template>
    </ListTable>
      </div>
    </div>
    <template #dialogs>
      <ElDialog
        v-model="editorOpen"
        :title="employeeId ? '编辑员工档案' : '新增员工档案'"
        width="min(760px, 94vw)"
        top="5vh"
        class="employee-editor-dialog" :show-close="!saving" :close-on-press-escape="!saving"
      >
        <ElForm class="employee-editor-form" label-position="top">
          <ElFormItem
            v-for="key in employeeFields"
            :key="key"
            :label="labels[key]"
            :required="writable.includes(key) && requiredEmployeeField(key)"
            :class="{ 'is-wide': key === 'notes' }"
          >
            <ElTreeSelect
              v-if="key === 'deptId'"
              v-model="values[key]"
              :data="departmentTree"
              node-key="value"
              :props="{ label: 'label', children: 'children' }"
              :indent="24"
              :expand-on-click-node="true"
              :disabled="!writable.includes(key)"
              filterable
              check-strictly
              default-expand-all
              :render-after-expand="false"
              placeholder="请从部门树中选择"
              @change="changeEmployeeDepartment"
            />
            <ElSelect
              v-else-if="key === 'position'"
              v-model="values[key]"
              :disabled="!writable.includes(key) || !values.deptId"
              filterable
              clearable
              :placeholder="values.deptId ? '请选择岗位' : '请先选择部门'"
              no-data-text="该部门暂无岗位，请先在岗位职级中维护"
            >
              <ElOption v-for="position in employeePositionOptions" :key="position" :label="position" :value="position" />
            </ElSelect>
            <EmployeeGradeSelect v-else-if="key==='gradeId'" v-model="values.gradeId" :grades="context?.employeeGrades||[]" :dept-id="values.deptId" :position="values.position" :join-date="values.joinDate" :disabled="!writable.includes('gradeId')" :can-preview="!!context?.create.oa_payroll?.allowed" />
            <ElSelect
              v-else-if="key === 'status'"
              v-model="values[key]"
              :disabled="!writable.includes(key)"
              ><ElOption
                v-for="s in ['active', 'probation', 'left']"
                :key="s"
                :label="statusLabels[s]"
                :value="s"
            /></ElSelect>
            <ElDatePicker
              v-else-if="key === 'joinDate' || key === 'birthDate'"
              v-model="values[key]"
              type="date"
              value-format="YYYY-MM-DD"
              :disabled="!writable.includes(key)"
            />
            <ElSelect
              v-else-if="key === 'gender'"
              v-model="values[key]"
              :disabled="!writable.includes(key)"
              clearable
            >
              <ElOption
                v-for="(label, value) in employeeGenderLabels"
                :key="value"
                :label="label"
                :value="value"
              />
            </ElSelect>
            <ElSelect
              v-else-if="key === 'education'"
              v-model="values[key]"
              :disabled="!writable.includes(key)"
              clearable
            >
              <ElOption
                v-for="(label, value) in employeeEducationLabels"
                :key="value"
                :label="label"
                :value="value"
              />
            </ElSelect>
            <ElInput
              v-else
              v-model="values[key]"
              :type="key === 'notes' ? 'textarea' : 'text'"
              :disabled="!writable.includes(key)"
              :autosize="key === 'notes' ? { minRows: 3, maxRows: 4 } : undefined"
              :maxlength="key === 'notes' ? 2000 : 200"
            />
          </ElFormItem>
          <ElFormItem label="入职资料（合同、证件照等）" class="is-wide">
            <EmployeeMaterials ref="materialsEditor" :initial="employeeMaterials" :today="context?.today" :contract-types="context?.dictionaries?.contract_type" :disabled="saving" />
          </ElFormItem>
        </ElForm>
        <template #footer
          ><ElButton @click="editorOpen = false">取消</ElButton
          ><ElButton :icon="actionIcons.save" type="primary" :loading="saving" @click="saveEmployee"
            >保存</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog v-model="leaveOpen" :title="editingLeaveId ? '修改请假' : '申请请假'" width="min(640px, 95vw)">
        <ElForm label-position="top">
          <ElFormItem label="请假类型" required>
            <ElSelect v-model="leave.leaveType">
              <ElOption
                v-for="(label, key) in leaveTypes"
                :key="key"
                :label="label"
                :value="key"
              />
            </ElSelect>
          </ElFormItem>
          <ElFormItem label="开始时间" required>
            <div class="leave-datetime-fields">
              <ElDatePicker
                v-model="leave.startDate"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY/MM/DD"
                placeholder="请选择日期"
                :disabled-date="leaveStartDisabledDate"
              />
              <ElSelect v-model="leave.startPeriod">
                <ElOption label="上午" value="am" />
                <ElOption label="下午" value="pm" />
              </ElSelect>
            </div>
          </ElFormItem>
          <ElFormItem label="结束时间" required>
            <div class="leave-datetime-fields">
              <ElDatePicker
                v-model="leave.endDate"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY/MM/DD"
                placeholder="请选择日期"
                :disabled-date="leaveEndDisabledDate"
              />
              <ElSelect v-model="leave.endPeriod">
                <ElOption label="上午" value="am" />
                <ElOption label="下午" value="pm" />
              </ElSelect>
            </div>
          </ElFormItem>
          <ElFormItem label="请假时长" required>
            <div class="leave-duration-field">
              <ElInput :model-value="leaveDurationText" readonly>
                <template #suffix>天</template>
              </ElInput>
              <div class="leave-duration-meta">
                当前请假时长为自动计算，
                <ElButton link type="primary" @click="showDurationDetail"
                  >查看时长明细</ElButton
                >
              </div>
            </div>
          </ElFormItem>
          <ElFormItem label="请假事由" required>
            <ElInput
              v-model="leave.reason"
              type="textarea"
              :rows="3"
              maxlength="2000"
              show-word-limit
              placeholder="请输入请假事由"
            />
          </ElFormItem>
        </ElForm>
        <template #footer
          ><ElButton @click="leaveOpen = false">取消</ElButton
          ><ElButton type="primary" :loading="saving" @click="submitLeave"
            >提交申请</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog :read-only="true" v-model="leaveDurationDetailOpen" title="时长明细" width="min(460px, 95vw)">
        <div class="leave-duration-detail">
          <p class="leave-duration-total">
            当前请假时长：
            <strong>{{ leaveDurationDays === null ? '—' : leaveDurationDays + ' 天' }}</strong>
          </p>
          <table class="leave-schedule-table">
            <thead>
              <tr><th>序号</th><th>规则</th><th>上午</th><th>下午</th></tr>
            </thead>
            <tbody>
              <tr v-for="(item, index) in leaveWorkSchedule" :key="item.name">
                <td>{{ index + 1 }}</td>
                <td>{{ item.name }}</td>
                <td>{{ item.am }}</td>
                <td>{{ item.pm }}</td>
              </tr>
            </tbody>
          </table>
          <p class="leave-schedule-note">请假时长按起止日期及上午/下午区间自动计算。</p>
        </div>
      </ElDialog>
      <ElDialog v-model="reviewOpen" title="审批请假" width="min(600px, 95vw)">
        <ElDescriptions v-if="reviewRow" :column="1" border
          ><ElDescriptionsItem
            v-for="key in Object.keys(labels).filter(
              (k) => k !== 'ownerId' && Object.hasOwn(reviewRow!, k),
            )"
            :key="key"
            :label="labels[key]"
            >{{ display(reviewRow, key) }}</ElDescriptionsItem
          ></ElDescriptions
        >
        <ElForm label-position="top" style="margin-top: 20px"
          ><ElFormItem label="审批结果"
            ><ElSelect v-model="decision"
              ><ElOption label="通过" value="approved" /><ElOption
                label="驳回"
                value="rejected" /></ElSelect></ElFormItem
          ><ElFormItem
            :label="decision === 'rejected' ? '审批意见 *' : '审批意见'"
            ><ElInput
              v-model="reviewNote"
              type="textarea"
              :rows="3"
              maxlength="1000" /></ElFormItem
        ></ElForm>
        <template #footer
          ><ElButton @click="reviewOpen = false">取消</ElButton
          ><ElButton type="primary" :loading="saving" @click="submitReview"
            >确认审批</ElButton
          ></template
        >
      </ElDialog>
    </template>
  </RbacPage>
</template>

<style scoped>
.leave-datetime-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 104px;
  gap: 10px;
}

.leave-datetime-fields :deep(.el-date-editor),
.leave-datetime-fields :deep(.el-select) {
  width: 100%;
}

.leave-duration-field :deep(.el-input) {
  width: 100%;
}

.leave-duration-meta {
  margin-top: 4px;
  font-size: 12px;
  color: #909399;
}

.leave-duration-detail {
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.leave-duration-total {
  margin: 0 0 12px;
}

.leave-schedule-table {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 8px;
}

.leave-schedule-table th,
.leave-schedule-table td {
  border: 1px solid var(--el-border-color-lighter);
  padding: 6px 10px;
  text-align: center;
}

.leave-schedule-table th {
  background: var(--el-fill-color-light);
  font-weight: 500;
}

.leave-schedule-note {
  margin: 4px 0 0;
  font-size: 12px;
  color: #909399;
}

.employee-material-summary {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  height: 24px;
}

.employee-material-count {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 500;
}

.employee-material-categories,
.employee-material-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.employee-material-categories,
.employee-material-empty,
.employee-material-meta,
.employee-material-heading > span {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.employee-material-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 0 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.employee-material-heading > strong {
  color: var(--el-text-color-primary);
  font-size: 14px;
  font-weight: 600;
}

.employee-material-list {
  max-height: min(360px, 60vh);
  overflow-y: auto;
}

.employee-material-file {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 0;
}

.employee-material-file + .employee-material-file {
  border-top: 1px solid var(--el-border-color-extra-light);
}

.employee-material-format {
  display: flex;
  flex: 0 0 36px;
  align-items: center;
  justify-content: center;
  height: 40px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  font-size: 10px;
  font-weight: 600;
}

.employee-material-info {
  flex: 1;
  min-width: 0;
}

.employee-material-name {
  color: var(--el-text-color-primary);
  font-size: 13px;
  line-height: 20px;
  text-align: left;
}

.employee-material-meta {
  margin-top: 3px;
  line-height: 16px;
}

.employee-material-file > .el-button {
  flex-shrink: 0;
}

:global(.employee-editor-dialog) {
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  margin-bottom: 0;
}

:global(.employee-editor-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  padding: 10px 20px 2px;
  overflow: hidden auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

:global(.employee-editor-dialog .el-dialog__footer) {
  flex-shrink: 0;
  padding: 8px 20px 14px;
}

:global(.employee-editor-dialog .employee-editor-form) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 16px;
}

:global(.employee-editor-dialog .el-form-item) {
  margin-bottom: 12px;
}

:global(.employee-editor-dialog .el-form-item__label) {
  margin-bottom: 4px;
}

:global(.employee-editor-dialog .el-form-item.is-wide) {
  grid-column: 1 / -1;
}

:global(
    .employee-editor-dialog .el-input,
    .employee-editor-dialog .el-select,
    .employee-editor-dialog .el-textarea
  ) {
  width: 100%;
}

:global(.employee-editor-dialog .el-date-editor.el-input) {
  width: 100%;
}


.attendance-overview {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 10px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.attendance-content.is-split {
  display: grid;
  grid-template-columns: minmax(360px, 400px) minmax(0, 1fr);
  gap: 16px;
  align-items: stretch;
}

.attendance-calendar-panel,
.attendance-list-panel {
  min-width: 0;
}

.attendance-calendar-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  /* Let the list set the row height; the calendar must not stretch the page. */
  contain: size;
  min-height: 240px;
  overflow-y: auto;
}

.attendance-calendar-panel > * {
  flex-shrink: 0;
}

.attendance-list-panel .toolbar {
  margin-bottom: 10px;
}

.attendance-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.attendance-time {
  white-space: nowrap;
}

.attendance-summary {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 36px;
  padding: 8px 10px;
  margin-bottom: 10px;
  overflow-x: auto;
  white-space: nowrap;
  background: var(--el-color-primary-light-9);
  border-radius: 8px;
}

.attendance-summary-date {
  flex-shrink: 0;
  color: var(--el-color-primary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.attendance-summary-reset {
  flex-shrink: 0;
  margin-left: auto;
}

.attendance-stat {
  display: flex;
  align-items: baseline;
  flex-shrink: 0;
  gap: 4px;
  padding-left: 10px;
  border-left: 1px solid var(--el-border-color);
}

.attendance-stat span {
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.attendance-stat strong {
  font-size: 12px;
  font-weight: 600;
}

.attendance-stat strong.warning {
  color: var(--el-color-warning);
}

@media (max-width: 960px) {
  .attendance-content.is-split {
    grid-template-columns: minmax(0, 1fr);
  }

  .attendance-calendar-panel {
    contain: none;
    overflow-y: visible;
  }
}

@media (max-width: 720px) {
  :global(.employee-editor-dialog .employee-editor-form) {
    grid-template-columns: minmax(0, 1fr);
  }

  .attendance-filters {
    width: 100%;
  }

  .attendance-filters :deep(.el-select),
  .attendance-filters :deep(.el-date-editor),
  .attendance-filters :deep(.el-input) {
    width: 100% !important;
  }

}

@media (max-width: 520px) {
  .leave-datetime-fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
