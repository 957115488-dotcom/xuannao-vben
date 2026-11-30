import type { RequestClientConfig } from '@vben/request';

import { requestClient } from '#/api/request';
import { hrActionKeys, hrFieldLabels, hrTypeLabels } from './hr';

const baseOaFieldLabels: Record<string, Record<string, string>> = {
  oa_employee: {
    name: '姓名',
    deptId: '部门',
    ownerId: '关联账号',
    employeeNo: '工号',
    position: '岗位',
    gradeId: '职级',
    joinDate: '入职日期',
    status: '在职状态',
    phone: '联系电话',
    email: '邮箱',
    gender: '性别',
    birthDate: '出生日期',
    idNumber: '证件号码',
    education: '学历',
    residence: '居住地址',
    bankCard: '工资卡号',
    emergencyContact: '紧急联系人',
    emergencyContactPhone: '紧急联系人电话',
    notes: '备注',
  },
  oa_attendance: {
    name: '姓名',
    deptId: '部门',
    ownerId: '关联账号',
    workDate: '考勤日期',
    checkIn: '签到时间',
    checkOut: '签退时间',
    status: '状态',
  },
  oa_leave: {
    name: '申请人',
    deptId: '部门',
    ownerId: '关联账号',
    leaveType: '请假类型',
    startAt: '开始时间',
    endAt: '结束时间',
    reason: '请假事由',
    status: '审批状态',
    reviewer: '审批人',
    reviewedAt: '审批时间',
    reviewNote: '审批意见',
  },
};
export const oaFieldLabels: Record<string, Record<string, string>> = {
  ...baseOaFieldLabels,
  ...hrFieldLabels,
};
const baseOaActionKeys: Record<string, string[]> = {
  oa_employee: ['read', 'create', 'update', 'export'],
  oa_attendance: ['read', 'create', 'update', 'export'],
  oa_leave: ['read', 'create', 'approve', 'export'],
};
export const oaActionKeys: Record<string, string[]> = {
  ...baseOaActionKeys,
  ...hrActionKeys,
};
const baseOaTypeLabels = {
  oa_employee: '员工档案',
  oa_attendance: '考勤记录',
  oa_leave: '请假申请',
};
export const oaTypeLabels = {
  ...baseOaTypeLabels,
  ...hrTypeLabels,
};
export const leaveTypes: Record<string, string> = {
  annual: '年假',
  personal: '事假',
  sick: '病假',
  other: '其他',
};
export const statusLabels: Record<string, string> = {
  active: '在职',
  probation: '试用期',
  left: '已离职',
  checked_in: '已签到',
  checked_out: '已签退',
  pending: '待审批',
  approved: '已通过',
  rejected: '已驳回',
  cancelled: '已撤回',
};
export const employeeGenderLabels: Record<string, string> = {
  male: '男',
  female: '女',
};
export const employeeEducationLabels: Record<string, string> = {
  doctorate: '博士',
  master: '硕士',
  bachelor: '本科',
  associate: '大专',
  other: '其他',
};
export interface OaRow {
  id: string;
  type: string;
  [key: string]: any;
  _access: {
    fields: Record<string, string>;
    writable: string[];
    canApprove: boolean;
    canCancel: boolean;
    canEdit: boolean;
    canExport: boolean;
  };
  _attachments?: OaAttachment[];
}
export interface OaAttachment {
  id: string;
  employeeId: string;
  contractId?: string;
  canEditContract?: boolean;
  contract?: Record<string, string>;
  category: string;
  name: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}
