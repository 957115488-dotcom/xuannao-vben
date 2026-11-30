import { stableId } from './snowflake.mjs';
export const HR_FIELDS = {
  oa_performance_standard: { name: '标准名称', position: '适用岗位', goal: '考核目标', indicators: '考核指标', ratingRules: '评级规则', status: '状态', deptId: '部门', ownerId: '维护人' },
  oa_recruitment: {
    adminHandoverStatus: '行政准备进度',
    adminHandoverId: '行政交接单号',
    name: '候选人',
    deptId: '部门',
    ownerId: '关联账号',
    position: '招聘岗位',
    phone: '联系电话',
    email: '邮箱',
    source: '招聘来源',
    stage: '阶段',
    scheduledAt: '面试时间',
    interviewer: '面试官',
    feedback: '面试反馈',
  },
  oa_onboarding: {
    adminHandoverStatus: '行政准备进度',
    adminHandoverId: '行政交接单号',
    name: '员工姓名',
    deptId: '部门',
    ownerId: '关联账号',
    position: '岗位',
    startDate: '入职日期',
    mentor: '带教人',
    status: '状态',
    materials: '入职材料',
  },
  oa_offboarding: {
    adminHandoverStatus: '行政交接进度',
    adminHandoverId: '行政交接单号',
    name: '员工姓名',
    deptId: '部门',
    ownerId: '关联账号',
    lastDate: '最后工作日',
    reason: '离职原因',
    handoverTo: '交接人',
    clearance: '离职清算',
    status: '状态',
  },
  oa_payroll: {
    allowance: '固定津贴',
    performanceBase: '绩效基数',
    housingFund: '公积金',
    name: '员工姓名',
    deptId: '部门',
    ownerId: '关联账号',
    period: '薪资周期',
    baseSalary: '基本薪资',
    bonus: '奖金',
    deduction: '扣款',
    socialInsurance: '社保',
    tax: '个税',
    netPay: '实发工资',
    status: '状态',
  },
  oa_performance: {
    name: '员工姓名',
    employeeId: '考核员工',
    standardId: '考核标准',
    standardName: '标准名称',
    standardVersion: '标准版本',
    ratingRules: '评级规则',
    reviewerId: '考核人账号',
    indicators: '考核指标',
    reviewComment: '考核评语',
    confirmationNote: '结果确认意见',
    confirmedAt: '确认时间',
    deptId: '部门',
    ownerId: '关联账号',
    period: '考核周期',
    goal: '考核目标',
    score: '评分',
    rating: '评级',
    reviewer: '考核人',
    status: '状态',
  },
  oa_training: {
    assessmentType: '考核方式',
    examConfig: '关联考试',
    materials: '培训资料',
    name: '课程名称',
    deptId: '部门',
    ownerId: '关联账号',
    trainer: '讲师',
    startAt: '开始时间',
    endAt: '结束时间',
    score: '历史成绩',
    location: '培训地点或会议链接',
    objective: '培训目标',
    participants: '参训名单与结果',
    summary: '培训总结',
    status: '状态',
  },
  oa_contract: {
    name: '合同名称',
    deptId: '部门',
    ownerId: '关联账号',
    employeeId: '员工',
    contractNo: '合同编号',
    contractType: '合同类型',
    startDate: '开始日期',
    endDate: '结束日期',
    remindAt: '提醒日期',
    status: '状态',
  },
  oa_organization: {
    name: '部门名称',
    deptId: '所属公司',
    ownerId: '关联账号',
    parentId: '上级部门',
    manager: '负责人',
    headcount: '编制人数',
    description: '部门职责',
    status: '状态',
  },
  oa_job_grade: {
    name: '岗位名称',
    deptId: '部门',
    ownerId: '关联账号',
    code: '职级编码',
    category: '类型',
    salaryBand: '薪资带宽',
    requirements: '任职要求',
    status: '状态',
  },
  oa_self_service: {
    name: '申请标题',
    deptId: '部门',
    ownerId: '关联账号',
    requestType: '申请类型',
    content: '申请内容',
    applicant: '申请人',
    materials: '申请附件',
    result: '办理结果',
    resultMaterials: '结果附件',
    handledAt: '办理时间',
    handlerId: '处理人账号',
    history: '办理记录',
    submittedAt: '提交时间',
    handler: '处理人',
    status: '状态',
  },
  oa_notice: {
    officeDocumentId: '来源制度文件',
    documentEdition: '制度版本',
    acknowledgementRequired: '需要签收',
    name: '通知标题',
    deptId: '部门',
    ownerId: '关联账号',
    category: '通知分类',
    content: '通知内容',
    materials: '通知附件',
    audienceType: '接收群体',
    audienceIds: '接收对象',
    publishAt: '发布时间',
    status: '状态',
  },
};

