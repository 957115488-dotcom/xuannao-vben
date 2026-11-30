<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import { peopleOfficeStatusType } from '#/components/people-office/status';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { departmentDisplayRow } from './department-display';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { fileBlob, openFilePreview } from '#/components/file-preview/open';

import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import EmployeeGradeSelect from './EmployeeGradeSelect.vue';
import type { ColumnSort } from '#/components/dense-table/context';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { computed, onMounted, ref, watch } from 'vue';
import {
  ElButton,
  ElDatePicker,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElTag,
  ElTooltip,
  ElTree,
  ElTreeSelect,
  ElUpload,
} from 'element-plus';
import { ElMessageBox } from 'element-plus';
import type { OaContext, OaRow } from '#/api/oa';
import { oaApi, statusLabels } from '#/api/oa';
import { hrApi, hrModules } from '#/api/hr';
import type { HrAttachment, HrOnboardingResult, HrRow } from '#/api/hr';
import { UserRoundPen } from '@vben/icons';
import RbacPage from '../rbac/RbacPage.vue';
import ContractAttachmentList from './ContractAttachmentList.vue';
import { attachmentTableRows } from './contract-attachment-rows';
import { compareText } from './table-sort';
import { downloadBlob, downloadXlsx, type ExcelCellValue } from './xlsx';
const columnFilters = ref<ColumnFilter[]>([]);

const props = defineProps<{
  kind: keyof typeof hrModules;
  merged?: boolean;
}>();
const offboardingEmployeeId = ref('');
function selectOffboardingEmployee(id: string) {
  offboardingEmployeeId.value = id;
  values.value.name = employeeRows.value.find(employee => employee.id === id)?.name || '';
}

type HrKind = keyof typeof hrModules;
const effectiveKind = computed<HrKind>(() => props.kind);
const config = computed(() => hrModules[effectiveKind.value]!);
const pageTitle = computed(() =>
  props.merged ? '招聘入职' : config.value.title,
);
const pageDescription = computed(() =>
  props.merged
    ? '统一管理候选人招聘进度和录用后的入职办理。'
    : config.value.description,
);
const recordTitle = computed(() =>
  props.merged ? '招聘记录' : config.value.title,
);
const fields = computed(() => config.value.fields);
const formFields = computed(() =>
  Object.entries(fields.value).filter(([, field]) => field.type !== 'readonly'),
);
const columns = computed(() =>
  Object.keys(fields.value).filter(
    (key) => key !== 'ownerId' && rows.value.some((row) => Object.hasOwn(row, key)),
  ),
);
const contractColumnOrder = [
  'employeeId', 'deptId', 'attachmentCategory', 'contractInfo', 'attachmentName', 'uploadedAt',
];
const contractInfoFields = [
  { key: 'contractNo', label: '合同编号' },
  { key: 'contractType', label: '合同类型' },
  { key: 'startDate', label: '开始时间' },
  { key: 'endDate', label: '结束时间' },
  { key: 'remindAt', label: '提醒时间' },
];
const attachmentColumnLabels: Record<string, string> = {
  attachmentName: '附件', attachmentCategory: '资料类型', uploadedAt: '上传时间',
  contractInfo: '资料详细',
};
const tableColumns = computed(() => effectiveKind.value === 'contract'
  ? contractColumnOrder.filter((key) => columns.value.includes(key) || key in attachmentColumnLabels)
  : columns.value);

const requiredFields = computed(() =>
  Object.entries(fields.value)
    .filter(([, field]) => field.required)
    .map(([key]) => key),
);
const canCreate = computed(() => {
  const create = context.value?.create[config.value.type];
  return (
    !!create?.allowed &&
    requiredFields.value.every((field) => create?.writable.includes(field))
  );
});
const canExport = computed(() => rows.value.some((row) => row._access.canExport));

type OnboardingField = {
  key: string;
  label: string;
  type: 'date' | 'select' | 'text' | 'textarea';
  required?: boolean;
  options?: Record<string, string>;
  wide?: boolean;
};

type RecruitmentTransitionField = {
  key: 'feedback' | 'interviewer' | 'scheduledAt';
  label: string;
  type: 'datetime' | 'select' | 'textarea';
  required?: boolean;
};

type OnboardingPendingAttachment = {
  category: string;
  file: File;
  contract: Record<string, string>;
};

const onboardingAttachmentCategories: Record<string, string> = {
  contract: '合同',
  idPhoto: '证件照',
  certificate: '证书资料',
  other: '其他资料',
};
const onboardingAttachmentMimeTypes = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const onboardingAttachmentExtensions = new Set([
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'webp',
]);
const maxOnboardingAttachmentSize = 50 * 1024 * 1024;
const contractTypeOptions = ref<Record<string, string>>({
  ...(hrModules.contract?.fields.contractType?.options ?? {}),
});

function fieldSelectOptions(
  key: string,
  field?: { options?: Record<string, string> },
) {
  if (props.kind === 'offboarding' && key === 'status') {
    const allowed = !editingRow.value ? ['pending'] : editingRow.value.status === 'pending' ? ['pending','processing','cancelled'] : ['processing','completed','cancelled'];
    return Object.fromEntries(Object.entries(field?.options || {}).filter(([value]) => allowed.includes(value)));
  }
  return key === 'contractType'
    ? contractTypeOptions.value
    : (field?.options ?? {});
}

function defaultContractType() {
  return Object.keys(contractTypeOptions.value)[0] || '';
}

function ensureContractTypeOption(value: string) {
  if (value && !Object.hasOwn(contractTypeOptions.value, value)) {
    contractTypeOptions.value = {
      ...contractTypeOptions.value,
      [value]: value,
    };
  }
}

const onboardingFields: OnboardingField[] = [
  { key: 'employeeNo', label: '工号', type: 'text', required: true },
  { key: 'position', label: '岗位', type: 'text', required: true },
  { key: 'gradeId', label: '职级与默认薪资', type: 'select', required: true },
  { key: 'joinDate', label: '入职日期', type: 'date', required: true },
  {
    key: 'status',
    label: '在职状态',
    type: 'select',
    required: true,
    options: { probation: '试用期', active: '正式在职' },
  },
  { key: 'phone', label: '联系电话', type: 'text', required: true },
  { key: 'email', label: '邮箱', type: 'text' },
  {
    key: 'gender',
    label: '性别',
    type: 'select',
    required: true,
    options: { male: '男', female: '女' },
  },
  { key: 'birthDate', label: '出生日期', type: 'date', required: true },
  { key: 'idNumber', label: '证件号码', type: 'text', required: true },
  {
    key: 'education',
    label: '学历',
    type: 'select',
    required: true,
    options: {
      doctorate: '博士',
      master: '硕士',
      bachelor: '本科',
      associate: '大专',
      other: '其他',
    },
  },
  { key: 'residence', label: '居住地址', type: 'text', wide: true },
  { key: 'bankCard', label: '工资卡号', type: 'text' },
  { key: 'emergencyContact', label: '紧急联系人', type: 'text', required: true },
  {
    key: 'emergencyContactPhone',
    label: '紧急联系人电话',
    type: 'text',
    required: true,
  },
  { key: 'notes', label: '备注', type: 'textarea', wide: true },
];

const onboardingContractFields: OnboardingField[] = [
  { key: 'contractNo', label: '合同编号', type: 'text', required: true },
  {
    key: 'contractType',
    label: '合同类型',
    type: 'select',
    required: true,
  },
  { key: 'contractStartDate', label: '合同开始日期', type: 'date', required: true },
  { key: 'contractEndDate', label: '合同结束日期', type: 'date', required: true },
  { key: 'contractRemindAt', label: '合同提醒日期', type: 'date' },
];

const canCreateEmployee = computed(() => {
  const create = context.value?.create.oa_employee;
  return (
    !!create?.allowed &&
    onboardingFields
      .filter((field) => field.required)
      .every((field) => create?.writable.includes(field.key))
  );
});

const context = ref<OaContext>();
const loading = ref(false);
const saving = ref(false);
const failure = ref('');
const rows = ref<HrRow[]>([]);
const employeeRows = ref<OaRow[]>([]);
const organizationRows = ref<HrRow[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref('');
const status = ref('');
const editorOpen = ref(false);
const editingId = ref('');
const editingRow = ref<HrRow>();
const values = ref<Record<string, any>>({});
const onboardingOpen = ref(false);
const onboardingRow = ref<HrRow>();
const onboardingValues = ref<Record<string, string>>({});
const onboardingAttachments = ref<OnboardingPendingAttachment[]>([]);
const contractEditorAttachments = ref<OnboardingPendingAttachment[]>([]);
const transitionOpen = ref(false);
const transitionRow = ref<HrRow>();
const transitionTarget = ref('');
const transitionValues = ref<Record<string, string>>({});

function recruitmentTransitionFields(
  targetStage: string,
): RecruitmentTransitionField[] {
  if (targetStage === 'interviewing')
    return [
      { key: 'scheduledAt', label: '面试时间', type: 'datetime', required: true },
      { key: 'interviewer', label: '面试官', type: 'select', required: true },
      { key: 'feedback', label: '面试备注', type: 'textarea' },
    ];
  if (targetStage === 'offered')
    return [
      { key: 'interviewer', label: '面试官', type: 'select', required: true },
      { key: 'feedback', label: '面试结论', type: 'textarea', required: true },
    ];
  if (targetStage === 'rejected')
    return [
      { key: 'feedback', label: '淘汰原因', type: 'textarea', required: true },
    ];
  return [];
}

const transitionFields = computed(() =>
  recruitmentTransitionFields(transitionTarget.value),
);
const transitionTitle = computed(() => {
  const name = transitionRow.value?.name || '候选人';
  if (transitionTarget.value === 'interviewing') return `安排面试：${name}`;
  if (transitionTarget.value === 'offered') return `通过面试：${name}`;
  if (transitionTarget.value === 'rejected') return `淘汰候选人：${name}`;
  return `处理候选人：${name}`;
});
const transitionConfirmLabel = computed(() => {
  if (transitionTarget.value === 'interviewing') return '确认安排';
  if (transitionTarget.value === 'offered') return '确认通过';
  if (transitionTarget.value === 'rejected') return '确认淘汰';
  return '确认';
});

type OrganizationTreeNode = HrRow & { children: OrganizationTreeNode[] };

const isOrganization = computed(() => effectiveKind.value === 'organization');
const isRecruitment = computed(() => effectiveKind.value === 'recruitment');
const isContract = computed(() => effectiveKind.value === 'contract');
const contractEmployeeOptions = computed(() =>
  employeeRows.value
    .filter((employee) => employee.status !== 'left')
    .map((employee) => ({
      key: employee.id,
      label: `${employee.name || '员工'} · ${employee.employeeNo || employee.id}`,
      value: employee.id,
    })),
);
const editorDialogClass = computed(() => {
  if (isOrganization.value) return 'organization-editor-dialog';
  if (isRecruitment.value) return 'recruitment-editor-dialog';
  if (isContract.value) return 'contract-editor-dialog';
  return undefined;
});
const editorDialogWidth = computed(() =>
  isRecruitment.value || isContract.value
    ? 'min(840px, 94vw)'
    : 'min(720px, 94vw)',
);
const selectedOrganizationId = ref('');
const organizationTree = computed<OrganizationTreeNode[]>(() => {
  if (!isOrganization.value) return [];
  const childrenByParent = new Map<string, OrganizationTreeNode[]>();
  const nodes = new Map<string, OrganizationTreeNode>();
  for (const row of rows.value) {
    const node: OrganizationTreeNode = { ...row, children: [] };
    nodes.set(node.id, node);
    const parent = String(node.parentId || '');
    if (!parent || parent === '无') continue;
    if (!childrenByParent.has(parent)) childrenByParent.set(parent, []);
    childrenByParent.get(parent)!.push(node);
  }
  const attach = (node: OrganizationTreeNode): OrganizationTreeNode => {
    node.children = (childrenByParent.get(String(node.name)) || []).map(attach);
    return node;
  };
  return [...nodes.values()]
    .filter((node) => !node.parentId || String(node.parentId) === '无')
    .map(attach);
});

function findOrganizationNode(
  nodes: OrganizationTreeNode[],
  id: string,
): OrganizationTreeNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const matched = findOrganizationNode(node.children, id);
    if (matched) return matched;
  }
  return undefined;
}