export interface OaAttachmentPayload extends OaAttachment {
  data: string;
}
export interface OaAttendanceToday {
  workDate: string;
  checkIn: string;
  checkOut: string;
  status: string;
}
export interface OaClockResult {
  id: string;
  checkIn: string;
  checkOut: string;
  todayWorkedMs: number;
}
export interface OaAttendanceEmployee {
  ownerId: string;
  name: string;
  deptId: string;
}
export interface OaAttendanceDay {
  workDate: string;
  employeeCount: number;
  checkedInCount: number;
  lateCount: number;
  recordCount: number;
  workedMs: number;
  openCount: number;
  firstCheckIn: string;
  lastCheckOut: string;
}
export interface OaAttendanceSummary {
  attendedDays: number;
  employeeCount: number;
  recordCount: number;
  totalWorkedMs: number;
  openCount: number;
}
export interface OaAttendanceOverview {
  startDate: string;
  endDate: string;
  employees: OaAttendanceEmployee[];
  days: OaAttendanceDay[];
  summary: OaAttendanceSummary;
}
export interface OaContext {
  me: { id: string; realName: string };
  nextEmployeeNo: string;
  create: Record<string, { allowed: boolean; writable: string[] }>;
  depts: { id: string; name: string; parentId: string }[];
  employeeGrades: { active?: boolean; id: string; name: string; code: string; category: string; deptId: string; department: string }[];
  employeePositions: { name: string; deptId: string }[];
  employeeCandidates: {
    id: string;
    name: string;
    deptId: string;
    writable: string[];
  }[];
  today: string;
  todayRecord: OaAttendanceToday | null;
  canCheckIn: boolean;
  canCheckOut: boolean;
  dictionaries?: Record<string, OaDictionaryItem[]>;
}
export interface OaDictionaryItem {
  label: string;
  value: string;
}
export interface OaDictionary {
  items: OaDictionaryItem[];
  type: string;
}
export const oaApi = {
  uploadMaterial: (file: File) => requestClient.post<{ uploadId: string }>('/oa/material-uploads', file, {
    headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
    timeout: 300_000,
  }),
  discardMaterial: (uploadId: string) => requestClient.delete(`/oa/material-uploads/${uploadId}`),
  context: () => requestClient.get<OaContext>('/oa/context'),
  attendanceOverview: (params: {
    startDate: string;
    endDate: string;
    ownerId?: string;
  }) => {
    const config: RequestClientConfig & {
      suppress404Message?: boolean;
    } = {
      params,
      suppress404Message: true,
    };
    return requestClient.get<OaAttendanceOverview>(
      '/oa/attendance/overview',
      config,
    );
  },
  dictionary: (type: string) =>
    requestClient.get<OaDictionary>(`/oa/dictionaries/${encodeURIComponent(type)}`),
  list: (table: string, params: Record<string, unknown>) =>
    requestClient.get<{ items: OaRow[]; total: number }>(`/oa/${table}`, {
      params,
    }),
  confirmEmployee: (id: string) => requestClient.post(`/oa/employees/${id}/confirm`, {}),
  employee: (id: string, body: unknown) =>
    id
      ? requestClient.put<{ id: string; username?: string; initialPassword?: string }>(`/oa/employees/${id}`, body)
      : requestClient.post<{ id: string; username?: string; initialPassword?: string }>('/oa/employees', body),
  attachments: (employeeId: string) =>
    requestClient.get<OaAttachment[]>(
      `/oa/employees/${employeeId}/attachments`,
    ),
  attachment: (employeeId: string, id: string) =>
    requestClient.get<OaAttachmentPayload>(
      `/oa/employees/${employeeId}/attachments/${id}`,
    ),
  assignEmployeeDepartment: (id: string, department: string) =>
    requestClient.put(`/oa/employees/${id}/department`, { department }),
  clock: (action: 'in' | 'out') =>
    requestClient.post<OaClockResult>('/oa/attendance/clock', { action }),
  leave: (body: unknown) => requestClient.post('/oa/leaves', body),
  cancel: (id: string) => requestClient.post(`/oa/leaves/${id}/cancel`, {}),
  updateLeave: (id: string, body: unknown) =>
    requestClient.put(`/oa/leaves/${id}`, body),
  review: (id: string, decision: string, reviewNote: string) =>
    requestClient.post(`/oa/leaves/${id}/review`, { decision, reviewNote }),
  export: (table: string, params: Record<string, unknown>) =>
    requestClient.get<OaRow[]>(`/oa/${table}/export`, { params }),
};
