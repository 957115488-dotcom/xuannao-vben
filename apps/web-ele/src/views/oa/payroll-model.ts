export interface PayrollFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
}
export interface PayrollEvent {
  action: string;
  actor: string;
  time: string;
  note: string;
}
export interface EmployeeOption {
  currentGradeCode?: string;
  id: string;
  name: string;
  employeeNo: string;
  deptId: string;
  department: string;
  eligible: boolean;
  joinDate: string;
}
export interface SalaryAmounts {
  baseSalary: number;
  allowance: number;
  performanceBase: number;
  socialInsurance: number;
  housingFund: number;
  tax: number;
}
export interface SalaryProfile extends SalaryAmounts {
  gradeId?: string;
  gradeCode?: string;
  gradeName?: string;
  standardId?: string;
  standardRevision?: number;
  currentGradeCode?: string;
  department?: string;
  id: string;
  name: string;
  employeeId: string;
  deptId: string;
  effectiveMonth: string;
  note: string;
  revision: number;
  canEdit: boolean;
  history: PayrollEvent[];
  versions: (SalaryAmounts & { effectiveMonth: string; note: string; updatedAt: string })[];
}
export interface Payment {
  status: 'success' | 'failed';
  amount: number;
  paidAt: string;
  receiptNo: string;
  note: string;
  recordedAt: string;
  recordedBy: string;
  materials: PayrollFile[];
}
export interface PayrollLine extends SalaryAmounts {
  id: string;
  name: string;
  employeeId: string;
  ownerId: string;
  department: string;
  profileMonth: string;
  profileRevision: number;
  bonus: number;
  deduction: number;
  adjustment: number;
  adjustmentNote: string;
  checked: boolean;
  checkNote: string;
  grossPay: number;
  netPay: number;
  source: {
    capturedAt: string;
    warnings: string[];
    attendance: { id: string; date: string; status: string; checkIn: string; checkOut: string }[];
    leaves: { id: string; type: string; startAt: string; endAt: string }[];
    performance: { id: string; period: string; score: number; rating: string }[];
  };
  payment: Payment | null;
  paymentHistory: Payment[];
}
export interface BatchCapabilities {
  edit: boolean;
  submit: boolean;
  approve: boolean;
  pay: boolean;
  publish: boolean;
  cancel: boolean;
  export: boolean;
}
export interface PayrollBatch {
  id: string;
  name: string;
  period: string;
  status: string;
  revision: number;
  lines: PayrollLine[];
  history: PayrollEvent[];
  capabilities: BatchCapabilities;
  reviewers: { id: string; name: string }[];
  reviewNote?: string;
}
export interface BatchSummary {
  id: string;
  name: string;
  period: string;
  status: string;
  count: number;
  total: number;
  paid: number;
  capabilities: BatchCapabilities;
}
export interface Payslip extends SalaryAmounts {
  id: string;
  batchId: string;
  name: string;
  period: string;
  department: string;
  bonus: number;
  adjustment: number;
  adjustmentNote: string;
  deduction: number;
  grossPay: number;
  netPay: number;
  paidAmount: number;
  paidAt: string;
  publishedAt: string;
}
export const money = (value: number) =>
  (value / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const payrollStatuses: Record<string, string> = {
  draft: '待核对',
  submitted: '待审批',
  rejected: '已驳回',
  approved: '待发放',
  paying: '发放中',
  paid: '待发布',
  published: '已发布',
  cancelled: '已作废',
};
export const salaryLabels: Record<keyof SalaryAmounts, string> = {
  baseSalary: '基本薪资',
  allowance: '固定津贴',
  performanceBase: '绩效基数',
  socialInsurance: '个人社保',
  housingFund: '个人公积金',
  tax: '核定个税',
};