const selectedOrganizationNode = computed(
  () =>
    findOrganizationNode(organizationTree.value, selectedOrganizationId.value) ||
    organizationTree.value[0],
);
const selectedOrganization = computed(() => selectedOrganizationNode.value);

const recruitmentDepartmentTree = computed<OrganizationTreeNode[]>(() => {
  if (!isRecruitment.value) return [];
  const childrenByParent = new Map<string, OrganizationTreeNode[]>();
  const nodes = new Map<string, OrganizationTreeNode>();
  for (const row of organizationRows.value) {
    if (row.status === 'inactive') continue;
    const name = String(row.name || '');
    if (!name) continue;
    const node: OrganizationTreeNode = { ...row, children: [] };
    nodes.set(name, node);
    const parent = String(node.parentId || '');
    if (!parent || parent === '无') continue;
    if (!childrenByParent.has(parent)) childrenByParent.set(parent, []);
    childrenByParent.get(parent)!.push(node);
  }
  const attach = (node: OrganizationTreeNode): OrganizationTreeNode => {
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

function findRecruitmentDepartmentNode(
  nodes: OrganizationTreeNode[],
  name: string,
): OrganizationTreeNode | undefined {
  for (const node of nodes) {
    if (node.name === name) return node;
    const matched = findRecruitmentDepartmentNode(node.children, name);
    if (matched) return matched;
  }
  return undefined;
}

function collectRecruitmentDepartmentNames(
  node: OrganizationTreeNode,
): string[] {
  return [
    node.name,
    ...node.children.flatMap((child) => collectRecruitmentDepartmentNames(child)),
  ];
}

const recruitmentPositionDepartments = computed(() => {
  const result = new Map<string, Set<string>>();
  const add = (position: string, department: string) => {
    if (!position || !department) return;
    if (!result.has(position)) result.set(position, new Set());
    result.get(position)!.add(department);
  };
  for (const employee of employeeRows.value)
    add(String(employee.position || ''), String(employee.deptId || ''));
  for (const row of rows.value)
    add(String(row.position || ''), String(row.deptId || ''));
  return result;
});

const recruitmentPositionOptions = computed(() => {
  const selectedDepartment = String(values.value.deptId || '');
  if (!selectedDepartment)
    return [...recruitmentPositionDepartments.value.keys()].sort((a, b) =>
      a.localeCompare(b, 'zh-CN'),
    );
  const node = findRecruitmentDepartmentNode(
    recruitmentDepartmentTree.value,
    selectedDepartment,
  );
  const departments = new Set(
    node ? collectRecruitmentDepartmentNames(node) : [selectedDepartment],
  );
  return [...recruitmentPositionDepartments.value.entries()]
    .filter(([, departmentNames]) =>
      [...departmentNames].some((department) => departments.has(department)),
    )
    .map(([position]) => position)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
});

const recruitmentInterviewerOptions = computed(() => {
  const options = new Map<string, { key: string; label: string; value: string }>();
  for (const employee of employeeRows.value) {
    const name = String(employee.name || '');
    const department = String(employee.deptId || '');
    if (!name) continue;
    const key = `${name}-${department}`;
    options.set(key, {
      key,
      label: department ? `${name} · ${department}` : name,
      value: name,
    });
  }
  for (const row of rows.value) {
    const interviewer = String(row.interviewer || '');
    if (!interviewer) continue;
    if ([...options.values()].some((option) => option.value === interviewer)) continue;
    options.set(interviewer, { key: interviewer, label: interviewer, value: interviewer });
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));
});

const recruitmentNextStageMap: Record<string, string> = {
  open: 'interviewing',
  interviewing: 'offered',
  offered: 'hired',
};

const recruitmentNextActionLabels: Record<string, string> = {
  open: '安排面试',
  interviewing: '通过面试',
  offered: '确认入职',
};

function recruitmentNextStage(row: HrRow) {
  return recruitmentNextStageMap[row.stage] || '';
}

function recruitmentNextActionLabel(row: HrRow) {
  return recruitmentNextActionLabels[row.stage] || '';
}
const employeesByDepartment = computed(() => {
  const grouped = new Map<string, OaRow[]>();
  for (const employee of employeeRows.value) {
    const department = String(employee.deptId || '');
    if (!department) continue;
    if (!grouped.has(department)) grouped.set(department, []);
    grouped.get(department)!.push(employee);
  }
  return grouped;
});

const selectedDirectEmployeeCount = computed(
  () =>
    employeesByDepartment.value.get(String(selectedOrganization.value?.name || ''))
      ?.length || 0,
);

const organizationEmployeeCounts = computed(() => {
  const counts = new Map<string, number>();
  const countEmployees = (node: OrganizationTreeNode): number => {
    const directCount =
      employeesByDepartment.value.get(String(node.name))?.length || 0;
    const childrenCount = node.children.reduce(
      (total, child) => total + countEmployees(child),
      0,
    );
    const total = directCount + childrenCount;
    counts.set(node.id, total);
    return total;
  };
  organizationTree.value.forEach(countEmployees);
  return counts;
});

const selectedEmployees = computed(() => {
  const departments = new Set<string>();
  const collectDepartments = (node: OrganizationTreeNode) => {
    departments.add(String(node.name));
    node.children.forEach(collectDepartments);
  };
  if (selectedOrganizationNode.value) collectDepartments(selectedOrganizationNode.value);
  return employeeRows.value
    .filter((employee) => departments.has(String(employee.deptId || '')))
    .sort(
    (a, b) => String(a.employeeNo).localeCompare(String(b.employeeNo), 'zh-CN'),
    );
});

const assignmentOpen = ref(false);
const assignmentEmployeeIds = ref<string[]>([]);
const assignmentDepartment = ref('');
const assignmentLeftSearch = ref('');
const assignmentRightSearch = ref('');
type AssignmentEmployeeFilter = 'all' | 'assigned' | 'unassigned';
const assignmentLeftFilter = ref<AssignmentEmployeeFilter>('all');
const assignmentRightFilter = ref<AssignmentEmployeeFilter>('all');
const canAssignEmployees = computed(() =>
  employeeRows.value.some((employee) => employee._access?.writable?.length),
);
const unassignedEmployeeCount = computed(
  () =>
    employeeRows.value.filter(
      (employee) => employee.id && employee.status !== 'left' && !employee.deptId,
    ).length,
);
const assignmentTransferData = computed(() =>
  employeeRows.value
    .filter(
      (employee) =>
        employee.id &&
        employee.status !== 'left' &&
        String(employee.deptId || '') !==
          String(selectedOrganization.value?.name || ''),
    )
    .sort((a, b) => {
      const aUnassigned = !a.deptId ? 0 : 1;
      const bUnassigned = !b.deptId ? 0 : 1;
      if (aUnassigned !== bUnassigned) return aUnassigned - bUnassigned;
      return String(a.employeeNo).localeCompare(
        String(b.employeeNo),
        'zh-CN',
      );
    })
    .map((employee) => ({
      key: employee.id,
      label: `${employee.employeeNo || '—'} · ${employee.name}`,
      employee,
    })),
);
const assignmentSelectedEmployees = computed(() =>
  employeeRows.value.filter((employee) =>
    assignmentEmployeeIds.value.includes(employee.id),
  ),
);
const assignmentAvailableOptions = computed(() =>
  assignmentTransferData.value.filter(
    (option) =>
      !assignmentEmployeeIds.value.includes(option.key) &&
      matchesAssignmentOption(
        option,
        assignmentLeftSearch.value,
        assignmentLeftFilter.value,
      ),
  ),
);
const assignmentTargetOptions = computed(() =>
  assignmentTransferData.value.filter(
    (option) =>
      assignmentEmployeeIds.value.includes(option.key) &&
      matchesAssignmentOption(
        option,
        assignmentRightSearch.value,
        assignmentRightFilter.value,
      ),
  ),
);
const assignmentLeftFilterCounts = computed(() => {
  const options = assignmentTransferData.value.filter(
    (option) =>
      !assignmentEmployeeIds.value.includes(option.key) &&
      matchesAssignmentEmployee(
        option.employee,
        assignmentLeftSearch.value,
        'all',
      ),
  );
  return {
    all: options.length,
    unassigned: options.filter((option) => !option.employee.deptId).length,
    assigned: options.filter((option) => option.employee.deptId).length,
  };
});
const assignmentRightFilterCounts = computed(() => {
  const options = assignmentTransferData.value.filter(
    (option) =>
      assignmentEmployeeIds.value.includes(option.key) &&
      matchesAssignmentEmployee(
        option.employee,
        assignmentRightSearch.value,
        'all',
      ),
  );
  return {
    all: options.length,
    unassigned: options.filter((option) => !option.employee.deptId).length,
    assigned: options.filter((option) => option.employee.deptId).length,
  };
});
const assignmentLeftSelectedMatches = computed(
  () =>
    assignmentTransferData.value.filter(
      (option) =>
        assignmentEmployeeIds.value.includes(option.key) &&
        matchesAssignmentEmployee(
          option.employee,
          assignmentLeftSearch.value,
          assignmentLeftFilter.value,
        ),
    ).length,
);
const assignmentLeftCurrentDepartmentMatches = computed(() =>
  employeeRows.value.filter(
    (employee) =>
      employee.id &&
      employee.status !== 'left' &&
      String(employee.deptId || '') === String(assignmentDepartment.value) &&
      matchesAssignmentEmployee(
        employee,
        assignmentLeftSearch.value,
        assignmentLeftFilter.value,
      ),
  ).length,
);
const assignmentLeftEmptyDescription = computed(() =>
  assignmentLeftSearch.value || assignmentLeftFilter.value !== 'all'
    ? '未找到符合条件的待分配员工'
    : '暂无可分配员工',
);
const assignmentRightEmptyDescription = computed(() =>
  assignmentRightSearch.value || assignmentRightFilter.value !== 'all'
    ? '未找到符合条件的已选员工'
    : '暂未选择员工',
);
type AssignmentDepartmentTreeNode = {
  value: string;
  label: string;
  disabled: boolean;
  children: AssignmentDepartmentTreeNode[];
};

const assignmentDepartmentTree = computed<AssignmentDepartmentTreeNode[]>(() => {
  const mapNode = (node: OrganizationTreeNode): AssignmentDepartmentTreeNode => ({
    value: String(node.name || ''),
    label: String(node.name || ''),
    disabled: node.status === 'inactive',
    children: node.children.map(mapNode),
  });
  return organizationTree.value.map(mapNode);
});

const organizationParentTree = computed<AssignmentDepartmentTreeNode[]>(() => {
  const mapNode = (
    node: OrganizationTreeNode,
  ): AssignmentDepartmentTreeNode | undefined => {
    if (node.id === editingId.value) return undefined;
    return {
      value: String(node.name || ''),
      label: String(node.name || ''),
      disabled: node.status === 'inactive',
      children: node.children
        .map(mapNode)
        .filter((child): child is AssignmentDepartmentTreeNode => !!child),
    };
  };
  return [
    {
      value: '无',
      label: '无（顶级部门）',
      disabled: false,
      children: organizationTree.value
        .map(mapNode)
        .filter((node): node is AssignmentDepartmentTreeNode => !!node),
    },
  ];
});

const organizationManagerOptions = computed(() => {
  const options = new Map<string, { label: string; value: string }>();
  for (const employee of employeeRows.value) {
    if (!employee.name || employee.status === 'left') continue;
    const department = String(employee.deptId || '未分配');
    const label = employee.employeeNo
      ? `${employee.name} · ${department} · ${employee.employeeNo}`
      : `${employee.name} · ${department}`;
    options.set(String(employee.name), {
      label,
      value: String(employee.name),
    });
  }
  const editingRow = rows.value.find((row) => row.id === editingId.value);
  if (editingRow?.manager && !options.has(String(editingRow.manager))) {
    options.set(String(editingRow.manager), {
      label: `${editingRow.manager} · ${
        editingRow.deptId || '当前负责人所在部门'
      }`,
      value: String(editingRow.manager),
    });
  }
  return [...options.values()];
});
function handleOrganizationNodeClick(node: OrganizationTreeNode) {
  selectedOrganizationId.value = node.id;
}

function openAssignment() {
  assignmentEmployeeIds.value = [];
  assignmentDepartment.value = String(selectedOrganization.value?.name || '');
  assignmentLeftSearch.value = '';
  assignmentRightSearch.value = '';
  assignmentLeftFilter.value = 'all';
  assignmentRightFilter.value = 'all';
  assignmentOpen.value = true;
}

function matchesAssignmentOption(
  option: { label: string; employee: OaRow },
  query: string,
  filter: AssignmentEmployeeFilter,
) {
  return matchesAssignmentEmployee(option.employee, query, filter);
}

function matchesAssignmentEmployee(
  employee: OaRow,
  query: string,
  filter: AssignmentEmployeeFilter,
) {
  if (filter === 'unassigned' && employee.deptId) return false;
  if (filter === 'assigned' && !employee.deptId) return false;
  const keyword = query.trim().toLowerCase();
  if (!keyword) return true;
  return [
    employee.employeeNo,
    employee.name,
    employee.deptId,
    employee.position,
    employee.phone,
    employee.email,
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(keyword));
}

function resetAssignmentLeftFilters() {
  assignmentLeftSearch.value = '';
  assignmentLeftFilter.value = 'all';
}

function resetAssignmentRightFilters() {
  assignmentRightSearch.value = '';
  assignmentRightFilter.value = 'all';
}

function findAssignmentInTarget() {
  assignmentRightSearch.value = assignmentLeftSearch.value;
  assignmentRightFilter.value = assignmentLeftFilter.value;
}

function moveAssignmentOption(option: { key: string }) {
  if (assignmentEmployeeIds.value.includes(option.key)) {
    assignmentEmployeeIds.value = assignmentEmployeeIds.value.filter(
      (id) => id !== option.key,
    );
  } else {
    assignmentEmployeeIds.value = [...assignmentEmployeeIds.value, option.key];
  }
}

async function saveAssignment() {
  if (!assignmentEmployeeIds.value.length) {
    ElMessage.warning('请选择要分配的员工');
    return;
  }
  const department = assignmentDepartment.value;
  if (!department) {
    ElMessage.warning('请先选择部门');
    return;
  }
  const reassignedCount = assignmentSelectedEmployees.value.filter(
    (employee) => employee.deptId,
  ).length;
  if (reassignedCount > 0) {
    try {
      await ElMessageBox.confirm(
        `所选员工中 ${reassignedCount} 人已有部门，确认调整到「${department}」吗？`,
        '确认调整部门',
        { confirmButtonText: '确认调整', cancelButtonText: '再想想', type: 'warning' },
      );
    } catch {
      return;
    }
  }
  const success = await mutate(
    async () => {
      for (const employeeId of assignmentEmployeeIds.value) {
        await oaApi.assignEmployeeDepartment(employeeId, department);
      }
    },
    '员工已分配到当前部门',
  );
  if (success) assignmentOpen.value = false;
}

function editOrganizationFromTree(node: OrganizationTreeNode) {
  editRecord(node);
}

function display(row: HrRow, key: string) {
  const field = fields.value[key]!;
  if (!Object.hasOwn(row, key)) return '无权查看';
  const value = row[key];
  if (value === '' || value === null || value === undefined) return '—';
  if (field.type === 'select') return field.options?.[value] || value;
  if (field.type === 'number') return Number(value).toLocaleString('zh-CN');
  if (field.type === 'date') return String(value);
  if (field.type === 'datetime')
    return new Date(value).toLocaleString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      hour12: false,
    });
  if (key === 'deptId')
    return context.value?.depts.find((dept) => dept.id === value)?.name || value;
  if (key === 'employeeId')
    return (
      employeeRows.value.find((employee) => employee.id === value)?.name || value
    );
  return String(value);
}

