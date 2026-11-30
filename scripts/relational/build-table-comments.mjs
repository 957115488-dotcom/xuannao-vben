import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import schema from '../../apps/rbac-server/relational/schema.json' with { type: 'json' };
import modules from '../../apps/web-ele/src/views/business/modules.json' with { type: 'json' };

const labels = {
  ...Object.fromEntries(modules.map(m => [m.type, '业务管理：' + m.title])),
  users: '权限管理：登录账号', roles: '权限管理：角色', departments: '权限管理：部门树',
  documents: '资源管理：文档', customers: '客户管理：客户档案', projects: '项目管理：项目档案',
  resource_grants: '权限管理：资源专项授权', employees: '人事管理：员工档案',
  attendance: '考勤管理：每日考勤记录', leave_requests: '考勤管理：请假申请',
  payroll_grade_standard: '薪资管理：职级薪资标准', payroll_profile: '薪资管理：员工定薪档案',
  payroll_batch: '薪资管理：工资核算与发放批次',
  fin_invoice: '财务核算：发票台账', fin_journal: '财务核算：会计凭证',
  fin_statement: '财务核算：银行流水与对账', fin_partner: '财务核算：往来单位',
  fin_bill: '财务核算：应收应付单据', fin_account: '财务核算：资金账户',
  fin_budget: '财务核算：费用预算', fin_payment: '财务核算：收付款与核销',
  fin_period: '财务核算：会计期间与结账', fin_subject: '财务核算：会计科目',
  training_exam: '培训考试：考试安排', training_paper: '培训考试：试卷',
  training_attempt: '培训考试：考生答卷与成绩', training_report: '培训管理：员工培训报告',
  office_event: '行政管理：办公办理事件与库存变动流水', employee_change: '人事管理：员工异动申请',
  oa_training: '培训管理：培训计划', oa_performance_standard: '绩效管理：考核标准',
  oa_performance: '绩效管理：员工考核', oa_contract: '人事管理：员工合同与证照',
  oa_job_grade: '人事管理：岗位职级', oa_notice: '人事管理：通知公告',
  oa_offboarding: '人事管理：离职办理', oa_onboarding: '人事管理：入职办理',
  oa_organization: '人事管理：组织编制与负责人', oa_payroll: '人事管理：薪酬福利记录',
  oa_recruitment: '人事管理：招聘记录', oa_report: '人事管理：报表记录（历史兼容）',
  oa_self_service: '人事管理：员工自助申请', user_notification: '消息中心：用户通知',
  attachments: '附件管理：文件元数据与业务关联（文件正文存磁盘）',
};
const parts = {
  acceptanceItems: '验收项目', acceptanceRounds: '验收轮次', actions: '允许操作', adjustments: '调整记录',
  after: '变更后快照', allocations: '核销分配', amendmentHistory: '合同调整历史', answers: '答案',
  appliedPlan: '生效计划快照', assetIds: '关联资产', assignmentHistory: '负责人分派历史',
  attendance: '考勤核算依据', audienceIds: '接收人员', baseline: '原始基线快照', before: '变更前快照',
  caseSnapshot: '测试用例快照', conditionConfirmation: '回款条件确认', contacts: '联系人',
  deptIds: '数据范围部门', details: '逐题评分明细', editorIds: '可编辑人员', employeeIds: '参试员工',
  examConfig: '考试配置', fields: '字段读写权限', files: '附件信息', followups: '跟进记录', history: '操作历史',
  indicators: '考核指标', items: '项目明细', leaves: '请假核算依据', legacySnapshot: '历史数据快照',
  lines: '核算明细', materials: '材料信息', memberIds: '参与成员', notesLog: '备注记录', options: '题目选项',
  participants: '培训参加人员', partnerSnapshot: '往来单位快照', payment: '发放信息',
  paymentHistory: '发放历史', paymentPlans: '付款计划', performance: '绩效核算依据', planHistory: '计划变更历史',
  policies: '资源权限策略', query: '跳转页面参数', questions: '试题', ratingRules: '评级规则',
  reminderHistory: '催款提醒历史', requirementIds: '关联需求', resultMaterials: '办理结果材料',
  reviews: '阅卷记录', roleIds: '角色分配关联', roles: '角色名称列表', salaryAfter: '异动后薪资快照',
  salaryBefore: '异动前薪资快照', source: '核算来源快照', targets: '考试目标名单', tasks: '交接任务',
  value: '作答选项值', versions: '生效版本', warnings: '核算提示',
};
const overrides = {
  training_paper_questions_answers: '参考答案', training_exam_questions_answers: '参考答案',
  training_attempt_answers: '考生作答', fin_journal_lines: '借贷分录', payroll_batch_lines: '员工工资明细',
  users_roles: '兼容角色名称列表（正式角色分配见 user_roles）',
};
const comments = {};
for (const table of schema.tables) {
  const [key, ...segments] = table.path.split('.');
  const root = schema.roots.find(r => r.key === key);
  assert(root && labels[root.table], 'Missing business label: ' + table.path);
  if (!table.parent) { comments[table.name] = labels[root.table] + '主表'; continue; }
  const trail = segments.map((part, index) => {
    const owner = schema.tables.find(t => t.path === [key, ...segments.slice(0, index + 1)].join('.'));
    const label = overrides[owner?.name] || parts[part];
    assert(label, 'Missing relation label: ' + part); return label;
  });
  comments[table.name] = `${labels[root.table]}／${trail.join('／')}；所属表：${table.parent}`;
}
Object.assign(comments, {
  sessions: '系统：登录会话；保存令牌摘要、账号关联及过期时间',
  login_attempts: '安全：登录失败次数与临时锁定',
  audit: '审计：用户操作与访问拒绝日志',
  module_migrations: '系统：已执行的业务升级标记，防止重复初始化',
  data_dictionary_items: '基础数据：租户业务字典选项（类型、编码、名称及排序）',
  relational_schema: '系统：数据库结构版本与字段映射指纹',
  storage_revision: '系统：数据提交版本号，用于跨连接缓存刷新',
  migration_reference_issues: '迁移维护：历史失效引用登记及原始标识；约束豁免依据',
  record_keys: '系统：幂等业务键与雪花记录 ID 对照，防止重复生成通知等记录',
});
assert.equal(Object.keys(comments).length, 308);
writeFileSync('apps/rbac-server/relational/table-comments.json', JSON.stringify(comments, null, 2) + '\n');
console.log('Generated Chinese table comments:', Object.keys(comments).length);
