import { requestClient } from './request';
import type { SalaryAmounts } from '#/views/oa/payroll-model';
export type ChangeKind = 'transfer' | 'salary' | 'both';
export type ChangeStatus =
  | 'draft'
  | 'scheduled'
  | 'effective'
  | 'cancelled'
  | 'failed';
export interface EmploymentSnapshot {
  deptId: string;
  department: string;
  position: string;
  gradeId: string;
  gradeCode: string;
  status: string;
  ownerId: string;
}
export interface ChangeEmployee extends EmploymentSnapshot {
  id: string;
  name: string;
  employeeNo: string;
  canTransfer: boolean;
  canSalary: boolean;
  salary?: SalaryAmounts & { effectiveMonth: string };
}
export interface EmployeeChange {
  id: string;
  name: string;
  employeeNo: string;
  employeeId: string;
  changeType: ChangeKind;
  effectiveDate: string;
  before: EmploymentSnapshot;
  after: EmploymentSnapshot;
  salaryBefore: SalaryAmounts | null;
  salaryAfter: SalaryAmounts | null;
  reason: string;
  status: ChangeStatus;
  revision: number;
  createdAt: string;
  appliedAt?: string;
  error?: string;
  history: { action: string; actor: string; time: string }[];
}
export interface ChangeOptions {
  today: string;
  employees: ChangeEmployee[];
  departments: { id: string; name: string; parentId: string }[];
  grades: {
    id: string;
    name: string;
    code: string;
    deptId: string;
    active: boolean;
  }[];
}
export interface ChangeDraft {
  employeeId: string;
  changeType: ChangeKind;
  effectiveDate: string;
  gradeId: string;
  salary?: SalaryAmounts;
  reason: string;
  revision?: number;
}
const base = '/oa/employee-changes';
export const employeeChangesApi = {
  options: (date?: string) =>
    requestClient.get<ChangeOptions>(`${base}/options`, { params: { date } }),
  list: (params: Record<string, unknown>) =>
    requestClient.get<{
      items: EmployeeChange[];
      total: number;
      counts: Record<ChangeStatus, number>;
    }>(base, { params }),
  get: (id: string) => requestClient.get<EmployeeChange>(`${base}/${id}`),
  save: (id: string | undefined, body: ChangeDraft) =>
    id
      ? requestClient.put<EmployeeChange>(`${base}/${id}`, body)
      : requestClient.post<EmployeeChange>(base, body),
  submit: (row: EmployeeChange) =>
    requestClient.post<EmployeeChange>(`${base}/${row.id}/submit`, {
      revision: row.revision,
    }),
  cancel: (row: EmployeeChange) =>
    requestClient.post<EmployeeChange>(`${base}/${row.id}/cancel`, {
      revision: row.revision,
    }),
};