async function refresh() {
  loading.value = true;
  failure.value = '';
  try {
    context.value = await oaApi.context();
    const contractTypes = context.value.dictionaries?.contract_type;
    if (contractTypes) {
      contractTypeOptions.value = Object.fromEntries(
        contractTypes.map((item) => [item.value, item.label]),
      );
    }
    let result = await hrApi.list(effectiveKind.value, {
      q: query.value,
      page: isContract.value || isOrganization.value ? 1 : page.value,
      size: listPageSize.value,
      ...(props.kind === 'offboarding' ? { deptId: department.value, includeChildren: includeChildren.value } : {}),
      status: status.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
    });
    if (isOrganization.value) {
      // A department tree needs every page, including parents and their children.
      const records: HrRow[] = [...result.items];
      for (let currentPage = 2; currentPage <= Math.ceil(result.total / listPageSize.value); currentPage++) {
        const batch = await hrApi.list(effectiveKind.value, {
          q: query.value, page: currentPage, size: listPageSize.value,
          status: status.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
        });
        records.push(...batch.items);
      }
      rows.value = records.map(row => departmentDisplayRow(row, context.value?.depts || []));
      total.value = result.total;
    } else if (isContract.value && result.items.some((row) => !row._rowKey)) {
      // A server started before the attachment-row change may still return
      // grouped records. Expand all pages before computing row pagination.
      const records: HrRow[] = [];
      const pageCount = Math.ceil(result.total / listPageSize.value);
      for (let currentPage = 1; currentPage <= pageCount; currentPage++) {
        const batch = currentPage === 1 ? result : await hrApi.list(effectiveKind.value, {
          q: query.value,
          page: currentPage, size: listPageSize.value,
          status: status.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
        });
        records.push(...batch.items);
      }
      const expanded = attachmentTableRows(records);
      total.value = expanded.length;
      page.value = Math.min(page.value, Math.max(1, Math.ceil(expanded.length / listPageSize.value)));
      rows.value = expanded.slice((page.value - 1) * listPageSize.value, page.value * listPageSize.value);
    } else {
      if (isContract.value && page.value > 1) {
        result = await hrApi.list(effectiveKind.value, {
          q: query.value, size: listPageSize.value, page: page.value, status: status.value, columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
        });
      }
      rows.value = isContract.value ? attachmentTableRows(result.items) :
        isOrganization.value || isRecruitment.value ? result.items.map(row => departmentDisplayRow(row, context.value?.depts || [])) : result.items;
      total.value = result.total;
    }
    if (isOrganization.value) await loadEmployees();
    if (isRecruitment.value)
      await Promise.all([loadOrganizations(), loadEmployees()]);
    if (isContract.value || props.kind === 'offboarding') await loadEmployees().catch(() => undefined);
  } catch {
    rows.value = [];
    total.value = 0;
    failure.value = '加载失败，请刷新重试。';
  } finally {
    loading.value = false;
  }
}

async function loadOrganizations() {
  const organizations: HrRow[] = [];
  let currentPage = 1;
  let total = Number.POSITIVE_INFINITY;
  while (organizations.length < total) {
    const result = await hrApi.list('organization', { page: currentPage });
    organizations.push(...result.items);
    total = result.total;
    currentPage += 1;
  }
  organizationRows.value = organizations.map(row => departmentDisplayRow(row, context.value?.depts || []));
}

watch(
  () => values.value.deptId,
  () => {
    if (!isRecruitment.value) return;
    if (
      values.value.position &&
      !recruitmentPositionOptions.value.includes(values.value.position)
    )
      values.value.position = '';
  },
);

watch(
  () => values.value.position,
  (position) => {
    if (!isRecruitment.value || !position) return;
    const departments = recruitmentPositionDepartments.value.get(position);
    if (!departments?.size) return;
    const currentDepartment = String(values.value.deptId || '');
    if (currentDepartment) {
      const node = findRecruitmentDepartmentNode(
        recruitmentDepartmentTree.value,
        currentDepartment,
      );
      const currentDepartments = new Set(
        node ? collectRecruitmentDepartmentNames(node) : [currentDepartment],
      );
      if ([...departments].some((department) => currentDepartments.has(department)))
        return;
    }
    values.value.deptId = [...departments].sort((a, b) =>
      a.localeCompare(b, 'zh-CN'),
    )[0]!;
  },
);

async function loadEmployees() {
  const employees: OaRow[] = [];
  let currentPage = 1;
  let total = Number.POSITIVE_INFINITY;
  while (employees.length < total) {
    const result = await oaApi.list('employees', { page: currentPage });
    employees.push(...result.items);
    total = result.total;
    currentPage += 1;
  }
  employeeRows.value = employees.map(row => departmentDisplayRow(row, context.value?.depts || []));
}

function search() {
  page.value = 1;
  void refresh();
}


async function mutate<T>(operation: () => Promise<T>, success: string) {
  saving.value = true;
  try {
    const result = await operation();
    ElMessage.success(success);
    await refresh();
    return result;
  } catch {
    return false;
  } finally {
    saving.value = false;
  }
}

function editRecord(row?: HrRow) {
  editingId.value = row?.id || '';
  editingRow.value = row;
  offboardingEmployeeId.value = row ? employeeRows.value.find(employee => employee.ownerId === row.ownerId)?.id || '' : '';
  contractEditorAttachments.value = [];
  values.value = Object.fromEntries(
    formFields.value.map(([key]) => [key, row?.[key] ?? '']),
  );
  if (isContract.value) ensureContractTypeOption(String(values.value.contractType || ''));
  if (!editingId.value && fields.value.status?.type === 'select')
    values.value.status = Object.keys(config.value.statusOptions)[0];
  if (!editingId.value && isOrganization.value) values.value.parentId = '无';
  editorOpen.value = true;
}

const editingAttachments = computed(() => editingRow.value?._attachments || []);
const editorFormFields = computed(() => {
  if (!isContract.value) {
    const allowed = editingRow.value?._access.writable || context.value?.create[config.value.type]?.writable || [];
    return formFields.value.filter(([key]) => allowed.includes(key));
  }
  if (!editingId.value) return formFields.value.filter(([key]) => key === 'employeeId');
  if (editingRow.value?.attachmentCategory && editingRow.value.attachmentCategory !== 'contract') {
    return formFields.value.filter(([key]) => ['name', 'employeeId'].includes(key));
  }
  return formFields.value.filter(([key]) => key !== 'status');
});
const contractEntryFields = computed(() => formFields.value.filter(([key]) => !['employeeId', 'status'].includes(key)));

function validateContractEntries(items: OnboardingPendingAttachment[], existingNumbers: string[] = []) {
  const numbers = new Set(existingNumbers);
  for (const item of items) {
    if (isOnboardingAttachmentCategoryMismatch(item)) {
      ElMessage.warning(`证件照必须是图片：${item.file.name}`); return false;
    }
    if (item.category !== 'contract') continue;
    const missing = contractEntryFields.value.find(([key, field]) => field.required && !item.contract[key]?.trim());
    if (missing) { ElMessage.warning(`${item.file.name}：请填写${missing[1].label}`); return false; }
    const number = item.contract.contractNo?.trim() || '';
    if (numbers.has(number)) { ElMessage.warning(`合同编号重复：${number}`); return false; }
    numbers.add(number);
    const { startDate = '', endDate = '', remindAt = '' } = item.contract;
    if (endDate <= startDate || (remindAt && (remindAt < startDate || remindAt > endDate))) {
      ElMessage.warning(`${item.file.name}：结束日期须晚于开始日期，提醒日期须在合同期限内`); return false;
    }
  }
  return true;
}

function contractRecordPayload(item: OnboardingPendingAttachment, uploaded: Record<string, unknown>) {
  const writable = context.value?.create.oa_contract?.writable || [];
  const input: Record<string, unknown> = item.category === 'contract'
    ? Object.fromEntries(contractEntryFields.value.map(([key]) => [
        key,
        key === 'remindAt' && !item.contract[key]?.trim() ? null : item.contract[key]?.trim() || '',
      ]))
    : { name: item.file.name };
  if (writable.includes('employeeId')) input.employeeId = values.value.employeeId;
  return {
    ...Object.fromEntries(Object.entries(input).filter(([key]) => writable.includes(key))),
    attachments: [{ category: item.category, name: item.file.name, mimeType: item.file.type,
      size: item.file.size, ...uploaded }],
  };
}

async function discardUploadedMaterials(uploadIds: string[]) {
  await Promise.allSettled([...new Set(uploadIds)].map((id) => oaApi.discardMaterial(id)));
}

