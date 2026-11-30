import { businessTypeLabels, businessFieldLabels, businessActionKeys } from './business';
import financePermissions from './finance-permissions.json';
import resourceFields from './resource-fields.json';
import { requestClient } from '#/api/request';
import { oaActionKeys, oaFieldLabels, oaTypeLabels } from '#/api/oa';

export const fieldLabels: Record<string, string> = {
  ...resourceFields.customer,
  ...resourceFields.project,
  name: '名称',
  status: '状态',
  deptId: '所属部门',
  ownerId: '负责人',
  phone: '联系电话',
  email: '邮箱',
  budget: '预算 / 金额',
  cost: '内部成本',
  notes: '备注',
};
export const resourceTypeLabels: Record<string, string> = {
  project: '项目',
  customer: '客户',
  document: '文档',
};
export const typeLabels: Record<string, string> = {
  ...resourceTypeLabels,
  ...oaTypeLabels,
  ...businessTypeLabels,
  ...financePermissions.labels,
};
export const actionLabels: Record<string, string> = {
  read: '查看',
  create: '新增',
  update: '编辑',
  delete: '删除',
  export: '导出',
  approve: '审批',
  process: '办理',
  pay: '登记发放',
  publish: '发布工资条',
  settle: '结算 / 开票',
  review: '法务审查',
};
export const fieldsForType = (type: string): Record<string, string> =>
  oaFieldLabels[type] || businessFieldLabels[type] || (financePermissions.fields as Record<string, Record<string,string>>)[type] || fieldLabels;
export const actionsForType = (type: string): Record<string, string> =>
  Object.fromEntries(
    (
      oaActionKeys[type] || businessActionKeys[type] || (type.startsWith('fin_') ? ['read','create','update','approve','settle','export'] : ['read', 'create', 'update', 'delete', 'export'])
    ).map((key) => [
      key,
      type === 'oa_attendance' && key === 'create'
        ? '签到'
        : type === 'oa_attendance' && key === 'update'
          ? '签退'
          : actionLabels[key]!,
    ]),
  );
export const scopeLabels: Record<string, string> = {
  none: '不授予数据',
  self: '仅本人',
  dept: '本部门',
  dept_tree: '本部门及下级',
  custom: '指定部门',
  all: '全部数据',
  collaboration: '参与的产品、项目及关联资料',
  published: '已发布资料 / 可用非生产环境',
  assigned_review: '指定给我的评审事项',
  finance_source: '财务来源单据及业务依据',
};
export interface FieldRule {
  read: 'full' | 'hidden' | 'mask';
  write: boolean;
}
export type FieldRules = Record<string, FieldRule>;
export interface Policy {
  actions: string[];
  scope: string;
  deptIds: string[];
  fields: FieldRules;
}
export interface Role {
  id: string;
  name: string;
  enabled: boolean;
  system?: boolean;
  description: string;
  policies: Record<string, Policy>;
}
export interface User {
  id: string;
  username: string;
  realName: string;
  deptId: string;
  roleIds: string[];
  enabled: boolean;
  password?: string;
}
export interface Dept {
  id: string;
  name: string;
  parentId: string;
}
export interface Grant {
  id: string;
  resourceId: string;
  subjectType: 'role' | 'user';
  subjectId: string;
  actions: string[];
  fields: FieldRules;
  enabled: boolean;
  expiresAt: string;
}
export interface Resource {
  id: string;
  type: string;
  [key: string]: any;
  _access: {
    fields: Record<string, string>;
    writable: string[];
    actions: string[];
    sources: string[];
  };
}
export interface Context {
  me: User;
  isAdmin: boolean;
  roleNames: string[];
  users: User[];
  roles: Role[];
  depts: Dept[];
  grants: Grant[];
  createFields: Record<string, { allowed: boolean; writable: string[] }>;
  resourceOptions: { id: string; type: string; name: string }[];
}
export interface Audit {
  id: string;
  time: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
}
export const newFields = (type = 'project'): FieldRules =>
  Object.fromEntries(
    Object.keys(fieldsForType(type)).map((f) => [
      f,
      { read: 'hidden', write: false },
    ]),
  );
export const newPolicies = (): Record<string, Policy> =>
  Object.fromEntries(
    Object.keys(typeLabels).map((t) => [
      t,
      { actions: [], scope: 'none', deptIds: [], fields: newFields(t) },
    ]),
  );
export const api = {
  assignRoleMembers: (id: string, userIds: string[], expectedUserIds: string[]) =>
    requestClient.put<{ added: number; removed: number; total: number }>(`/rbac/roles/${id}/members`, { userIds, expectedUserIds }),
  context: () => requestClient.get<Context>('/rbac/context'),
  resources: (params: Record<string, unknown>) =>
    requestClient.get<{ items: Resource[]; total: number }>('/rbac/resources', {
      params,
    }),
  resource: (id: string) =>
    requestClient.get<Resource>(`/rbac/resources/${id}`),
  save: (table: string, id: string, value: unknown) =>
    id
      ? requestClient.put(`/rbac/${table}/${id}`, value)
      : requestClient.post(`/rbac/${table}`, value),
  remove: (table: string, id: string) =>
    requestClient.delete(`/rbac/${table}/${id}`),
  export: (type: string, q: string, filters: Record<string, unknown> = {}) =>
    requestClient.get<Resource[]>('/rbac/resources/export', {
      params: { ...filters, type, q },
    }),
  audit: () => requestClient.get<Audit[]>('/rbac/audit'),
};
