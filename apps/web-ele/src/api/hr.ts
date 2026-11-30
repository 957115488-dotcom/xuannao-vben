import { requestClient } from '#/api/request';

export type HrFieldType =
  | 'text'
  | 'number'
  | 'date'
  | 'datetime'
  | 'select'
  | 'textarea'
  | 'readonly';

export interface HrField {
  label: string;
  type: HrFieldType;
  required?: boolean;
  options?: Record<string, string>;
}

export interface HrModule {
  type: string;
  title: string;
  description: string;
  fields: Record<string, HrField>;
  statusOptions: Record<string, string>;
}

const readonly = (label: string): HrField => ({ label, type: 'readonly' });
const text = (label: string, required = false): HrField => ({ label, type: 'text', required });
const number = (label: string, required = false): HrField => ({ label, type: 'number', required });
const date = (label: string, required = false): HrField => ({ label, type: 'date', required });
const datetime = (label: string, required = false): HrField => ({ label, type: 'datetime', required });
const textarea = (label: string, required = false): HrField => ({ label, type: 'textarea', required });
const select = (label: string, options: Record<string, string>, required = false): HrField => ({
  label,
  type: 'select',
  options,
  required,
});
const status = (options: Record<string, string>): HrField => ({ label: '状态', type: 'select', required: true, options });

export const fallbackContractTypes = ['劳动合同', '劳务合同', '实习协议', '保密协议', '其他合同'];
export const fallbackContractTypeOptions = Object.fromEntries(
  fallbackContractTypes.map((type) => [type, type]),
);