export const JOB_GRADE_CATEGORIES = ['管理岗', '技术岗'];

export const HR_ACTIONS = Object.fromEntries(
  Object.keys(HR_FIELDS).map((type) => [
    type,
    type === 'oa_payroll' ? ['read', 'create', 'update', 'approve', 'pay', 'publish', 'export'] : type === 'oa_self_service' ? ['read', 'create', 'update', 'process', 'export'] : ['read', 'create', 'update', 'export'],
  ]),
);

export const HR_TABLES = Object.fromEntries(
  Object.keys(HR_FIELDS).map((type) => [type, 'hr_records']),
);

const ownerOnly = new Set(['ownerId','adminHandoverStatus','adminHandoverId','officeDocumentId','documentEdition','acknowledgementRequired']);
export const HR_EDITABLE = Object.fromEntries(
  Object.entries(HR_FIELDS).map(([type, fields]) => [
    type,
    Object.keys(fields).filter(
      (field) =>
        !ownerOnly.has(field) &&
        (['oa_job_grade', 'oa_recruitment'].includes(type) || field !== 'deptId'),
    ),
  ]),
);

export const HR_MODULES = {
  'performance-standards': { type: 'oa_performance_standard', title: '岗位考核标准', description: '维护岗位考核指标、权重与评级规则。', statusOptions: { draft: '草稿', active: '已启用', inactive: '已停用' }, required: ['position','goal','indicators','ratingRules'] },
  recruitment: {
    type: 'oa_recruitment',
    title: '招聘管理',
    description: '维护招聘岗位、候选人、面试安排和录用进度。',
    statusOptions: {
      open: '招聘中',
      interviewing: '面试中',
      offered: '已发 offer',
      hired: '已录用',
      rejected: '已淘汰',
    },
    required: ['position', 'phone'],
  },
  onboarding: {
    type: 'oa_onboarding',
    title: '入职办理',
    description: '跟踪新员工入职材料、带教人和入职进度。',
    statusOptions: {
      pending: '待办理',
      processing: '办理中',
      completed: '已完成',
    },
    required: ['position', 'startDate'],
  },
  offboarding: {
    type: 'oa_offboarding',
    title: '离职办理',
    description: '管理离职交接、清算和流程状态。',
    statusOptions: {
      pending: '待办理',
      processing: '办理中',
      completed: '已完成',
      cancelled: '已撤销',
    },
    required: ['lastDate', 'reason'],
  },
  payroll: {
    type: 'oa_payroll',
    title: '薪酬福利',
    description: '维护薪资周期、薪资构成和实发工资。',
    statusOptions: {
      draft: '草稿',
      confirmed: '已确认',
      paid: '已发放',
    },
    required: ['period', 'baseSalary', 'netPay'],
  },
  performance: {
    type: 'oa_performance',
    title: '绩效考核',
    description: '管理考核目标、评分、评级和考核人。',
    statusOptions: {
      pending: '待考核',
      processing: '考核中',
      reviewing: '待确认',
      completed: '已完成',
      cancelled: '已作废',
    },
    required: ['period', 'goal'],
  },
  training: {
    type: 'oa_training',
    title: '培训管理',
    description: '安排培训课程、讲师、时间和成绩。',
    statusOptions: {
      planned: '已计划',
      ongoing: '进行中',
      completed: '已完成',
      cancelled: '已取消',
    },
    required: ['trainer', 'startAt', 'endAt'],
  },
  contract: {
    type: 'oa_contract',
    title: '合同证照',
    description: '维护员工合同、证照和到期提醒。',
    statusOptions: {
      active: '生效中',
      expiring: '即将到期',
      expired: '已到期',
    },
    required: ['employeeId', 'contractNo', 'contractType', 'startDate', 'endDate'],
  },
  organization: {
    type: 'oa_organization',
    title: '组织架构',
    description: '维护部门层级、负责人和编制。',
    statusOptions: {
      active: '正常',
      inactive: '停用',
    },
    required: ['parentId', 'manager'],
  },
  'job-grade': {
    type: 'oa_job_grade',
    title: '岗位职级',
    description: '维护岗位职级类型、薪资带宽和任职要求。',
    statusOptions: {
      active: '正常',
      inactive: '停用',
    },
    required: ['code', 'category'],
  },
  'self-service': {
    type: 'oa_self_service',
    title: '员工自助',
    description: '员工提交证明、变更和咨询类申请。',
    statusOptions: {
      pending: '待处理',
      processing: '处理中',
      completed: '已完成',
      rejected: '已驳回',
      cancelled: '已撤回',
    },
    required: ['requestType', 'content'],
  },
  notice: {
    type: 'oa_notice',
    title: '通知消息',
    description: '发布人事制度、活动和公告通知。',
    statusOptions: {
      draft: '草稿',
      published: '已发布',
      archived: '已归档',
    },
    required: ['category', 'content'],
  },
};