async function saveContractBatch() {
  if (!values.value.employeeId) { ElMessage.warning('请选择员工'); return; }
  if (!contractEditorAttachments.value.length) { ElMessage.warning('请至少添加一份合同证照'); return; }
  if (!validateContractEntries(contractEditorAttachments.value)) return;
  const uploadIds: string[] = [];
  const uploads = contractEditorAttachments.value.map(async (item) => {
    const uploaded = await oaApi.uploadMaterial(item.file);
    uploadIds.push(uploaded.uploadId);
    return contractRecordPayload(item, uploaded);
  });
  let records: ReturnType<typeof contractRecordPayload>[];
  saving.value = true;
  try {
    records = await Promise.all(uploads);
  } catch {
    await Promise.allSettled(uploads);
    await discardUploadedMaterials(uploadIds);
    ElMessage.error('上传合同附件失败，请重新选择文件');
    return;
  } finally {
    saving.value = false;
  }
  const result = await mutate(() => hrApi.save('contract', '', { records }),
    `已创建 ${contractEditorAttachments.value.length} 份合同证照`);
  if (!result) {
    await discardUploadedMaterials(uploadIds);
    return;
  }
  editorOpen.value = false;
  contractEditorAttachments.value = [];
}

async function saveRecord() {
  if (saving.value) return;
  if (isContract.value && !editingId.value) { await saveContractBatch(); return; }
  const missing = editorFormFields.value.filter(([, field]) => field.required).map(([key]) => key).filter(
    (field) => String(values.value[field] ?? '').trim() === '',
  );
  if (missing.length) {
    const firstMissing = missing[0];
    if (firstMissing) ElMessage.warning(`请填写${fields.value[firstMissing]?.label}`);
    return;
  }
  const writable = isContract.value ? new Set(editingRow.value?._access.writable || []) : undefined;
  const payload = Object.fromEntries(
    editorFormFields.value
      .filter(([key]) => !writable || writable.has(key))
      .map(([key]) => [key, isContract.value && key === 'remindAt' && !values.value[key] ? null : values.value[key] ?? '']),
  );
  if (props.kind === 'offboarding') {
    if (!editingId.value && !offboardingEmployeeId.value) { ElMessage.warning('请选择离职员工'); return; }
    if (offboardingEmployeeId.value) payload.employeeId = offboardingEmployeeId.value;
    if (editingRow.value) payload.expectedStatus = editingRow.value.status;
  }
  const uploadIds: string[] = [];
  let contractAttachments: Array<{
    category: string;
    name: string;
    mimeType: string;
    size: number;
    uploadId: string;
  }> = [];
  if (isContract.value) {
    if (!validateContractEntries(contractEditorAttachments.value.slice(1),
      values.value.contractNo ? [String(values.value.contractNo).trim()] : [])) return;
    const mismatchedAttachment = contractEditorAttachments.value.find(
      isOnboardingAttachmentCategoryMismatch,
    );
    if (mismatchedAttachment) {
      ElMessage.warning(
        `证件照请上传 JPG、PNG 或 WEBP 图片：${mismatchedAttachment.file.name}`,
      );
      return;
    }
    saving.value = true;
    const uploads = contractEditorAttachments.value.map(async ({ category, file }) => {
      const uploaded = await oaApi.uploadMaterial(file);
      uploadIds.push(uploaded.uploadId);
      return {
          category,
          name: file.name,
          mimeType: file.type,
          size: file.size,
          ...uploaded,
      };
    });
    try {
      contractAttachments = await Promise.all(uploads);
    } catch {
      await Promise.allSettled(uploads);
      await discardUploadedMaterials(uploadIds);
      saving.value = false;
      ElMessage.error('读取合同附件失败，请重新选择文件');
      return;
    }
  }
  const requestBody = isContract.value
    ? {
        ...payload,
        ...(editingAttachments.value[0] ? { attachmentId: editingAttachments.value[0].id } : {}),
        ...(contractAttachments.length ? { attachments: contractAttachments.slice(0, 1) } : {}),
        ...(contractAttachments.length > 1 ? { records: contractEditorAttachments.value.slice(1).map((item, index) =>
          contractRecordPayload(item, contractAttachments[index + 1]!)) } : {}),
      }
    : payload;
  const saved = await mutate(
    () => hrApi.save(effectiveKind.value, editingId.value, requestBody),
    editingId.value ? `${recordTitle.value}已保存` : `${recordTitle.value}已创建`,
  );
  if (!saved) {
    await discardUploadedMaterials(uploadIds);
    return;
  }
  editorOpen.value = false;
  contractEditorAttachments.value = [];
}

async function quickRecruitment(row: HrRow, targetStage: string) {
  if (!row._access.writable.includes('stage')) return;
  if (targetStage === 'hired') {
    openOnboarding(row);
    return;
  }
  openRecruitmentTransition(row, targetStage);
}

function canQuickRecruitment(row: HrRow, targetStage: string) {
  if (!row._access.writable.includes('stage')) return false;
  if (targetStage === 'hired') return canCreateEmployee.value;
  const requiredFields = recruitmentTransitionFields(targetStage).filter(
    (field) => field.required,
  );
  return requiredFields.every((field) =>
    row._access.writable.includes(field.key),
  );
}

function openRecruitmentTransition(row: HrRow, targetStage: string) {
  transitionRow.value = row;
  transitionTarget.value = targetStage;
  transitionValues.value = {
    scheduledAt: targetStage === 'interviewing' ? String(row.scheduledAt || '') : '',
    interviewer: String(row.interviewer || ''),
    feedback: targetStage === 'interviewing' ? '' : '',
  };
  transitionOpen.value = true;
}

async function confirmRecruitmentTransition() {
  const row = transitionRow.value;
  const targetStage = transitionTarget.value;
  if (!row || !targetStage) return;
  const missing = transitionFields.value.filter(
    (field) =>
      field.required && String(transitionValues.value[field.key] ?? '').trim() === '',
  );
  if (missing.length) {
    ElMessage.warning(`请填写${missing[0]?.label}`);
    return;
  }
  const payload = Object.fromEntries([
    ...transitionFields.value.map((field) => [
      field.key,
      transitionValues.value[field.key] ?? '',
    ]),
    ['stage', targetStage],
  ]);
  const successMessage =
    targetStage === 'interviewing'
      ? `${row.name || '候选人'}已进入面试`
      : targetStage === 'offered'
        ? `${row.name || '候选人'}已通过面试`
        : `${row.name || '候选人'}已淘汰`;
  const confirmed = await mutate(
    () => hrApi.save('recruitment', row.id, payload),
    successMessage,
  );
  if (confirmed) transitionOpen.value = false;
}

function defaultEmployeeNo() {
  const numbers = employeeRows.value
    .map((employee) => /^EMP(\d+)$/.exec(String(employee.employeeNo || '')))
    .map((match) => (match ? Number(match[1]) : 0));
  const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
  return `EMP${String(next).padStart(4, '0')}`;
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function attachmentFileTypeLabel(file: File) {
  return file.type === 'application/pdf' ? 'PDF' : 'IMG';
}

function isOnboardingAttachmentCategoryMismatch(
  attachment: OnboardingPendingAttachment,
) {
  return (
    attachment.category === 'idPhoto' &&
    !attachment.file.type.startsWith('image/')
  );
}

function base64ToBlob(data: string, mimeType: string) {
  const binary = window.atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}

function previewContractAttachment(row: HrRow, attachment: HrAttachment) {
  if (!row.employeeId) { ElMessage.warning('该合同未关联员工，无法预览附件'); return; }
  openFilePreview(attachment.name, async () => fileBlob(await oaApi.attachment(row.employeeId, attachment.id)));
}
async function downloadContractAttachment(row: HrRow, attachment: HrAttachment) {
  if (!row.employeeId) {
    ElMessage.warning('该合同未关联员工，无法下载附件');
    return;
  }
  try {
    const payload = await oaApi.attachment(row.employeeId, attachment.id);
    downloadContractAttachmentBlob(payload.data, payload.mimeType, payload.name);
  } catch {
    ElMessage.error('下载合同附件失败，请稍后重试。');
  }
}

function downloadContractAttachmentBlob(data: string, mimeType: string, filename: string) {
  downloadBlob(base64ToBlob(data, mimeType), filename);
}

function downloadEditingAttachment(attachment: HrAttachment) {
  if (!editingRow.value) return;
  downloadContractAttachment(editingRow.value, attachment);
}

function attachmentCategoryLabel(category: string) {
  return onboardingAttachmentCategories[category] || category;
}

function isAttachmentCategoryLocked(index: number) {
  return (
    !!editingId.value &&
    index === 0 &&
    editingAttachments.value[0]?.category === 'contract'
  );
}

function attachmentCategoryOptions(index: number) {
  if (!editingId.value || index > 0) return onboardingAttachmentCategories;
  if (isAttachmentCategoryLocked(index)) return onboardingAttachmentCategories;
  return Object.fromEntries(
    Object.entries(onboardingAttachmentCategories).filter(
      ([category]) => category !== 'contract',
    ),
  );
}

function handleOnboardingAttachmentChange(file: { raw?: File }) {
  const selected = file.raw;
  if (!selected) return;
  const extension = selected.name.split('.').pop()?.toLowerCase() || '';
  if (
    !onboardingAttachmentMimeTypes.has(selected.type) ||
    !onboardingAttachmentExtensions.has(extension)
  ) {
    ElMessage.warning('入职资料仅支持 PDF、JPG、PNG 或 WEBP');
    return;
  }
  if (selected.size > maxOnboardingAttachmentSize) {
    ElMessage.warning('单个入职资料不能超过 50MB');
    return;
  }
  onboardingAttachments.value.push({ category: 'other', file: selected, contract: { contractStartDate: context.value?.today || '' } });
}

function ensureOnboardingContract(contract: Record<string, string>) {
  if (!contract.contractType) contract.contractType = defaultContractType();
  if (!contract.contractStartDate) contract.contractStartDate = context.value?.today || '';
}

function handleContractAttachmentChange(file: { raw?: File }) {
  const selected = file.raw;
  if (!selected) return;
  const extension = selected.name.split('.').pop()?.toLowerCase() || '';
  if (
    !onboardingAttachmentMimeTypes.has(selected.type) ||
    !onboardingAttachmentExtensions.has(extension)
  ) {
    ElMessage.warning('合同/证照资料仅支持 PDF、JPG、PNG 或 WEBP');
    return;
  }
  if (selected.size > maxOnboardingAttachmentSize) {
    ElMessage.warning('单个合同/证照资料不能超过 50MB');
    return;
  }
  const pending = {
    category: editingAttachments.value[0]?.category || 'contract', file: selected,
    contract: {
      name: selected.name,
      contractNo: '',
      contractType: defaultContractType(),
      startDate: context.value?.today || '',
      endDate: '',
      remindAt: '',
    },
  };
  contractEditorAttachments.value.push(pending);
}

function removeContractAttachment(index: number) {
  contractEditorAttachments.value.splice(index, 1);
  const first = contractEditorAttachments.value[0];
  if (editingId.value && index === 0 && first) first.category = editingAttachments.value[0]?.category || 'contract';
}

function removeOnboardingAttachment(index: number) {
  onboardingAttachments.value.splice(index, 1);
}


function openOnboarding(row: HrRow) {
  onboardingRow.value = row;
  onboardingValues.value = {
    employeeNo: defaultEmployeeNo(),
    position: String(row.position || ''),
    gradeId: '',
    joinDate: context.value?.today || '',
    status: 'probation',
    phone: String(row.phone || ''),
    email: String(row.email || ''),
    gender: '',
    birthDate: '',
    idNumber: '',
    education: '',
    residence: '',
    bankCard: '',
    emergencyContact: '',
    emergencyContactPhone: '',
    notes: '',
  };
  onboardingAttachments.value = [];
  onboardingOpen.value = true;
}

async function confirmOnboarding() {
  const row = onboardingRow.value;
  if (!row) return;
  const missing = onboardingFields.filter(
    (field) =>
      field.required && String(onboardingValues.value[field.key] ?? '').trim() === '',
  );
  if (missing.length) {
    ElMessage.warning(`请填写${missing[0]?.label}`);
    return;
  }
  const contractNumbers = new Set<string>();
  for (const attachment of onboardingAttachments.value) {
    if (attachment.category !== 'contract') continue;
    const missing = onboardingContractFields.find(
      (field) => field.required && !String(attachment.contract[field.key] ?? '').trim(),
    );
    if (missing) {
      ElMessage.warning(attachment.file.name + '：请填写' + missing.label);
      return;
    }
    const number = attachment.contract.contractNo!.trim();
    if (contractNumbers.has(number)) {
      ElMessage.warning('合同编号重复：' + number);
      return;
    }
    contractNumbers.add(number);
  }
  const mismatchedAttachment = onboardingAttachments.value.find(
    isOnboardingAttachmentCategoryMismatch,
  );
  if (mismatchedAttachment) {
    ElMessage.warning(
      `证件照请上传 JPG、PNG 或 WEBP 图片：${mismatchedAttachment.file.name}`,
    );
    return;
  }
  const payload = Object.fromEntries(
    onboardingFields.map((field) => [
      field.key,
      onboardingValues.value[field.key] ?? '',
    ]),
  );
  let attachments: Array<{
    category: string;
    name: string;
    mimeType: string;
    size: number;
    uploadId: string;
  }> = [];
  try {
    attachments = await Promise.all(
      onboardingAttachments.value.map(async ({ category, file, contract }) => ({
        ...(category === 'contract' ? { contract } : {}),
        category,
        name: file.name,
        mimeType: file.type,
        size: file.size,
        ...(await oaApi.uploadMaterial(file)),
      })),
    );
  } catch {
    ElMessage.error('读取入职资料失败，请重新选择文件');
    return;
  }
  const result = await mutate<HrOnboardingResult>(
    () =>
      hrApi.onboard(row.id, {
        ...payload,
        attachments,
      }),
    `${row.name || '候选人'}已入职，员工档案与职级薪资档案已创建`,
  );
  if (!result) return;
  onboardingOpen.value = false;
  onboardingAttachments.value = [];
  await ElMessageBox.alert(
    `登录账号：${result.username}\n初始密码：${result.initialPassword}\n\n请通知员工首次登录后修改密码。`,
    '登录账号已生成',
    { confirmButtonText: '知道了' },
  );
}

async function exportRows() {
  try {
    const exported = await hrApi.export(effectiveKind.value, {
      ...(props.kind === 'offboarding' ? { deptId: department.value, includeChildren: includeChildren.value } : {}),
      columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value,
      q: query.value,
      status: status.value,
    });
    const data = isContract.value ? attachmentTableRows(exported) : exported;
    const exportedColumns = Object.keys(fields.value).filter(
      (key) =>
        key !== 'ownerId' && data.some((row) => Object.hasOwn(row, key)),
    );
    const headers = exportedColumns.map(
      (key) => fields.value[key]?.label || key,
    );
    const excelRows = data.map((row) =>
      exportedColumns.map((key) => excelCellValue(row, key)),
    );
    if (isContract.value) {
      headers.push('附件名称', '资料类型', '上传时间');
      data.forEach((row, index) => excelRows[index]?.push(row.attachmentName || '', row.attachmentCategory ? attachmentCategoryLabel(row.attachmentCategory) : '', row.uploadedAt || ''));
    }
    downloadXlsx(config.value.title, pageTitle.value, headers, excelRows);
    ElMessage.success(`已导出 ${data.length} 条授权数据`);
  } catch {
    /* request client displays the error */
  }
}

onMounted(refresh);

function excelCellValue(row: HrRow, key: string): ExcelCellValue {
  if (!Object.hasOwn(row, key)) return null;
  const value = row[key];
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  if (
    fields.value[key]?.type === 'number' &&
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    return value;
  }
  return display(row, key);
}

const columnSort = ref('');
function onColumnSort(sort: ColumnSort | null) { columnSort.value = sort ? JSON.stringify(sort) : ''; page.value = 1; void refresh(); }
const listPageSize = useListPageSize();
const { department, departments: departmentOptions, includeChildren } = useDepartmentFilter(computed(() => context.value?.depts ?? []));
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ department, includeChildren, query, status });
</script>