export const hrModules: Record<string, HrModule> = {
  recruitment: {
    type: 'oa_recruitment',
    title: '招聘管理',
    description: '维护招聘岗位、候选人、面试安排和录用进度。',
    statusOptions: { open: '招聘中', interviewing: '面试中', offered: '已发 offer', hired: '已录用', rejected: '已淘汰' },
    fields: {
      adminHandoverStatus: readonly('行政准备进度'),
      name: text('候选人', true),
      deptId: text('所属部门'),
      ownerId: readonly('关联账号'),
      position: text('招聘岗位', true),
      phone: text('联系电话', true),
      email: text('邮箱'),
      source: select('招聘来源', {
        内推: '内推',
        招聘网站: '招聘网站',
        猎头: '猎头',
        校园招聘: '校园招聘',
        主动投递: '主动投递',
        其他: '其他',
      }),
      stage: status({ open: '招聘中', interviewing: '面试中', offered: '已发 offer', hired: '已录用', rejected: '已淘汰' }),
      scheduledAt: datetime('面试时间'),
      interviewer: text('面试官'),
      feedback: textarea('面试反馈'),
    },
  },
  onboarding: {
    type: 'oa_onboarding',
    title: '入职办理',
    description: '跟踪新员工入职材料、带教人和入职进度。',
    statusOptions: { pending: '待办理', processing: '办理中', completed: '已完成' },
    fields: {
      adminHandoverStatus: readonly('行政准备进度'),
      name: text('员工姓名', true),
      deptId: readonly('部门'),
      ownerId: readonly('关联账号'),
      position: text('岗位', true),
      startDate: date('入职日期', true),
      mentor: text('带教人'),
      status: status({ pending: '待办理', processing: '办理中', completed: '已完成' }),
      materials: textarea('入职材料'),
    },
  },
  offboarding: {
    type: 'oa_offboarding',
    title: '离职办理',
    description: '管理离职交接、清算和流程状态。',
    statusOptions: { pending: '待办理', processing: '办理中', completed: '已完成', cancelled: '已撤销' },
    fields: {
      adminHandoverStatus: readonly('行政交接进度'),
      name: text('员工姓名', true),
      deptId: readonly('部门'),
      ownerId: readonly('关联账号'),
      lastDate: date('最后工作日', true),
      reason: textarea('离职原因', true),
      handoverTo: text('交接人'),
      clearance: text('离职清算'),
      status: status({ pending: '待办理', processing: '办理中', completed: '已完成', cancelled: '已撤销' }),
    },
  },
  payroll: {
    type: 'oa_payroll',
    title: '薪资福利',
    description: '维护薪资档案、月度工资批次与个人工资条。',
    statusOptions: { draft: '草稿', confirmed: '已确认', paid: '已发放' },
    fields: {
      name: text('员工姓名', true),
      deptId: readonly('部门'),
      ownerId: readonly('关联账号'),
      period: text('薪资周期', true),
      baseSalary: number('基本薪资', true),
      allowance: number('固定津贴'),
      performanceBase: number('绩效基数'),
      housingFund: number('公积金'),
      bonus: number('奖金'),
      deduction: number('扣款'),
      socialInsurance: number('社保'),
      tax: number('个税'),
      netPay: number('实发工资', true),
      status: status({ draft: '草稿', confirmed: '已确认', paid: '已发放' }),
    },
  },
  'performance-standards': {
    type: 'oa_performance_standard', title: '岗位考核标准', description: '维护岗位考核指标、权重与评级规则。', statusOptions: { draft: '草稿', active: '已启用', inactive: '已停用' },
    fields: { name: text('标准名称', true), position: text('适用岗位', true), goal: textarea('考核目标', true), indicators: textarea('考核指标', true), ratingRules: textarea('评级规则', true), status: status({ draft: '草稿', active: '已启用', inactive: '已停用' }), deptId: readonly('部门'), ownerId: readonly('维护人') },
  },
  performance: {
    type: 'oa_performance',
    title: '绩效考核',
    description: '管理考核目标、评分、评级和考核人。',
    statusOptions: { pending: '待考核', processing: '考核中', reviewing: '待确认', completed: '已完成', cancelled: '已作废' },
    fields: {
      name: readonly('员工姓名'),
      employeeId: text('考核员工', true),
      standardId: text('考核标准'),
      standardName: readonly('标准名称'),
      standardVersion: readonly('标准版本'),
      ratingRules: readonly('评级规则'),
      reviewerId: text('考核人账号', true),
      indicators: textarea('考核指标', true),
      reviewComment: textarea('考核评语'),
      confirmationNote: readonly('结果确认意见'),
      confirmedAt: readonly('确认时间'),
      deptId: readonly('部门'),
      ownerId: readonly('关联账号'),
      period: text('考核周期', true),
      goal: textarea('考核目标', true),
      score: number('评分'),
      rating: text('评级'),
      reviewer: text('考核人'),
      status: status({ pending: '待考核', processing: '考核中', reviewing: '待确认', completed: '已完成', cancelled: '已作废' }),
    },
  },
  training: {
    type: 'oa_training',
    title: '培训管理',
    description: '统筹培训计划、组织实施与培训结果。',
    statusOptions: { planned: '已计划', ongoing: '进行中', completed: '已完成', cancelled: '已取消' },
    fields: {
      assessmentType: select('考核方式', {none:'无需考试',exam:'需要考试'},true),
      name: text('课程名称', true),
      deptId: readonly('部门'),
      ownerId: readonly('关联账号'),
      trainer: text('讲师', true),
      startAt: datetime('开始时间', true),
      endAt: datetime('结束时间', true),
      score: number('历史成绩'),
      location: text('培训地点或会议链接'),
      objective: textarea('培训目标'),
      participants: textarea('参训名单与结果'),
      materials: textarea('培训资料'),
      summary: textarea('培训总结'),
      status: status({ planned: '已计划', ongoing: '进行中', completed: '已完成', cancelled: '已取消' }),
    },
  },
  contract: {
    type: 'oa_contract',
    title: '合同证照',
    description: '维护员工合同、证照和到期提醒。',
    statusOptions: { active: '生效中', expiring: '即将到期', expired: '已到期' },
    fields: {
      name: text('合同名称', true),
      deptId: readonly('部门'),
      ownerId: readonly('关联账号'),
      employeeId: text('员工', true),
      contractNo: text('合同编号', true),
      contractType: select('合同类型', fallbackContractTypeOptions, true),
      startDate: date('开始日期', true),
      endDate: date('结束日期', true),
      remindAt: date('提醒日期'),
      status: select('状态', { active: '生效中', expiring: '即将到期', expired: '已到期' }),
    },
  },
  organization: {
    type: 'oa_organization',
    title: '组织架构',
    description: '维护部门层级、负责人和编制。',
    statusOptions: { active: '正常', inactive: '停用' },
    fields: {
      name: text('部门名称', true),
      deptId: readonly('所属公司'),
      ownerId: readonly('关联账号'),
      parentId: text('上级部门', true),
      manager: text('负责人', true),
      headcount: number('编制人数'),
      description: textarea('部门职责'),
      status: status({ active: '正常', inactive: '停用' }),
    },
  },
  'job-grade': {
    type: 'oa_job_grade',
    title: '岗位职级',
    description: '维护岗位职级类型、薪资带宽和任职要求。',
    statusOptions: { active: '正常', inactive: '停用' },
    fields: {
      name: text('岗位名称', true),
      deptId: readonly('部门'),
      ownerId: readonly('关联账号'),
      code: text('职级编码', true),
      category: select('类型', { 管理岗: '管理岗', 技术岗: '技术岗' }, true),
      salaryBand: text('薪资带宽'),
      requirements: textarea('任职要求'),
      status: status({ active: '正常', inactive: '停用' }),
    },
  },
  'self-service': {
    type: 'oa_self_service',
    title: '员工自助',
    description: '员工提交证明、变更和咨询类申请。',
    statusOptions: { pending: '待处理', processing: '处理中', completed: '已完成', rejected: '已驳回', cancelled: '已撤回' },
    fields: {
      name: text('申请标题', true),
      deptId: readonly('部门'),
      ownerId: readonly('关联账号'),
      requestType: select('申请类型', { '在职证明': '在职证明', '收入证明': '收入证明', '信息变更': '信息变更', '人事咨询': '人事咨询', '其他': '其他' }, true),
      content: textarea('申请内容', true),
      applicant: readonly('申请人'),
      materials: readonly('申请附件'),
      result: readonly('办理结果'),
      resultMaterials: readonly('结果附件'),
      handledAt: readonly('办理时间'),
      handlerId: readonly('处理人账号'),
      history: readonly('办理记录'),
      submittedAt: datetime('提交时间'),
      handler: text('处理人'),
      status: status({ pending: '待处理', processing: '处理中', completed: '已完成' }),
    },
  },
  notice: {
    type: 'oa_notice',
    title: '通知消息',
    description: '发布人事制度、活动和公告通知。',
    statusOptions: { draft: '草稿', published: '已发布', archived: '已归档' },
    fields: {
      name: text('通知标题', true),
      deptId: readonly('部门'),
      ownerId: readonly('关联账号'),
      category: select('通知分类', { '制度通知': '制度通知', '人事通知': '人事通知', '活动通知': '活动通知', '系统公告': '系统公告', '其他': '其他' }, true),
      audienceType: select('接收群体', { all: '全体在职员工', departments: '指定部门', employees: '指定员工' }, true),
      audienceIds: text('接收对象'),
      content: textarea('通知内容', true),
      materials: readonly('通知附件'),
      publishAt: datetime('发布时间'),
      status: status({ draft: '草稿', published: '已发布', archived: '已归档' }),
    },
  },
};