export const HR_KINDS = Object.fromEntries(
  Object.entries(HR_MODULES).map(([kind, module]) => [kind, module.type]),
);

const jobGradeTemplates = [
  {
    name: '销售总监',
    departments: ['销售中心', '销售部'],
    grades: [
      { code: 'M4', category: '管理岗', salaryBand: '26K-40K', requirements: '负责销售团队目标管理和重点客户经营。' },
      { code: 'M5', category: '管理岗', salaryBand: '30K-55K', requirements: '负责销售中心目标拆解、大客户经营和团队管理。' },
      { code: 'M6', category: '管理岗', salaryBand: '38K-70K', requirements: '负责公司级销售战略、组织建设和业绩达成。' },
    ],
  },
  {
    name: '区域经理',
    departments: ['华东大区', '华东销售组'],
    grades: [
      { code: 'M3', category: '管理岗', salaryBand: '18K-30K', requirements: '负责区域客户开发和销售目标执行。' },
      { code: 'M4', category: '管理岗', salaryBand: '24K-42K', requirements: '负责区域经营计划、客户分层和团队辅导。' },
      { code: 'M5', category: '管理岗', salaryBand: '32K-55K', requirements: '负责大区业绩、跨部门协同和核心客户经营。' },
    ],
  },
  {
    name: '前端工程师',
    departments: ['前端组', '研发中心', 'company'],
    grades: [
      { code: 'P4', category: '技术岗', salaryBand: '16K-26K', requirements: '独立完成页面和交互开发，保障交付质量。' },
      { code: 'P5', category: '技术岗', salaryBand: '22K-35K', requirements: '负责模块设计和性能优化，参与技术方案评审。' },
      { code: 'P6', category: '技术岗', salaryBand: '30K-48K', requirements: '负责核心模块架构设计和技术难点攻关。' },
      { code: 'P7', category: '技术岗', salaryBand: '40K-65K', requirements: '制定前端技术方向，主导跨团队架构演进。' },
    ],
  },
  {
    name: '后端工程师',
    departments: ['后端组', '研发中心', 'company'],
    grades: [
      { code: 'P4', category: '技术岗', salaryBand: '16K-26K', requirements: '独立完成接口和服务功能开发。' },
      { code: 'P5', category: '技术岗', salaryBand: '22K-35K', requirements: '负责领域建模、接口设计和数据库优化。' },
      { code: 'P6', category: '技术岗', salaryBand: '30K-48K', requirements: '负责核心服务架构、稳定性和高并发设计。' },
      { code: 'P7', category: '技术岗', salaryBand: '40K-65K', requirements: '制定后端技术方向，主导关键系统演进。' },
    ],
  },
  {
    name: 'HRBP',
    departments: ['人力资源中心', 'company'],
    grades: [
      { code: 'P4', category: '技术岗', salaryBand: '15K-25K', requirements: '支持业务团队招聘、入离转调和员工关系。' },
      { code: 'P5', category: '技术岗', salaryBand: '22K-35K', requirements: '负责组织诊断、人才盘点和人力资源方案落地。' },
      { code: 'P6', category: '技术岗', salaryBand: '30K-48K', requirements: '主导组织变革、梯队建设和关键人才方案。' },
    ],
  },
  {
    name: '财务经理',
    departments: ['财务中心', '财务部'],
    grades: [
      { code: 'M3', category: '管理岗', salaryBand: '20K-32K', requirements: '负责财务核算、预算执行和日常分析。' },
      { code: 'M4', category: '管理岗', salaryBand: '26K-45K', requirements: '负责预算体系、成本管控和经营分析。' },
      { code: 'M5', category: '管理岗', salaryBand: '35K-60K', requirements: '负责资金规划、财务体系和投资决策支持。' },
    ],
  },
];