<template>
  <RbacPage
    :title="pageTitle"
    :description="pageDescription"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions>
      <ElButton :icon="actionIcons.download" v-if="canExport" @click="exportRows">导出数据</ElButton>
      <ElButton :icon="actionIcons.add" v-if="canCreate" type="primary" @click="editRecord()">
        新增{{ recordTitle }}
      </ElButton>
    </template>

    <div v-if="isOrganization" v-loading="loading" class="organization-layout">
      <section class="organization-tree-panel">
        <header class="organization-tree-header">
          <span>部门结构</span>
          <ElTag
            class="organization-summary-tag"
            effect="dark"
            type="info"
          >
            {{ rows.length }} 个部门
          </ElTag>
        </header>
        <ElTree
          v-if="organizationTree.length"
          :data="organizationTree"
          :props="{ label: 'name', children: 'children' }"
          node-key="id"
          default-expand-all
          highlight-current
          :current-node-key="selectedOrganization?.id"
          @node-click="handleOrganizationNodeClick"
        >
          <template #default="{ data }">
            <div
              class="organization-node"
              :class="{ 'is-active': data.id === selectedOrganization?.id }"
            >
              <div class="organization-node-content">
                <div class="organization-node-title-row">
                  <ElTooltip
                    :content="`负责人：${data.manager || '—'}`"
                    placement="right"
                  >
                    <span class="organization-name">{{ data.name }}</span>
                  </ElTooltip>
                  <ElTag
                    class="organization-node-status"
                    :type="data.status === 'active' ? 'success' : 'info'"
                    effect="dark"
                    size="small"
                  >
                    {{ config.statusOptions[data.status] || data.status || '—' }}
                  </ElTag>
                </div>
              </div>
              <div class="organization-node-side">
                <span class="organization-count">
                  {{ organizationEmployeeCounts.get(data.id) || 0 }} 人
                </span>
                <ElButton :icon="actionIcons.edit"
                  v-if="data._access?.writable?.length"
                  link
                  type="primary"
                  size="small"
                  class="organization-node-edit"
                  @click.stop="editOrganizationFromTree(data)"
                >
                  编辑
                </ElButton>
              </div>
            </div>
          </template>
        </ElTree>
        <ElEmpty v-else description="当前范围内暂无记录" />
      </section>

      <section class="organization-detail-panel">
        <header class="organization-detail-header">
          <div>
            <h2>{{ selectedOrganization?.name || '请选择部门' }}</h2>
            <p>
              直属 {{ selectedDirectEmployeeCount }} 人 · 含下级
              {{ selectedEmployees.length }} 人
            </p>
          </div>
          <ElButton
            v-if="canAssignEmployees && selectedOrganization"
            type="primary"
            :disabled="!employeeRows.length"
            @click="openAssignment"
          >
            分配员工{{ unassignedEmployeeCount ? `（${unassignedEmployeeCount}）` : '' }}
          </ElButton>
        </header>

        <div class="organization-employees">
          <ElTable table-key="HrList-1"
            :data="selectedEmployees"
            border
            class="organization-employee-table"
            height="100%"
            size="small"
            stripe
          >
            <ElTableColumn
              prop="employeeNo"
              label="工号"
              width="110"
              sortable
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="name"
              label="姓名"
              width="120"
              sortable
              show-overflow-tooltip
            >
              <template #default="{ row }">
                <span class="organization-employee-name">
                  <span>{{ row.name }}</span>
                  <ElTooltip
                    v-if="row.name === selectedOrganization?.manager"
                    content="部门负责人"
                    placement="top"
                  >
                    <UserRoundPen class="organization-manager-icon" />
                  </ElTooltip>
                </span>
              </template>
            </ElTableColumn>
            <ElTableColumn
              prop="deptId"
              label="所属部门"
              min-width="160"
              sortable
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="position"
              label="岗位"
              min-width="170"
              sortable
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="joinDate"
              label="入职日期"
              width="120"
              sortable
              show-overflow-tooltip
            />
            <ElTableColumn
              label="在职状态"
              prop="status"
              min-width="112"
              sortable
              :sort-method="
                (rowA: OaRow, rowB: OaRow) =>
                  compareText(
                    statusLabels[rowA.status] || rowA.status,
                    statusLabels[rowB.status] || rowB.status,
                  )
              "
            >
              <template #default="{ row }">
                <span
                  class="organization-status-badge"
                  :class="`is-${row.status || 'default'}`"
                >
                  <span class="organization-status-dot"></span>
                  {{ statusLabels[row.status] || row.status || '—' }}
                </span>
              </template>
            </ElTableColumn>
            <ElTableColumn
              prop="phone"
              label="联系电话"
              min-width="150"
              sortable
              show-overflow-tooltip
            />
            <template #empty>
              <ElEmpty description="暂无员工" />
            </template>
          </ElTable>
        </div>
      </section>
    </div>
    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event" :page="page" :page-size="listPageSize" :remote-total="total" @update:page="page = $event" @update:page-size="listPageSize = $event" @page-change="refresh" @size-change="refresh" table-key="HrList-2" remote-sort @column-sort="onColumnSort"
      v-else
      :data="rows"
      v-loading="loading"
      border
      :row-key="(row: HrRow) => row._rowKey || row.id"
      size="small"
      stripe
 @filters-apply="applyFilterDraft(); search()" @filters-reset="query = ''; status = ''; department = ''; includeChildren = true; search(); resetFilterDraft()"
    >
<template #filter-prefix><DepartmentFilter data-filter-key="deptId" v-if="kind === 'offboarding'" v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren" :departments="departmentOptions"  />
<ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
          v-model="filterDraft.query"
          placeholder="搜索关键词"
          clearable
          style="width: 250px"
          @keyup.enter="applyFilterDraft(); search()"

        />
