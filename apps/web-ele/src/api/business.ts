import { requestClient } from '#/api/request';
import definitions from '#/views/business/modules.json';

export interface BusinessField {
  readonly?: boolean;
  key: string;
  label: string;
  kind: string;
  required?: boolean;
  options?: string[];
  target?: string;
}
export interface BusinessModule {
  key: string;
  type: string;
  area: string;
  title: string;
  description: string;
  flow: string;
  fields: BusinessField[];
  listColumns?: string[];
  noun?: string;
}
export interface BusinessStep {
  key: string;
  label: string;
  from: string;
  to: string;
  permission: string;
}
export interface BusinessFile {
  id?: string;
  name: string;
  size: number;
  uploadId?: string;
  data?: string;
}
export interface BusinessRow {
  id: string;
  type: string;
  version: number;
  name?: string;
  status?: string;
  [key: string]: any;
  _access: { writable: string[]; transitions: BusinessStep[]; export: boolean; legalReview?: boolean; deletable?: boolean; deleteReason?: string };
}
export interface BusinessMember {
  disabled?: boolean;
  id: string;
  name: string;
  department: string;
  deptId: string;
  employeeNo: string;
}
export interface BusinessContext {
  iterationProductCounts?: Record<string, number>;
  productCounts?: Record<string, number>;
  comparisonVersions?: {productId:string;version:string}[];
  officeManagement?: boolean;
  me: { id: string; name: string; deptId: string };
  departments: { id: string; name: string; parentId: string }[];
  members: BusinessMember[];
  relations: Record<string, { id: string; name: string; productIds?: string[]; editable?: boolean; disabled?: boolean; description?: string; defaults?: Record<string, unknown> }[]>;
  create: { allowed: boolean; writable: string[] };
  statuses: Record<string, string>;
}
export const businessModules: BusinessModule[] = definitions;
export const businessTypeLabels = Object.fromEntries(
  businessModules.map((module) => [module.type, module.title]),
);
export const businessFieldLabels: Record<
  string,
  Record<string, string>
> = Object.fromEntries(
  businessModules.map((module) => [
    module.type,
    Object.fromEntries([
      ...module.fields.map((field) => [field.key, field.label]),
      ['ownerId', '负责人'],
      ['status', '状态'],
      ['amount', '金额'],
      ['createdAt', '创建时间'],
      ['updatedAt', '更新时间'],
    ]),
  ]),
);
export const businessActionKeys: Record<string, string[]> = Object.fromEntries(
  businessModules.map((module) => [
    module.type,
    ['read', 'create', 'update', 'approve', 'settle', 'export', ...(module.area==='research'?['delete']:[]), ...(['contracts','contractamendments'].includes(module.key) ? ['review'] : [])],
  ]),
);
export const businessApi = {
  remove: (key:string,id:string,version:number) => requestClient.delete(`/business/${key}/${id}`,{data:{version}}),
  workbench: () =>
    requestClient.get<{
      shortcuts: {label:string;path:string;area:string}[];
      counts: { pending: number; mine: number; overdue: number; soon: number; receivableReady:number };
      receivableReady:{id:string;name:string;module:string;path:string;status:string}[];
      soon: { id: string; name: string; module: string; path: string; status: string }[];
      pending: {
        id: string;
        name: string;
        module: string;
        path: string;
        status: string;
      }[];
      mine: {
        id: string;
        name: string;
        module: string;
        path: string;
        status: string;
      }[];
      overdue: {
        id: string;
        name: string;
        module: string;
        path: string;
        status: string;
      }[];
    }>('/business-workbench'),
  upload: (file: File) =>
    requestClient.post<{ uploadId: string }>(
      '/business/material-uploads',
      file,
      {
        headers: {
          'Content-Type':
            file.type ||
            (file.name.endsWith('.csv') ? 'text/csv' : 'text/plain'),
          'X-File-Name': encodeURIComponent(file.name),
        },
        timeout: 300_000,
      },
    ),
  context: (key: string) =>
    requestClient.get<BusinessContext>(`/business/${key}/context`),
  list: (key: string, params: Record<string, unknown>) =>
    requestClient.get<{
      items: BusinessRow[];
      total: number;
      summary: {
        total: number;
        pending: number;
        completed: number;
        amount: number;
      };
      statusCounts?: Record<string, number>;
      productGroups?: { id: string; count: number }[];
      iterationMonths?: { id: string; count: number; items: BusinessRow[] }[];
      salesView?: string;
    }>(`/business/${key}`, { params }),
  detail: (key: string, id: string) =>
    requestClient.get<BusinessRow>(`/business/${key}/${id}`),
  save: (
    key: string,
    id: string | undefined,
    values: Record<string, unknown>,
  ) =>
    id
      ? requestClient.put<BusinessRow>(`/business/${key}/${id}`, values)
      : requestClient.post<BusinessRow>(`/business/${key}`, values),
  transition: (key: string, id: string, values: Record<string, unknown>) =>
    requestClient.post<BusinessRow>(
      `/business/${key}/${id}/transition`,
      values,
    ),
  export: (key: string, params: Record<string, unknown>) =>
    requestClient.get<BusinessRow[]>(`/business/${key}/export`, { params }),
  file: (key: string, id: string, fileId: string) =>
    requestClient.get<BusinessFile>(`/business/${key}/${id}/files/${fileId}`),
};