const recruitmentSamples = [
  {
    name: '陈晨',
    deptId: '前端组',
    position: '前端工程师',
    phone: '13800001001',
    email: 'chenchen@example.com',
    source: '内推',
    stage: 'open',
    scheduledAt: '',
    interviewer: '',
    feedback: '',
  },
  {
    name: '刘倩',
    deptId: '研发中心',
    position: '前端工程师',
    phone: '13800001002',
    email: '',
    source: '招聘网站',
    stage: 'open',
    scheduledAt: '2026-12-08T10:00:00+08:00',
    interviewer: '张三',
    feedback: '',
  },
  {
    name: '张伟',
    deptId: '后端组',
    position: '后端工程师',
    phone: '13800001003',
    email: 'zhangwei@example.com',
    source: '猎头',
    stage: 'interviewing',
    scheduledAt: '2026-12-03T14:00:00+08:00',
    interviewer: '李四',
    feedback: '一面技术基础扎实，等待二面。',
  },
  {
    name: '王芳',
    deptId: '研发中心',
    position: '后端工程师',
    phone: '13800001004',
    email: 'wangfang@example.com',
    source: '主动投递',
    stage: 'interviewing',
    scheduledAt: '2026-12-04T09:30:00+08:00',
    interviewer: '王五',
    feedback: '',
  },
  {
    name: '李强',
    deptId: '人力资源中心',
    position: 'HRBP',
    phone: '13800001005',
    email: 'liqiang@example.com',
    source: '内推',
    stage: 'offered',
    scheduledAt: '2026-11-28T10:00:00+08:00',
    interviewer: '赵六',
    feedback: '综合面试通过，offer 待回复。',
  },
  {
    name: '赵敏',
    deptId: '玄脑科技',
    position: 'HRBP',
    phone: '13800001006',
    email: 'zhaomin@example.com',
    source: '校园招聘',
    stage: 'offered',
    scheduledAt: '2026-11-27T15:00:00+08:00',
    interviewer: '张三',
    feedback: '校招终面通过，等待薪酬确认。',
  },
  {
    name: '周杰',
    deptId: '财务中心',
    position: '财务经理',
    phone: '13800001007',
    email: 'zhoujie@example.com',
    source: '猎头',
    stage: 'hired',
    scheduledAt: '2026-11-20T10:00:00+08:00',
    interviewer: '李四',
    feedback: '已确认入职，进入入职办理流程。',
  },
  {
    name: '吴雪',
    deptId: '财务部',
    position: '财务经理',
    phone: '13800001008',
    email: '',
    source: '招聘网站',
    stage: 'hired',
    scheduledAt: '2026-11-18T14:00:00+08:00',
    interviewer: '王五',
    feedback: '背景调查完成，已录用。',
  },
  {
    name: '郑凯',
    deptId: '华东大区',
    position: '区域经理',
    phone: '13800001009',
    email: 'zhengkai@example.com',
    source: '其他',
    stage: 'rejected',
    scheduledAt: '2026-11-25T11:00:00+08:00',
    interviewer: '赵六',
    feedback: '客户经营经验不足，暂不推进。',
  },
  {
    name: '孙磊',
    deptId: '销售中心',
    position: '销售总监',
    phone: '13800001010',
    email: 'sunlei@example.com',
    source: '主动投递',
    stage: 'rejected',
    scheduledAt: '',
    interviewer: '',
    feedback: '薪资期望超出岗位带宽。',
  },
];