<ElSelect data-filter-key="status"
          v-model="filterDraft.status"
          :placeholder="isContract ? '全部合同状态（其他资料保留）' : '全部状态'"
          clearable
          style="width: 160px"

        >
          <ElOption
            v-for="(label, value) in config.statusOptions"
            :key="value"
            :label="label"
            :value="value"
          />
        </ElSelect></template>
      <ElTableColumn
        v-for="key in tableColumns"
        :key="key"
        :prop="key" :filter-departments="key === 'deptId' ? context?.depts || [] : undefined" :filter-options="key === 'position' ? [...new Set((context?.employeePositions || []).map(p => p.name))] : key === 'gradeId' ? (context?.employeeGrades || []).map(g => ({value:g.id,label:g.code + ' · ' + g.name + ' · ' + g.department})) : undefined" :filter-keys="key === 'contractInfo' ? ['name', 'attachmentName', ...contractInfoFields.map(field => field.key)] : [key]" :filter-kind="['position','gradeId'].includes(key) ? 'select' : fields[key]?.type" :sort-labels="key === 'attachmentCategory' ? onboardingAttachmentCategories : key === 'deptId' ? Object.fromEntries((context?.depts || []).map(d => [d.id,d.name])) : key === 'employeeId' ? Object.fromEntries(employeeRows.map(e => [e.id,e.name])) : fields[key]?.options"
        :label="fields[key]?.label || attachmentColumnLabels[key]"
        sortable="custom"
        :fixed="isContract && key === 'employeeId' ? 'left' : false"
        :min-width="key === 'contractInfo' ? 310 : key === 'attachmentName' ? 280 : key === 'uploadedAt' || fields[key]?.type === 'datetime' ? 185 : isContract && ['employeeId', 'attachmentCategory', 'contractType', 'status'].includes(key) ? 110 : 145"
        :show-overflow-tooltip="!['attachmentName', 'contractInfo'].includes(key)"
      >
        <template #default="{ row }">
          <template v-if="isContract && key === 'contractInfo'">
            <div
              v-if="row.attachmentCategory && row.attachmentCategory !== 'contract'"
              class="contract-info-cell"
            >
              <div class="contract-info-name">
                {{ row.attachmentName || row.name || '—' }}
              </div>
            </div>
            <div
              v-else-if="contractInfoFields.some((field) => row[field.key])"
              class="contract-info-cell"
            >
              <div v-if="row.name" class="contract-info-name">{{ display(row as HrRow, 'name') }}</div>
              <div v-for="field in contractInfoFields" :key="field.key" class="contract-info-line">
                <span class="contract-info-label">{{ field.label }}：</span>
                <span class="contract-info-value">{{ display(row as HrRow, field.key) }}</span>
                <ElTag
                  v-if="field.key === 'contractNo' && row.status && row._access.fields.status === 'full'"
                  size="small"
                  :type="row.status === 'active' ? 'success' : row.status === 'expiring' ? 'warning' : row.status === 'expired' ? 'danger' : 'info'"
                >
                  {{ display(row as HrRow, 'status') }}
                </ElTag>
              </div>
            </div>
            <span v-else class="muted">—</span>
          </template>
          <ContractAttachmentList
            v-else-if="isContract && key === 'attachmentName'"
            :attachment="row._attachments?.[0]"
            @download="downloadContractAttachment(row as HrRow, $event)" @preview="previewContractAttachment(row as HrRow, $event)"
          />
          <span v-else-if="isContract && key === 'attachmentCategory'">
            {{ row.attachmentCategory ? attachmentCategoryLabel(row.attachmentCategory) : '—' }}
          </span>
          <span v-else-if="isContract && key === 'uploadedAt'">
            {{ row.uploadedAt ? new Date(row.uploadedAt).toLocaleString('zh-CN', { hour12: false }) : '—' }}
          </span>
          <ElTag
            v-else-if="key === 'status' && row._access.fields.status === 'full'"
            size="small"
            :type="peopleOfficeStatusType(row.status)"
          >
            {{ display(row as HrRow, key) }}
          </ElTag>
          <span v-else>{{ display(row as HrRow, key) }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn label="操作" fixed="right" :width="isRecruitment ? 190 : 100">
        <template #default="{ row }">
          <ElButton :icon="actionIcons.edit"
            v-if="row._access.writable.length && !(isRecruitment && row.stage === 'hired') && !(kind === 'offboarding' && ['completed','cancelled'].includes(row.status))"
            link
            type="primary"
            @click="editRecord(row as HrRow)"
          >
            编辑
          </ElButton>
          <ElButton
            v-if="
              isRecruitment &&
              recruitmentNextStageMap[row.stage] &&
              canQuickRecruitment(row as HrRow, recruitmentNextStage(row as HrRow))
            "
            link
            type="primary"
            @click="quickRecruitment(row as HrRow, recruitmentNextStage(row as HrRow))"
          >
            {{ recruitmentNextActionLabel(row as HrRow) }}
          </ElButton>
          <span v-if="isRecruitment && row.stage === 'offered' && !canCreateEmployee" class="text-muted-foreground">待人事接手入职</span>
          <ElButton
            v-if="
              isRecruitment &&
              !['hired', 'rejected'].includes(row.stage) &&
              canQuickRecruitment(row as HrRow, 'rejected')
            "
            link
            type="danger"
            @click="quickRecruitment(row as HrRow, 'rejected')"
          >
            淘汰
          </ElButton>

        </template>
      </ElTableColumn>
      <template #empty>
        <ElEmpty description="当前范围内暂无记录" />
      </template>
    </ListTable>

    <template #dialogs>
      <ElDialog
        v-model="transitionOpen"
        :title="transitionTitle"
        width="min(580px, 94vw)"
        top="10vh"
        class="recruitment-transition-dialog"
      >
        <ElForm label-position="top">
          <ElFormItem
            v-for="field in transitionFields"
            :key="field.key"
            :label="field.label"
            :required="field.required"
          >
            <ElDatePicker
              v-if="field.type === 'datetime'"
              v-model="transitionValues[field.key]"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm:ssZ"
              style="width: 100%"
            />
            <ElSelect
              v-else-if="field.type === 'select'"
              v-model="transitionValues[field.key]"
              filterable
              allow-create
              default-first-option
              style="width: 100%"
            >
              <ElOption
                v-for="option in recruitmentInterviewerOptions"
                :key="option.key"
                :label="option.label"
                :value="option.value"
              />
            </ElSelect>
            <ElInput
              v-else
              v-model="transitionValues[field.key]"
              type="textarea"
              :maxlength="2000"
              :rows="4"
              show-word-limit
            />
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton @click="transitionOpen = false">取消</ElButton>
          <ElButton
            :type="transitionTarget === 'rejected' ? 'danger' : 'primary'"
            :loading="saving"
            @click="confirmRecruitmentTransition"
          >
            {{ transitionConfirmLabel }}
          </ElButton>
        </template>
      </ElDialog>
      <ElDialog
        v-model="onboardingOpen"
        :title="`确认入职：${onboardingRow?.name || '候选人'}`"
        width="min(960px, 94vw)"
        top="4vh"
        class="onboarding-editor-dialog"
      >
        <ElForm label-position="top">
          <ElFormItem
            v-for="field in onboardingFields"
            :key="field.key"
            :label="field.label"
            :required="field.required"
            :class="{ 'is-wide': field.wide }"
          >
            <EmployeeGradeSelect v-if="field.key==='gradeId'" v-model="onboardingValues.gradeId" :grades="context?.employeeGrades||[]" :dept-id="context?.depts.find(d=>d.id===onboardingRow?.deptId||d.name===onboardingRow?.deptId)?.id" :position="onboardingValues.position" :join-date="onboardingValues.joinDate" :disabled="saving" :can-preview="!!context?.create.oa_payroll?.allowed" />
            <ElSelect
              v-else-if="field.type === 'select'"
              v-model="onboardingValues[field.key]"
              filterable
            >
              <ElOption
                v-for="(label, value) in field.options"
                :key="value"
                :label="label"
                :value="value"
              />
            </ElSelect>
            <ElDatePicker
              v-else-if="field.type === 'date'"
              v-model="onboardingValues[field.key]"
              type="date"
              value-format="YYYY-MM-DD"
              style="width: 100%"
            />
            <ElInput
              v-else
              v-model="onboardingValues[field.key]"
              :type="field.type === 'textarea' ? 'textarea' : 'text'"
              :maxlength="field.key === 'notes' ? 2000 : 200"
              :rows="2"
            />
          </ElFormItem>
          <ElFormItem label="入职资料（合同、证件照等）" class="is-full">
            <div class="onboarding-attachments">
              <ElUpload
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                multiple
                :auto-upload="false"
                :show-file-list="false"
                :on-change="handleOnboardingAttachmentChange"
              >
                <ElButton>选择资料文件</ElButton>
              </ElUpload>
              <div v-if="onboardingAttachments.length" class="onboarding-attachment-list">
                <div
                  v-for="(attachment, index) in onboardingAttachments"
                  :key="attachment.file.name + '-' + attachment.file.size + '-' + index"
                  class="onboarding-attachment-item"
                >
                  <span class="onboarding-attachment-type">
                    {{ attachmentFileTypeLabel(attachment.file) }}
                  </span>
                  <ElSelect
                    v-model="attachment.category"
                    size="small"
                    @change="ensureOnboardingContract(attachment.contract)"
                    class="onboarding-attachment-category"
                  >
                    <ElOption
                      v-for="(label, value) in onboardingAttachmentCategories"
                      :key="value"
                      :label="label"
                      :value="value"
                    />
                  </ElSelect>
                  <div class="onboarding-attachment-info">
                    <span
                      class="onboarding-attachment-name"
                      :title="attachment.file.name"
                    >
                      {{ attachment.file.name }}
                    </span>
                    <span class="onboarding-attachment-size">
                      {{ formatFileSize(attachment.file.size) }}
                    </span>
                  </div>
                  <ElButton
                    link
                    type="danger"
                    @click="removeOnboardingAttachment(index)"
                  >
                    移除
                  </ElButton>
                  <div v-if="attachment.category === 'contract'" class="attachment-contract-fields">
                    <ElFormItem
                      v-for="field in onboardingContractFields"
                      :key="field.key"
                      :label="field.label"
                      :required="field.required"
                      :class="{ 'is-wide': field.wide }"
                    >
                      <ElSelect
                        v-if="field.type === 'select'"
                        v-model="attachment.contract[field.key]"
                        filterable
                      >
                        <ElOption
                          v-for="(label, value) in fieldSelectOptions(field.key, field)"
                          :key="value"
                          :label="label"
                          :value="value"
                        />
                      </ElSelect>
                      <ElDatePicker
                        v-else-if="field.type === 'date'"
                        v-model="attachment.contract[field.key]"
                        type="date"
                        value-format="YYYY-MM-DD"
                        style="width: 100%"
                      />
                      <ElInput
                        v-else
                        v-model="attachment.contract[field.key]"
                        :maxlength="200"
                      />
                    </ElFormItem>
                  </div>
                </div>
              </div>
              <div class="onboarding-attachment-tip">
                支持 PDF、JPG、PNG、WEBP；单个文件不超过 50MB，不限制总大小和文件数量。每个合同文件单独填写信息，提交后分别生成合同档案。
              </div>
            </div>
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton @click="onboardingOpen = false">取消</ElButton>
          <ElButton type="primary" :loading="saving" @click="confirmOnboarding">
            确认入职
          </ElButton>
        </template>
      </ElDialog>
      <ElDialog
        v-model="editorOpen"
        :title="editingId ? `编辑${recordTitle}` : `新增${recordTitle}`"
        :width="editorDialogWidth"
        top="6vh"
        :class="editorDialogClass" :show-close="!saving" :close-on-press-escape="!saving"
      >
        <ElForm label-position="top" :class="{ 'people-office-form': !isRecruitment }">
          <ElFormItem
            v-for="[key, field] in editorFormFields"
            :key="key"
            :label="isContract && key === 'name' && editingRow?.attachmentCategory && editingRow.attachmentCategory !== 'contract' ? '资料名称' : field.label"
            :required="field.required"
            :class="{ 'is-wide': field.type === 'textarea' }"
          >
            <ElSelect v-if="kind === 'offboarding' && key === 'name'" :model-value="offboardingEmployeeId" :disabled="!!editingId" filterable placeholder="选择离职员工" @update:model-value="selectOffboardingEmployee">
              <ElOption v-for="employee in employeeRows.filter(e => e.status !== 'left')" :key="employee.id" :value="employee.id" :label="`${employee.name} · ${employee.employeeNo}`" />
            </ElSelect>
            <ElSelect v-else-if="field.type === 'select'" v-model="values[key]">
              <ElOption
                v-for="(label, value) in fieldSelectOptions(key, field)"
                :key="value"
                :label="label"
                :value="value"
              />
            </ElSelect>
            <ElSelect
              v-else-if="isContract && key === 'employeeId'"
              v-model="values[key]"
              :disabled="!!editingId"
              filterable
              placeholder="选择员工"
              style="width: 100%"
            >
              <ElOption
                v-for="employee in contractEmployeeOptions"
                :key="employee.key"
                :label="employee.label"
                :value="employee.value"
              />
            </ElSelect>
            <ElTreeSelect
              v-else-if="isOrganization && key === 'parentId'"
              v-model="values[key]"
              :data="organizationParentTree"
              :props="{
                label: 'label',
                children: 'children',
                disabled: 'disabled',
              }"
              node-key="value"
              check-strictly
              default-expand-all
              filterable
              placeholder="选择上级部门"
              style="width: 100%"
            />
            <ElTreeSelect
              v-else-if="isRecruitment && key === 'deptId'"
              v-model="values[key]"
              :data="recruitmentDepartmentTree"
              :props="{ label: 'name', children: 'children' }"
              node-key="name"
              check-strictly
              default-expand-all
              filterable
              placeholder="选择所属部门"
              style="width: 100%"
            />
            <ElSelect
              v-else-if="isRecruitment && key === 'position'"
              v-model="values[key]"
              filterable
              allow-create
              default-first-option
              placeholder="选择或输入岗位"
              style="width: 100%"
            >
              <ElOption
                v-for="position in recruitmentPositionOptions"
                :key="position"
                :label="position"
                :value="position"
              />
            </ElSelect>
            <ElSelect
              v-else-if="isRecruitment && key === 'interviewer'"
              v-model="values[key]"
              filterable
              allow-create
              default-first-option
              clearable
              placeholder="选择或输入面试官"
              style="width: 100%"
            >
              <ElOption
                v-for="interviewer in recruitmentInterviewerOptions"
                :key="interviewer.key"
                :label="interviewer.label"
                :value="interviewer.value"
              />
            </ElSelect>
            <ElSelect
              v-else-if="isOrganization && key === 'manager'"
              v-model="values[key]"
              filterable
              placeholder="选择负责人"
              style="width: 100%"
            >
              <ElOption
                v-for="option in organizationManagerOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </ElSelect>
            <ElInputNumber
              v-else-if="field.type === 'number'"
              v-model="values[key]"
              :min="0"
              :precision="2"
              style="width: 100%"
            />
            <ElDatePicker
              v-else-if="field.type === 'date'"
              v-model="values[key]"
              type="date"
              value-format="YYYY-MM-DD"
              style="width: 100%"
            />
            <ElDatePicker
              v-else-if="field.type === 'datetime'"
              v-model="values[key]"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm:ssZ"
              style="width: 100%"
            />
            <ElInput
              v-else
              v-model="values[key]"
              :type="field.type === 'textarea' ? 'textarea' : 'text'"
              :autosize="
                field.type === 'textarea'
                  ? isRecruitment
                    ? { minRows: 2, maxRows: 4 }
                    : { minRows: 3, maxRows: 5 }
                  : undefined
              "
              :maxlength="field.type === 'textarea' ? 2000 : 200"
              show-word-limit
            />
          </ElFormItem>
          <ElFormItem v-if="isContract" label="合同/证书/证件照资料" class="is-full">
            <div class="onboarding-attachments">
              <div v-if="editingAttachments.length" class="existing-attachments">
                <div class="attachment-section-title">
                  已上传资料（{{ editingAttachments.length }}）
                </div>
                <div class="existing-attachment-list">
                  <div
                    v-for="attachment in editingAttachments"
                    :key="attachment.id"
                    class="existing-attachment-item"
                  >
                    <ElTag size="small">
                      {{ attachmentCategoryLabel(attachment.category) }}
                    </ElTag>
                    <span class="existing-attachment-name" :title="attachment.name">
                      {{ attachment.name }}
                    </span>
                    <span class="existing-attachment-size">
                      {{ formatFileSize(attachment.size) }}
                    </span>
                    <FilePreviewButton :name="attachment.name" @preview="editingRow && previewContractAttachment(editingRow, attachment)" />
                    <ElButton
                      link
                      type="primary"
                      @click="downloadEditingAttachment(attachment)"
                    >
                      下载
                    </ElButton>
                  </div>
                </div>
              </div>
              <span v-else class="muted">暂无已上传资料</span>
              <div class="attachment-replace-row">
                <span
                  v-if="editingId && editingAttachments.length"
                  class="attachment-replace-label"
                >
                  更换为
                </span>
                <ElUpload
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  multiple
                  :auto-upload="false"
                  :show-file-list="false"
                  :on-change="handleContractAttachmentChange"
                >
                  <ElButton>选择文件</ElButton>
                </ElUpload>
              </div>
              <div
                v-if="contractEditorAttachments.length"
                class="onboarding-attachment-list"
              >
                <div
                  v-for="(attachment, index) in contractEditorAttachments"
                  :key="attachment.file.name + '-' + attachment.file.size + '-' + index"
                  class="onboarding-attachment-item"
                >
                  <span class="onboarding-attachment-type">
                    {{ attachmentFileTypeLabel(attachment.file) }}
                  </span>
                  <ElSelect
                    v-model="attachment.category"
                    :disabled="isAttachmentCategoryLocked(index)"
                    class="onboarding-attachment-category"
                  >
                    <ElOption
                      v-for="(label, category) in attachmentCategoryOptions(index)"
                      :key="category"
                      :label="label"
                      :value="category"
                    />
                  </ElSelect>
                  <div class="onboarding-attachment-info">
                    <span
                      class="onboarding-attachment-name"
                      :title="attachment.file.name"
                    >
                      {{ attachment.file.name }}
                    </span>
                    <span class="onboarding-attachment-size">
                      {{ formatFileSize(attachment.file.size) }}
                    </span>
                  </div>
                  <ElButton
                    link
                    type="danger"
                    @click="removeContractAttachment(index)"
                  >
                    移除
                  </ElButton>
                  <div v-if="(!editingId || index > 0) && attachment.category === 'contract'" class="attachment-contract-fields">
                    <ElFormItem
                      v-for="[key, field] in contractEntryFields"
                      :key="key"
                      :label="field.label"
                      :required="field.required"
                    >
                      <ElDatePicker v-if="field.type === 'date'" v-model="attachment.contract[key]" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
                      <ElSelect v-else-if="field.type === 'select'" v-model="attachment.contract[key]" style="width: 100%">
                        <ElOption v-for="(label, value) in fieldSelectOptions(key, field)" :key="value" :label="label" :value="value" />
                      </ElSelect>
                      <ElInput v-else v-model="attachment.contract[key]" :maxlength="200" />
                    </ElFormItem>
                  </div>
                </div>
              </div>
            </div>
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton :disabled="saving" @click="editorOpen = false">取消</ElButton>
          <ElButton :icon="actionIcons.save" type="primary" :loading="saving" @click="saveRecord">
            保存
          </ElButton>
        </template>
      </ElDialog>

      <ElDialog
        v-model="assignmentOpen"
        title="分配员工"
        width="min(880px, 94vw)"
        top="4vh"
        class="organization-assignment-dialog"
      >
        <div class="organization-assignment">
          <div class="organization-assignment-summary">
            <span class="organization-assignment-count">
              未分配 {{ unassignedEmployeeCount }} 人
            </span>
            <div class="organization-assignment-target">
              <span>目标部门</span>
              <ElTreeSelect
                v-model="assignmentDepartment"
                :data="assignmentDepartmentTree"
                :props="{
                  label: 'label',
                  children: 'children',
                  disabled: 'disabled',
                }"
                node-key="value"
                check-strictly
                filterable
                clearable
                default-expand-all
                placeholder="选择目标部门"
              />
            </div>
          </div>
          <div class="organization-transfer-layout">
            <section class="organization-transfer-panel">
              <header class="organization-transfer-header">
                <span>待分配员工</span>
                <span>{{ assignmentAvailableOptions.length }} 人</span>
              </header>
              <div class="organization-transfer-search">
                <ElInput
                  v-model="assignmentLeftSearch"
                  clearable
                  size="small"
                  placeholder="搜索工号 / 姓名 / 部门 / 岗位 / 电话 / 邮箱"
                />
              </div>
              <div
                class="organization-transfer-filters"
                role="group"
                aria-label="待分配员工状态筛选"
              >
                <button
                  type="button"
                  class="organization-transfer-filter"
                  :class="{ 'is-active': assignmentLeftFilter === 'all' }"
                  :aria-pressed="assignmentLeftFilter === 'all'"
                  @click="assignmentLeftFilter = 'all'"
                >
                  全部 {{ assignmentLeftFilterCounts.all }}
                </button>
                <button
                  type="button"
                  class="organization-transfer-filter is-unassigned"
                  :class="{ 'is-active': assignmentLeftFilter === 'unassigned' }"
                  :aria-pressed="assignmentLeftFilter === 'unassigned'"
                  @click="assignmentLeftFilter = 'unassigned'"
                >
                  未分配 {{ assignmentLeftFilterCounts.unassigned }}
                </button>
                <button
                  type="button"
                  class="organization-transfer-filter is-assigned"
                  :class="{ 'is-active': assignmentLeftFilter === 'assigned' }"
                  :aria-pressed="assignmentLeftFilter === 'assigned'"
                  @click="assignmentLeftFilter = 'assigned'"
                >
                  已分配 {{ assignmentLeftFilterCounts.assigned }}
                </button>
              </div>
              <div
                v-if="assignmentAvailableOptions.length"
                class="organization-transfer-list"
              >
                <button
                  v-for="option in assignmentAvailableOptions"
                  :key="option.key"
                  type="button"
                  class="organization-transfer-item"
                  title="点击加入右侧"
                  @click="moveAssignmentOption(option)"
                >
                  <span class="organization-transfer-option">
                    <span class="organization-transfer-name">
                      {{ option.label }}
                    </span>
                    <span
                      class="organization-transfer-dept"
                      :class="{ 'is-unassigned': !option.employee.deptId }"
                    >
                      {{ option.employee.deptId || '未分配' }}
                    </span>
                  </span>
                </button>
              </div>
              <div
                v-if="!assignmentAvailableOptions.length"
                class="organization-transfer-empty"
              >
                <ElEmpty
                  :description="assignmentLeftEmptyDescription"
                  :image-size="60"
                />
                <div class="organization-transfer-empty-actions">
                  <ElButton
                    v-if="assignmentLeftSelectedMatches > 0"
                    link
                    type="primary"
                    size="small"
                    @click="findAssignmentInTarget"
                  >
                    在已选中查找
                  </ElButton>
                  <ElButton
                    v-if="
                      assignmentLeftSearch ||
                      assignmentLeftFilter !== 'all'
                    "
                    link
                    size="small"
                    @click="resetAssignmentLeftFilters"
                  >
                    清除搜索和筛选
                  </ElButton>
                </div>
                <p
                  v-if="assignmentLeftCurrentDepartmentMatches > 0"
                  class="organization-transfer-empty-note"
                >
                  {{ assignmentLeftCurrentDepartmentMatches }} 人已在目标部门
                </p>
              </div>
            </section>

            <section class="organization-transfer-panel is-target">
              <header class="organization-transfer-header">
                <span>分配到「{{ assignmentDepartment || '目标部门' }}」</span>
                <span>{{ assignmentTargetOptions.length }} 人</span>
              </header>
              <div class="organization-transfer-search">
                <ElInput
                  v-model="assignmentRightSearch"
                  clearable
                  size="small"
                  placeholder="搜索工号 / 姓名 / 部门 / 岗位 / 电话 / 邮箱"
                />
              </div>
              <div
                class="organization-transfer-filters"
                role="group"
                aria-label="已选员工状态筛选"
              >
                <button
                  type="button"
                  class="organization-transfer-filter"
                  :class="{ 'is-active': assignmentRightFilter === 'all' }"
                  :aria-pressed="assignmentRightFilter === 'all'"
                  @click="assignmentRightFilter = 'all'"
                >
                  全部 {{ assignmentRightFilterCounts.all }}
                </button>
                <button
                  type="button"
                  class="organization-transfer-filter is-unassigned"
                  :class="{ 'is-active': assignmentRightFilter === 'unassigned' }"
                  :aria-pressed="assignmentRightFilter === 'unassigned'"
                  @click="assignmentRightFilter = 'unassigned'"
                >
                  未分配 {{ assignmentRightFilterCounts.unassigned }}
                </button>
                <button
                  type="button"
                  class="organization-transfer-filter is-assigned"
                  :class="{ 'is-active': assignmentRightFilter === 'assigned' }"
                  :aria-pressed="assignmentRightFilter === 'assigned'"
                  @click="assignmentRightFilter = 'assigned'"
                >
                  已分配 {{ assignmentRightFilterCounts.assigned }}
                </button>
              </div>
              <div
                v-if="assignmentTargetOptions.length"
                class="organization-transfer-list"
              >
                <button
                  v-for="option in assignmentTargetOptions"
                  :key="option.key"
                  type="button"
                  class="organization-transfer-item"
                  title="点击移回左侧"
                  @click="moveAssignmentOption(option)"
                >
                  <span class="organization-transfer-option">
                    <span class="organization-transfer-name">
                      {{ option.label }}
                    </span>
                    <span
                      class="organization-transfer-dept"
                      :class="{ 'is-unassigned': !option.employee.deptId }"
                    >
                      {{ option.employee.deptId || '未分配' }}
                    </span>
                  </span>
                </button>
              </div>
              <div
                v-if="!assignmentTargetOptions.length"
                class="organization-transfer-empty"
              >
                <ElEmpty
                  :description="assignmentRightEmptyDescription"
                  :image-size="60"
                />
                <div
                  v-if="
                    assignmentRightSearch ||
                    assignmentRightFilter !== 'all'
                  "
                  class="organization-transfer-empty-actions"
                >
                  <ElButton
                    link
                    size="small"
                    @click="resetAssignmentRightFilters"
                  >
                    清除搜索和筛选
                  </ElButton>
                </div>
              </div>
            </section>
          </div>
          <p class="organization-assignment-tip">
            左侧为待分配员工，右侧为将要分配到当前部门的员工；已有部门的员工保存前会再次确认。
          </p>
        </div>
        <template #footer>
          <span class="organization-assignment-selected">
            已选 {{ assignmentEmployeeIds.length }} 人
          </span>
          <ElButton @click="assignmentOpen = false">取消</ElButton>
          <ElButton type="primary" :loading="saving" @click="saveAssignment">
            分配
          </ElButton>
        </template>
      </ElDialog>
    </template>
  </RbacPage>