export const hrFieldLabels: Record<string, Record<string, string>> =
  Object.fromEntries(
    Object.values(hrModules).map((module) => [
      module.type,
      Object.fromEntries(
        Object.entries(module.fields).map(([field, config]) => [field, config.label]),
      ),
    ]),
  );

export const hrTypeLabels: Record<string, string> = Object.fromEntries(
  Object.values(hrModules).map((module) => [module.type, module.title]),
);

export const hrActionKeys: Record<string, string[]> = Object.fromEntries(
  Object.values(hrModules).map((module) => [
    module.type,
    module.type === 'oa_payroll' ? ['read', 'create', 'update', 'approve', 'pay', 'publish', 'export'] : module.type === 'oa_self_service' ? ['read', 'create', 'update', 'process', 'export'] : ['read', 'create', 'update', 'export'],
  ]),
);

export interface HrRow {
  id: string;
  type: string;
  [key: string]: any;
  _access: {
    fields: Record<string, string>;
    writable: string[];
    canExport: boolean;
  };
  _attachments?: HrAttachment[];
}

export interface HrAttachment {
  id: string;
  employeeId: string;
  contractId?: string;
  category: string;
  name: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}

export interface HrOnboardingResult {
  id: string;
  username: string;
  initialPassword: string;
  recruitmentId: string;
  contractId: string;
  contractIds: string[];
  attachments: HrAttachment[];
}

export const hrApi = {
  list: (kind: string, params: Record<string, unknown>) =>
    requestClient.get<{ items: HrRow[]; total: number }>(`/oa/hr/${kind}`, { params }),
  save: (kind: string, id: string, body: unknown) =>
    id
      ? requestClient.put(`/oa/hr/${kind}/${id}`, body)
      : requestClient.post(`/oa/hr/${kind}`, body),
  onboard: (id: string, body: unknown) =>
    requestClient.post<HrOnboardingResult>(`/oa/hr/recruitment/${id}/onboard`, body),
  createPosition: (body: { category: string; deptId: string; name: string }) =>
    requestClient.post('/oa/hr/job-grade/position', body),
  export: (kind: string, params: Record<string, unknown>) =>
    requestClient.get<HrRow[]>(`/oa/hr/${kind}/export`, { params }),
};