function seedJobGrades(store, state, tenantId, user) {
  if (!store.demoMode) return;
  const legacy = state.hr_records.find(
    (row) => row.tenantId === tenantId && row.id === stableId(store, `hr-oa_job_grade-${tenantId}`),
  );
  if (
    legacy &&
    !jobGradeTemplates.some((template) =>
      template.name === legacy.name &&
      template.grades.some((grade) => grade.code === legacy.code),
    )
  )
    store.remove('hr_records', legacy.id);
  for (const template of jobGradeTemplates) {
    const department =
      template.departments.find((department) =>
        state.depts.some((dept) => dept.name === department),
      ) || template.departments.at(-1);
    for (const grade of template.grades) {
      const existing = state.hr_records.find(
        (row) =>
          row.tenantId === tenantId &&
          row.type === 'oa_job_grade' &&
          row.name === template.name &&
          row.deptId === department &&
          row.code === grade.code,
      );
      const values = { ...grade, deptId: department, name: template.name, status: 'active' };
      if (existing) store.put('hr_records', { ...existing, ...values });
      else
        store.put('hr_records', {
          id: stableId(store, `hr-job-grade-${tenantId}-${template.name}-${grade.code}`),
          type: 'oa_job_grade',
          tenantId,
          ownerId: user.id,
          ...values,
        });
    }
  }
}

function ensureJobGradeCoverage(store, state, tenantId, user) {
  if (!store.demoMode) return;
  for (const employee of state.employees) {
    if (employee.tenantId !== tenantId || employee.status === 'left') continue;
    const department = String(employee.deptId || '');
    const position = String(employee.position || '');
    if (!department || !position) continue;
    const existingCodes = new Set(
      state.hr_records
        .filter(
          (row) =>
            row.tenantId === tenantId &&
            row.type === 'oa_job_grade' &&
            row.deptId === department &&
            row.name === position,
        )
        .map((row) => row.code),
    );
    const management =
      /总经理|总监|经理|组长|负责人/.test(position) ||
      employee.position?.includes('Manager');
    const codes = management ? ['M3', 'M4', 'M5'] : ['P3', 'P4', 'P5'];
    for (const code of codes) {
      if (existingCodes.has(code)) continue;
      store.put('hr_records', {
        id: stableId(store, `hr-job-grade-${tenantId}-${department}-${position}-${code}`),
        type: 'oa_job_grade',
        tenantId,
        ownerId: user.id,
        deptId: department,
        name: position,
        code,
        category: management ? '管理岗' : '技术岗',
        salaryBand:
          management === true
            ? code === 'M3'
              ? '20K-35K'
              : code === 'M4'
                ? '28K-48K'
                : '38K-65K'
            : code === 'P3'
              ? '15K-25K'
              : code === 'P4'
                ? '22K-35K'
                : '30K-50K',
        requirements: management
          ? '负责团队目标管理、跨部门协同和关键结果达成。'
          : '负责专业模块设计、执行和持续优化。',
        status: 'active',
      });
      existingCodes.add(code);
    }
  }
}