</template>

<style scoped>
.contract-info-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 0;
  line-height: 20px;
}

.contract-info-name {
  margin-bottom: 3px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.contract-info-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px;
}

.contract-info-label {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}

.contract-info-value {
  min-width: 0;
  overflow-wrap: anywhere;
}

.organization-layout {
  display: grid;
  grid-template-columns: minmax(280px, 320px) 1fr;
  gap: 12px;
  align-items: stretch;
}

.organization-tree-panel,
.organization-detail-panel {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color);
}

.organization-detail-panel {
  display: flex;
  flex-direction: column;
  min-height: 720px;
}

.organization-tree-header,
.organization-detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.organization-tree-header {
  justify-content: space-between;
}

.organization-tree-header > span {
  font-weight: 650;
}

.organization-node {
  display: flex;
  flex: 1;
  width: 100%;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 4px 6px;
  border-radius: 4px;
  font-size: 13px;
}

.organization-node.is-active {
  background: var(--el-color-primary-light-9);
}

.organization-node-edit {
  flex-shrink: 0;
}

.organization-node-content {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.organization-node-title-row {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.organization-node-side {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
}

.organization-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}

.organization-node-status {
  flex-shrink: 0;
  border-radius: 999px;
  font-weight: 650;
}

.organization-detail-header h2 {
  margin: 0 0 3px;
  font-size: 18px;
  font-weight: 650;
}

.organization-detail-header p {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.organization-count {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--el-fill-color);
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 16px;
  white-space: nowrap;
}

.organization-summary-tag {
  border-radius: 999px;
  font-weight: 650;
  letter-spacing: 0.5px;
}

.organization-status-badge {
  --status-color: var(--el-text-color-secondary);
  --status-bg: var(--el-fill-color);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 74px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--status-bg);
  color: var(--status-color);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
}

