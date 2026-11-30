import { requestClient } from '#/api/request';
export interface FinanceRow {
  id: string;
  type: string;
  status: string;
  version: number;
  actions: string[];
  [key: string]: any;
}
export interface FinanceField {
  key: string;
  label: string;
  kind: string;
  required: boolean;
  options?: string[];
}
export interface FinanceContext {
  sources: boolean;
  definition: {
    title: string;
    type: string;
    kind?: string;
    master?: boolean;
    fields: FinanceField[];
  };
  statuses: Record<string, string>;
  me: { id: string; deptId: string };
  create: boolean;
  partners: FinanceRow[];
  accounts: FinanceRow[];
  subjects: FinanceRow[];
  bills: FinanceRow[];
  budgets: FinanceRow[];
  payments: FinanceRow[];
  departments: { id: string; name: string; parentId: string }[];
}
export const financeApi = {
  context: (section: string) =>
    requestClient.get<FinanceContext>(`/finance/${section}/context`),
  list: (section: string, params: Record<string, any>) =>
    requestClient.get<{
      items: FinanceRow[];
      total: number;
      summary: Record<string, number>;
    }>(`/finance/${section}`, { params }),
  detail: (section: string, id: string) =>
    requestClient.get<FinanceRow>(`/finance/${section}/${id}`),
  save: (section: string, body: Record<string, any>, id?: string) =>
    id
      ? requestClient.put<FinanceRow>(`/finance/${section}/${id}`, body)
      : requestClient.post<FinanceRow>(`/finance/${section}`, body),
  action: (
    section: string,
    row: FinanceRow,
    action: string,
    body: Record<string, any>,
  ) =>
    requestClient.post<FinanceRow>(`/finance/${section}/${row.id}/${action}`, {
      ...body,
      version: row.version,
    }),
  reports: (from: string, to: string) =>
    requestClient.get<any>('/finance/reports', { params: { from, to } }),
  sources: () => requestClient.get<any[]>('/finance/sources'),
};