export function migrateHr(store) {
  store.db.exec('CREATE TABLE IF NOT EXISTS module_migrations (id TEXT PRIMARY KEY)');
  if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('notice-audience-v1')) {
    store.transaction(() => {
      for (const role of store.load().roles) {
        const policy = role.policies?.oa_notice;
        if (!policy) continue;
        const fields = { ...policy.fields };
        for (const key of ['audienceType', 'audienceIds']) fields[key] ??= { ...fields.content };
        store.put('roles', { ...role, policies: { ...role.policies, oa_notice: { ...policy, fields } } });
      }
      store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('notice-audience-v1');
    });
  }
  if (store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v1')) {
    if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v2')) {
      store.transaction(() => {
        const state = store.load();
        const gradePolicy = (scope, actions, writable) => ({
          scope,
          actions,
          deptIds: [],
          fields: Object.fromEntries(
            Object.keys(HR_FIELDS.oa_job_grade).map((field) => [
              field,
              { read: 'full', write: writable && HR_EDITABLE.oa_job_grade.includes(field) },
            ]),
          ),
        });
        for (const role of state.roles) {
          if (role.policies?.oa_job_grade) continue;
          const policies = { ...role.policies };
          if (role.system || (role.code || role.id).endsWith(':oa-hr')) {
            policies.oa_job_grade = gradePolicy('all', HR_ACTIONS.oa_job_grade, true);
          } else if ((role.code || role.id) === 'manager') {
            policies.oa_job_grade = gradePolicy('dept_tree', ['read', 'create', 'update', 'export'], true);
          } else if ((role.code || role.id) === 'staff') {
            policies.oa_job_grade = gradePolicy('self', ['read'], false);
          } else {
            policies.oa_job_grade = gradePolicy('none', [], false);
          }
          store.put('roles', { ...role, policies });
        }
        for (const tenantId of new Set(state.users.map((user) => user.tenantId))) {
          if (!store.demoMode || state.hr_records.some((row) => row.tenantId === tenantId && row.type === 'oa_job_grade')) continue;
          const user =
            state.users.find((item) => item.tenantId === tenantId && item.username === 'admin') ||
            state.users.find((item) => item.tenantId === tenantId);
          if (!user) continue;
          store.put('hr_records', {
            id: stableId(store, `hr-oa_job_grade-${tenantId}`),
            type: 'oa_job_grade',
            tenantId,
            ownerId: user.id,
            deptId: user.deptId,
            name: '销售总监',
            code: 'P6',
            category: '专业技术',
            salaryBand: '25K-45K',
            requirements: '负责核心模块设计与技术方案评审。',
            status: 'active',
          });
        }
        store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v2');
      });
    }
    if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v3')) {
      store.transaction(() => {
        const state = store.load();
        for (const role of state.roles) {
          const policy = role.policies?.oa_job_grade;
          if (!policy) continue;
          const fields = { ...policy.fields };
          if (fields.deptId)
            fields.deptId = {
              ...fields.deptId,
              write: policy.actions.some((action) => ['create', 'update'].includes(action)),
            };
          store.put('roles', {
            ...role,
            policies: { ...role.policies, oa_job_grade: { ...policy, fields } },
          });
        }
        for (const tenantId of new Set(state.users.map((user) => user.tenantId))) {
          const sample = state.hr_records.find(
            (row) => row.tenantId === tenantId && row.id === stableId(store, `hr-oa_job_grade-${tenantId}`),
          );
          if (store.demoMode && sample)
            store.put('hr_records', {
              ...sample,
              name: '销售总监',
              code: 'M5',
              category: '管理',
              salaryBand: '30K-55K',
            });
        }
        store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v3');
      });
    }
    if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v4')) {
      store.transaction(() => {
        const state = store.load();
        for (const tenantId of new Set(state.users.map((user) => user.tenantId))) {
          const user =
            state.users.find((item) => item.tenantId === tenantId && item.username === 'admin') ||
            state.users.find((item) => item.tenantId === tenantId);
          if (user) seedJobGrades(store, state, tenantId, user);
        }
        store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v4');
      });
    }
    if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v5')) {
      store.transaction(() => {
        const state = store.load();
        for (const tenantId of new Set(state.users.map((user) => user.tenantId))) {
          const legacy = state.hr_records.find(
            (row) => row.tenantId === tenantId && row.id === stableId(store, `hr-oa_job_grade-${tenantId}`),
          );
          if (
            legacy &&
            !jobGradeTemplates.some((template) =>
              template.name === legacy.name &&
              template.grades.some((grade) => grade.code === legacy.code),
            )
          )
            store.remove('hr_records', legacy.id);
        }
        store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v5');
      });
    }
    if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v6')) {
      store.transaction(() => {
        const state = store.load();
        for (const tenantId of new Set(state.users.map((user) => user.tenantId))) {
          const user =
            state.users.find((item) => item.tenantId === tenantId && item.username === 'admin') ||
            state.users.find((item) => item.tenantId === tenantId);
          if (user) ensureJobGradeCoverage(store, state, tenantId, user);
        }
        store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v6');
      });
    }
    if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v7')) {
      store.transaction(() => {
        const state = store.load();
        for (const role of state.roles) {
          const policy = role.policies?.oa_job_grade;
          if (!policy?.fields?.level) continue;
          const { level, ...fields } = policy.fields;
          store.put('roles', {
            ...role,
            policies: { ...role.policies, oa_job_grade: { ...policy, fields } },
          });
        }
        for (const row of state.hr_records) {
          if (row.type !== 'oa_job_grade' || !('level' in row)) continue;
          const { level, ...record } = row;
          store.put('hr_records', record);
        }
        store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v7');
      });
    }
    if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v8')) {
      store.transaction(() => {
        const state = store.load();
        for (const row of state.hr_records) {
          if (row.type !== 'oa_job_grade') continue;
          const category =
            row.category === '管理' || row.category === '管理岗'
              ? '管理岗'
              : row.category === '专业技术' || row.category === '技术岗'
                ? '技术岗'
                : String(row.code || '').startsWith('M')
                  ? '管理岗'
                  : '技术岗';
          if (row.category === category) continue;
          store.put('hr_records', { ...row, category });
        }
        store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v8');
      });
    }
    if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v9')) {
      store.transaction(() => {
        const state = store.load();
        for (const tenantId of new Set(state.users.map((user) => user.tenantId))) {
          const owner =
            state.users.find((user) => user.tenantId === tenantId) ||
            state.users.find((user) => user.tenantId === tenantId && user.enabled);
          if (!owner) continue;
          (store.demoMode ? recruitmentSamples : []).forEach((sample, index) => {
            store.put('hr_records', {
              id: stableId(store, `hr-oa_recruitment-sample-${tenantId}-${String(index + 1).padStart(2, '0')}`),
              type: 'oa_recruitment',
              tenantId,
              ownerId: owner.id,
              ...sample,
            });
          });
        }
        store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v9');
      });
    }
    if (!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('hr-v10')) {
      store.transaction(() => {
        const state = store.load();
        for (const role of state.roles) {
          const policy = role.policies?.oa_contract;
          if (!policy) continue;
          const fields = { ...policy.fields };
          fields.employeeId = {
            read: 'full',
            write: policy.actions?.some((action) => ['create', 'update'].includes(action)) || false,
          };
          store.put('roles', {
            ...role,
            policies: { ...role.policies, oa_contract: { ...policy, fields } },
          });
        }
        for (const row of state.hr_records) {
          if (row.type !== 'oa_contract' || row.employeeId) continue;
          const employee = state.employees.find(
            (item) => item.tenantId === row.tenantId && item.ownerId === row.ownerId,
          );
          store.put('hr_records', { ...row, employeeId: employee?.id || '' });
        }
        store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v10');
      });
    }
    return;
  }
  store.transaction(() => {
    const state = store.load();
    const fieldPolicy = (type, scope, actions, writable = true) => ({
      scope,
      actions,
      deptIds: [],
      fields: Object.fromEntries(
        Object.keys(HR_FIELDS[type]).map((field) => [
          field,
          { read: 'full', write: writable && HR_EDITABLE[type].includes(field) },
        ]),
      ),
    });
    for (const role of state.roles) {
      const policies = { ...role.policies };
      for (const type of Object.keys(HR_FIELDS)) {
        if (policies[type]) continue;
        if (role.system || (role.code || role.id).endsWith(':oa-hr')) {
          policies[type] = fieldPolicy(type, 'all', HR_ACTIONS[type]);
        } else if ((role.code || role.id) === 'manager') {
          policies[type] = fieldPolicy(
            type,
            'dept_tree',
            ['read', 'create', 'update', 'export'],
          );
        } else if ((role.code || role.id) === 'staff') {
          policies[type] = fieldPolicy(
            type,
            'self',
            type === 'oa_self_service' ? ['read', 'create', 'update'] : ['read'],
            type === 'oa_self_service',
          );
        } else {
          policies[type] = fieldPolicy(type, 'none', []);
        }
      }
      store.put('roles', { ...role, policies });
    }

    for (const tenantId of new Set(state.users.map((user) => user.tenantId))) {
      const user =
        state.users.find((item) => item.tenantId === tenantId && item.username === 'admin') ||
        state.users.find((item) => item.tenantId === tenantId);
      if (!user) continue;
      const base = {
        tenantId,
        ownerId: user.id,
            deptId: user.deptId,
        name: user.realName,
      };
      const sample = {
        oa_recruitment: { position: '前端工程师', phone: '13800000000', email: 'candidate@example.com', source: '内推', stage: 'interviewing', scheduledAt: '2026-12-01T10:00:00+08:00', interviewer: '张三', feedback: '技术面通过' },
        oa_onboarding: { position: '前端工程师', startDate: '2026-12-01', mentor: '张三', status: 'pending', materials: '身份证、学历证明' },
        oa_offboarding: { lastDate: '2026-12-31', reason: '个人发展', handoverTo: '张三', clearance: '无欠款', status: 'pending' },
        oa_payroll: { period: '2026-11', baseSalary: '12000', bonus: '2000', deduction: '0', socialInsurance: '1200', tax: '300', netPay: '12500', status: 'draft' },
        oa_performance: { period: '2026-Q4', goal: '完成核心模块开发', score: '92', rating: 'A', reviewer: '张三', status: 'pending' },
        oa_training: { trainer: '李四', startAt: '2026-12-05T09:00:00+08:00', endAt: '2026-12-05T12:00:00+08:00', score: '', status: 'planned' },
        oa_contract: {
          employeeId: state.employees.find(
            (item) => item.tenantId === tenantId && item.ownerId === user.id,
          )?.id || '',
          contractNo: 'HT-2026-001',
          contractType: '劳动合同',
          startDate: '2026-01-01',
          endDate: '2028-12-31',
          remindAt: '2028-11-30',
          status: 'active',
        },
        oa_organization: { parentId: 'company', manager: '张三', headcount: '20', description: '负责产品研发', status: 'active' },
        oa_self_service: { requestType: '在职证明', content: '请开具在职证明', submittedAt: '2026-11-25T09:00:00+08:00', handler: '', status: 'pending' },
        oa_notice: { category: '制度通知', content: '2026 年假规则更新', publishAt: '2026-11-25T09:00:00+08:00', status: 'draft' },
      };
      for (const [type, values] of Object.entries(store.demoMode ? sample : {})) {
        store.put('hr_records', {
          id: stableId(store, `hr-${type}-${tenantId}`),
          type,
          ...base,
          ...values,
        });
      }
      seedJobGrades(store, state, tenantId, user);
      ensureJobGradeCoverage(store, state, tenantId, user);
      (store.demoMode ? recruitmentSamples : []).forEach((sample, index) => {
        store.put('hr_records', {
          id: stableId(store, `hr-oa_recruitment-sample-${tenantId}-${String(index + 1).padStart(2, '0')}`),
          type: 'oa_recruitment',
          tenantId,
          ownerId: user.id,
          ...sample,
        });
      });
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v1');
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v10');
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('hr-v9');
  });
}