.organization-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--status-color);
}

.organization-status-badge.is-active {
  --status-color: var(--el-color-success);
  --status-bg: var(--el-color-success-light-9);
}

.organization-status-badge.is-probation {
  --status-color: var(--el-color-warning);
  --status-bg: var(--el-color-warning-light-9);
}

.organization-status-badge.is-left {
  --status-color: var(--el-text-color-secondary);
  --status-bg: var(--el-fill-color);
}

.organization-employee-name {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.organization-manager-icon {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  color: var(--el-color-primary);
}

:global(.organization-assignment-dialog) {
  --el-dialog-margin-top: 4vh;
  margin-bottom: 0;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
}

:global(.organization-assignment-dialog .el-dialog__body) {
  height: min(calc(92vh - 150px), 560px);
  min-height: 0;
  overflow: hidden;
}

:global(.organization-assignment-dialog .el-dialog__footer) {
  flex-shrink: 0;
}

.organization-assignment {
  display: flex;
  flex-direction: column;
  gap: 14px;
  height: 100%;
  min-height: 0;
}

.organization-assignment-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.organization-assignment-count {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.organization-assignment-target {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 260px;
}

.organization-assignment-target > span {
  color: var(--el-color-primary);
  font-size: 12px;
  font-weight: 600;
}

.organization-assignment-target > :deep(.el-select) {
  width: 220px;
}

.organization-transfer-layout {
  display: grid;
  grid-template-columns: minmax(300px, 1fr) minmax(300px, 1fr);
  gap: 14px;
  align-items: stretch;
  flex: 1;
  min-height: 0;
}

.organization-transfer-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  flex: 1;
  overflow: hidden;
  padding: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color);
}

.organization-transfer-panel.is-target {
  border-color: var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
}

.organization-transfer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 650;
}

.organization-transfer-header span:last-child {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 500;
}

.organization-transfer-search {
  margin-bottom: 8px;
}

.organization-transfer-filters {
  display: flex;
  flex-shrink: 0;
  gap: 6px;
  margin-bottom: 8px;
}

.organization-transfer-filter {
  flex: 1;
  min-width: 0;
  height: 24px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 999px;
  padding: 0 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  cursor: pointer;
  background: var(--el-bg-color);
  transition:
    border-color 0.2s ease,
    color 0.2s ease,
    background-color 0.2s ease;
}

.organization-transfer-filter:hover {
  border-color: var(--el-color-primary-light-5);
  color: var(--el-color-primary);
}

.organization-transfer-filter.is-active {
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.organization-transfer-filter.is-unassigned.is-active {
  border-color: var(--el-color-warning);
  color: var(--el-color-warning);
  background: var(--el-color-warning-light-9);
}

.organization-transfer-filter.is-assigned.is-active {
  border-color: var(--el-color-success);
  color: var(--el-color-success);
  background: var(--el-color-success-light-9);
}

.organization-transfer-list {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding-right: 2px;
}

.organization-transfer-item {
  display: flex;
  align-items: center;
  height: 36px;
  margin-right: 0;
  border: 1px solid transparent;
  padding: 0 8px;
  width: 100%;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  border-radius: 6px;
  background: var(--el-bg-color);
  transition: background-color 0.2s ease;
}

.organization-transfer-item:hover {
  background: var(--el-fill-color-light);
}

.organization-transfer-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.organization-transfer-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}

.organization-transfer-dept {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.organization-transfer-dept.is-unassigned {
  color: var(--el-color-warning);
  font-weight: 600;
}

.organization-transfer-empty {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.organization-transfer-empty :deep(.el-empty) {
  padding: 0;
}

.organization-transfer-empty-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 4px;
}

.organization-transfer-empty-note {
  margin: 2px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.organization-assignment-tip {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

:global(.organization-editor-dialog) {
  --el-dialog-margin-top: 4vh;
  display: flex;
  flex-direction: column;
  max-height: 92vh;
  margin-bottom: 0;
}

:global(.organization-editor-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

:global(.organization-editor-dialog .el-dialog__footer) {
  flex-shrink: 0;
}

:global(.organization-editor-dialog .el-form) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 16px;
}

:global(.contract-editor-dialog) {
  display: flex;
  flex-direction: column;
  max-height: 88vh;
  margin-bottom: 0;
}

:global(.contract-editor-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: 12px 20px 2px;
}

:global(.contract-editor-dialog .el-dialog__footer) {
  flex-shrink: 0;
  padding: 8px 20px 14px;
}

:global(.contract-editor-dialog .el-form) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 14px;
}

:global(.contract-editor-dialog .el-form-item) {
  margin-bottom: 10px;
}

:global(.contract-editor-dialog .el-form-item__label) {
  margin-bottom: 4px;
}

:global(.contract-editor-dialog .el-form-item.is-wide) {
  grid-column: 1 / -1;
}

:global(.contract-editor-dialog .el-form-item.is-full) {
  grid-column: 1 / -1;
}

:global(.organization-editor-dialog .el-form-item.is-wide) {
  grid-column: 1 / -1;
}

@media (max-width: 640px) {
  :global(.organization-editor-dialog .el-form) {
    grid-template-columns: minmax(0, 1fr);
  }
}

:global(.recruitment-editor-dialog) {
  --el-dialog-margin-top: 6vh;
  display: flex;
  flex-direction: column;
  max-height: 88vh;
  margin-bottom: 0;
}

:global(.recruitment-editor-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: 12px 20px 2px;
}

:global(.recruitment-editor-dialog .el-dialog__footer) {
  flex-shrink: 0;
  padding: 8px 20px 14px;
}

:global(.recruitment-editor-dialog .el-form) {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  column-gap: 14px;
}

:global(.recruitment-editor-dialog .el-form-item) {
  margin-bottom: 10px;
}

:global(.recruitment-editor-dialog .el-form-item__label) {
  margin-bottom: 4px;
}

:global(.recruitment-editor-dialog .el-form-item.is-wide) {
  grid-column: 1 / -1;
}

:global(.recruitment-transition-dialog) {
  --el-dialog-margin-top: 12vh;
  display: flex;
  flex-direction: column;
  max-height: 78vh;
  margin-bottom: 0;
}

:global(.recruitment-transition-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

:global(.recruitment-transition-dialog .el-dialog__footer) {
  flex-shrink: 0;
}

:global(.recruitment-transition-dialog .el-textarea__inner) {
  resize: vertical;
}

:global(.onboarding-editor-dialog) {
  --el-dialog-margin-top: 5vh;
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  margin-bottom: 0;
}

:global(.onboarding-editor-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: 12px 20px 2px;
}

:global(.onboarding-editor-dialog .el-dialog__footer) {
  flex-shrink: 0;
  padding: 8px 20px 14px;
}

:global(.onboarding-editor-dialog .el-form) {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  column-gap: 14px;
}

:global(.onboarding-editor-dialog .el-form-item) {
  margin-bottom: 10px;
}

:global(.onboarding-editor-dialog .el-form-item__label) {
  margin-bottom: 4px;
}

:global(.onboarding-editor-dialog .el-form-item.is-wide) {
  grid-column: span 2 / span 2;
}

:global(.onboarding-editor-dialog .el-form-item.is-full) {
  grid-column: 1 / -1;
}

:global(.onboarding-attachments) {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 8px;
}

:global(.attachment-replace-row) {
  display: flex;
  align-items: center;
  gap: 8px;
}

:global(.attachment-replace-label) {
  color: var(--el-text-color-regular);
  font-size: 13px;
}

:global(.existing-attachments) {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 6px;
}

:global(.attachment-section-title) {
  color: var(--el-text-color-regular);
  font-size: 13px;
  font-weight: 600;
}

:global(.existing-attachment-list) {
  display: flex;
  width: 100%;
  max-height: 168px;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

:global(.existing-attachment-item) {
  display: grid;
  align-items: center;
  min-width: 0;
  grid-template-columns: 96px minmax(0, 1fr) 72px auto;
  gap: 8px;
  min-height: 34px;
  padding: 3px 8px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  background: var(--el-fill-color-extra-light);
}

:global(.existing-attachment-name) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}

:global(.existing-attachment-size) {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  text-align: right;
}

:global(.onboarding-attachment-list) {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 4px;
}

:global(.onboarding-attachment-item) {
  display: grid;
  align-items: center;
  min-width: 0;
  grid-template-columns: 36px 112px minmax(0, 1fr) auto;
  grid-template-areas: "type category info remove";
  gap: 8px;
  min-height: 36px;
  padding: 3px 8px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  background: var(--el-fill-color-extra-light);
}

:global(.onboarding-attachment-item > :nth-child(1)) {
  grid-area: type;
}

:global(.onboarding-attachment-item > :nth-child(2)) {
  grid-area: category;
}

:global(.onboarding-attachment-item > :nth-child(3)) {
  grid-area: info;
}

:global(.onboarding-attachment-item > :nth-child(4)) {
  grid-area: remove;
}

:global(.attachment-contract-fields) {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--el-border-color-lighter);
}

:global(.onboarding-attachment-type) {
  display: inline-flex;
  width: 36px;
  height: 22px;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}

:global(.onboarding-attachment-category) {
  width: 112px;
}

:global(.onboarding-attachment-info) {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}

:global(.onboarding-attachment-name) {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}

:global(.onboarding-attachment-size) {
  flex: 0 0 64px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  text-align: right;
}

:global(.onboarding-attachment-tip) {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}



@media (max-width: 900px) {
  :global(.onboarding-editor-dialog .el-form) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  :global(.onboarding-editor-dialog .el-form),
  :global(.onboarding-editor-dialog .el-form-item.is-wide) {
    grid-template-columns: minmax(0, 1fr);
    grid-column: auto;
  }

  :global(.onboarding-attachment-item) {
    grid-template-columns: 36px minmax(0, 1fr) auto;
    grid-template-areas:
      "type category remove"
      "info info info";
  }
}

@media (max-width: 1100px) {
  :global(.recruitment-editor-dialog .el-form) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  :global(.recruitment-editor-dialog .el-form) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.organization-assignment-selected {
  margin-right: auto;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.organization-employees {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
}

.organization-employee-table {
  flex: 1;
}

@media (max-width: 1100px) {
  .organization-layout {
    grid-template-columns: 1fr;
  }
}
</style>
