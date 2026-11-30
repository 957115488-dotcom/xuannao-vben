import { stableId } from './snowflake.mjs';
import { migrateSalaryStandards } from './salary-standards.mjs';
import { migratePayroll } from './payroll.mjs';
import { migrateSelfService } from './self-service.mjs';
import { migrateNoticeMaterials } from './notice-materials.mjs';
import { migrateStandards } from './performance-standards.mjs';
import { migratePerformance } from './performance.mjs';
import { migrateTrainingMaterials } from './training-materials.mjs';
import { migrateTrainingAssessment } from './training-learning.mjs';
import { migrateTrainingExamConfig } from './training-plan-exams.mjs';
import {
  HR_ACTIONS,
  HR_EDITABLE,
  HR_FIELDS,
  HR_TABLES,
  migrateHr,
} from './hr-model.mjs';
import { migrateDictionaries } from './dictionary-model.mjs';

const BASE_OA_FIELDS = {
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
const BASE_OA_ACTIONS = {
  oa_employee: ['read', 'create', 'update', 'export'],
  oa_attendance: ['read', 'create', 'update', 'export'],
  oa_leave: ['read', 'create', 'approve', 'export'],
};
const BASE_OA_TABLES = {
  oa_employee: 'employees',
  oa_attendance: 'attendance',
  oa_leave: 'leaves',
};
export const OA_FIELDS = { ...BASE_OA_FIELDS, ...HR_FIELDS };
export const OA_TYPES = Object.keys(OA_FIELDS);
export const OA_ACTIONS = { ...BASE_OA_ACTIONS, ...HR_ACTIONS };
export const OA_TABLES = { ...BASE_OA_TABLES, ...HR_TABLES };
export const oaFields = (type, hidden = [], writable = []) =>
  Object.fromEntries(
    Object.keys(OA_FIELDS[type]).map((f) => [
      f,
      {
        read: hidden.includes(f) ? 'hidden' : 'full',
        write: writable.includes(f),
      },
    ]),
  );
export const employeeEditable = [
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
export const attendanceWritable = ['checkIn', 'checkOut', 'status'];

export const leaveWritable = ['leaveType', 'startAt', 'endAt', 'reason'];
export const EDITABLE_FIELDS = {
  oa_employee: employeeEditable,
  oa_attendance: attendanceWritable,
  oa_leave: leaveWritable,
  ...HR_EDITABLE,
};

// Additive, once-only migration. Never resets existing users, roles or business data.
export function migrateOa(store) {
  store.db.exec(
    'CREATE TABLE IF NOT EXISTS module_migrations (id TEXT PRIMARY KEY)',
  );
  if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('oa-v1')) {
    store.transaction(() => {
      const state = store.load();
      const policy = (type, scope, actions, hidden = [], writable = []) => ({
      scope,
      actions,
      deptIds: [],
      fields: oaFields(type, hidden, writable),
    });
      for (const role of state.roles) {
        const policies = { ...role.policies };
        for (const type of OA_TYPES) {
          if (policies[type]) continue;
          policies[type] = policy(type, 'none', []);
          if (role.system)
            policies[type] = policy(
              type,
              'all',
              OA_ACTIONS[type],
              [],
              EDITABLE_FIELDS[type] || [],
            );
          else if (['staff', 'manager'].includes(role.code || role.id)) {
            const manager = (role.code || role.id) === 'manager';
            const isHrType = Object.hasOwn(HR_FIELDS, type);
            policies[type] = policy(
              type,
              manager ? 'dept_tree' : 'self',
              isHrType
                ? manager
                    ? ['read', 'create', 'update', 'export']
                    : type === 'oa_self_service'
                      ? ['read', 'create', 'update']
                      : ['read']
                : type === 'oa_employee'
                  ? ['read']
                  : type === 'oa_attendance'
                    ? ['read', 'create', 'update']
                    : manager
                      ? ['read', 'create', 'approve']
                      : ['read', 'create'],
              type === 'oa_employee' && manager
                ? ['phone', 'email', 'emergencyContact', 'notes']
                : [],
              isHrType
                ? manager || type === 'oa_self_service'
                  ? HR_EDITABLE[type]
                  : []
                : manager && type === 'oa_employee'
                  ? []
                  : type === 'oa_attendance'
                    ? attendanceWritable
                    : type === 'oa_leave'
                      ? leaveWritable
                      : [],
            );
          }
        }
        store.put('roles', { ...role, policies });
      }
      for (const tenantId of new Set(state.users.map((u) => u.tenantId))) {
        const id = stableId(store, `${tenantId}:oa-hr`);
        if (!state.roles.some((r) => r.id === id))
          store.put('roles', {
            id,
            code: `${tenantId}:oa-hr`,
            tenantId,
            name: '人事专员',
            enabled: true,
            description: '维护员工档案，查看考勤并处理请假；不能审批本人申请',
            policies: Object.fromEntries(
              OA_TYPES.map((type) => [
                type,
                policy(
                  type,
                  'all',
                  OA_ACTIONS[type],
                  [],
                  EDITABLE_FIELDS[type] || [],
                ),
              ]),
            ),
          });
      }
      (store.demoMode ? state.users : []).forEach((u, index) =>
        store.put('employees', {
          id: stableId(store, `oa-employee-${u.id}`),
          tenantId: u.tenantId,
          type: 'oa_employee',
          ownerId: u.id,
          deptId: u.deptId,
          name: u.realName,
          employeeNo: `EMP${String(index + 1).padStart(4, '0')}`,
          position: '',
          joinDate: '',
          status: 'active',
          phone: '',
          email: '',
          gender: '',
          birthDate: '',
          idNumber: '',
          education: '',
          residence: '',
          bankCard: '',
          emergencyContact: '',
          emergencyContactPhone: '',
          notes: '',
        }),
      );
      store.db
        .prepare('INSERT INTO module_migrations(id) VALUES (?)')
        .run('oa-v1');
    });
  }

  if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('oa-employee-v2')) {
    store.transaction(() => {
      const state = store.load();
      for (const role of state.roles) {
        const policy = role.policies?.oa_employee;
        if (!policy) continue;
        const fields = { ...policy.fields };
        const canWrite = policy.actions?.some((action) =>
          ['create', 'update'].includes(action),
        );
        for (const field of employeeEditable) {
          if (fields[field]) continue;
          fields[field] = { read: 'full', write: canWrite };
        }
        store.put('roles', {
          ...role,
          policies: { ...role.policies, oa_employee: { ...policy, fields } },
        });
      }
      for (const row of state.employees) {
        store.put('employees', {
          ...row,
          gender: row.gender || '',
          birthDate: row.birthDate || '',
          idNumber: row.idNumber || '',
          education: row.education || '',
          residence: row.residence || '',
          bankCard: row.bankCard || '',
          emergencyContactPhone: row.emergencyContactPhone || '',
        });
      }
      store.db
        .prepare('INSERT INTO module_migrations(id) VALUES (?)')
        .run('oa-employee-v2');
    });
  }

  if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('oa-attendance-v2')) {
    store.transaction(() => {
      const state = store.load();
      const builtInRoleIds = new Set(['super', 'manager', 'staff']);
      for (const tenantId of new Set(state.users.map((u) => u.tenantId))) {
        builtInRoleIds.add(`${tenantId}:oa-hr`);
      }
      for (const role of state.roles) {
        const policy = role.policies?.oa_attendance;
        if (!builtInRoleIds.has(role.code || role.id) || !policy?.actions?.some((action) => ['create', 'update'].includes(action))) continue;
        const fields = { ...policy.fields };
        for (const field of attendanceWritable) fields[field] = { read: 'full', write: true };
        store.put('roles', { ...role, policies: { ...role.policies, oa_attendance: { ...policy, fields } } });
      }
      store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('oa-attendance-v2');
    });
  }
  migrateHr(store);
  migrateTrainingMaterials(store);
  migrateNoticeMaterials(store);
  migrateSelfService(store);
  migratePayroll(store);
  migrateSalaryStandards(store);
  migrateTrainingAssessment(store);
  migrateTrainingExamConfig(store);
  migratePerformance(store);
  migrateStandards(store, Object.keys(HR_FIELDS.oa_performance_standard));
  migrateDictionaries(store);
}
