// Reuse the existing, scope-protected pages. Employee access is presented as
// self-service; it must not look like an HR or administrative management grant.
export function employeeServiceMenus(routes, can, officeOperator) {
  const groups = new Map();
  const move = (route, group, title = route.meta.title) => {
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({ ...route, meta: { ...route.meta, title, employeeTitle: title } });
  };
  const personal = {
    employees: ['个人资料', '我的档案', 'employee'],
    contract: ['个人资料', '我的合同证照', 'contract'],
    attendance: ['考勤与绩效', '我的考勤', 'attendance'],
    performance: ['考勤与绩效', '我的绩效', 'performance'],
    training: ['学习与通知', '我的培训', 'training'],
    notice: ['学习与通知', '我的通知', 'notice'],
    'self-service': ['个人申请', '人事服务申请', 'self_service'],
  };
  const common = {
    leaves: ['个人申请', '请假申请'],
    'my-payslips': ['个人资料', '我的工资条'],
    'my-training-exams': ['学习与通知', '我的考试'],
  };
  const references = {
    organization: ['公司信息', '公司组织架构', 'organization'],
    'job-grade': ['公司信息', '岗位职级说明', 'job_grade'],
    'performance-standards': ['考勤与绩效', '岗位绩效标准', 'performance_standard'],
  };
  const office = {
    officedocuments: ['公司信息', '制度与文件'],
    purchases: ['办公申请', '采购申请'],
    requisitions: ['办公申请', '领用申请'],
    services: ['办公申请', '办公服务申请'],
    meetings: ['办公申请', '会议预约'],
    seals: ['办公申请', '用印申请'],
    assets: ['个人资料', '我的资产'],
    handovers: ['个人资料', '我的行政交接'],
  };
  const process = route => {
    if (route.children) {
      const children = route.children.flatMap(process);
      if (!children.some(child => !child.meta?.hideInMenu)) return [];
      const first = children.find(r => !r.meta?.hideInMenu) || children[0];
      return [{ ...route, children, redirect: first.redirect || first.path }];
    }
    const key = route.path.split('/').at(-1);
    if (route.path.startsWith('/oa/')) {
      if (common[key]) { move(route, ...common[key]); return []; }
      const ref = references[key];
      if (ref && !['create', 'update'].some(action => can(`oa_${ref[2]}`, action, true))) {
        move(route, ref[0], ref[1]); return [];
      }
      const item = personal[key];
      if (item && !can(`oa_${item[2]}`, 'read', true)) {
        move(route, item[0], item[1]); return [];
      }
      if (['probation', 'offboarding'].includes(key) && !can(`oa_${key === 'probation' ? 'onboarding' : key}`, 'read', true)) return [];
    }
    if (route.path.startsWith('/business/office/')) {
      if (['supplies', 'rooms', 'sealregister'].includes(key) && !officeOperator) return [];
      const item = office[key];
      const manage = ['create', 'update', 'approve'].some(action => can(`biz_${key}`, action, true));
      if (item && !manage && (key === 'officedocuments' || !can(`biz_${key}`, 'read', true))) {
        move(route, ...item); return [];
      }
    }
    if (route.path.startsWith('/business/finance/')) {
      const personalFinance = { expenses: ['报销申请', 'bill'], loans: ['借款申请', 'bill'], partners: ['我的收款信息', 'partner'] }[key];
      if (personalFinance && !can(`fin_${personalFinance[1]}`, 'read', true)) {
        move(route, '费用申请', personalFinance[0]); return [];
      }
      if (key === 'subjects' && !['create', 'update'].some(action => can('fin_subject', action, true))) return [];
    }
    return [route];
  };
  const result = routes.flatMap(process);
  if (groups.size) {
    const children = [...groups].map(([title, children], index) => ({
      name: `EmployeeServiceGroup${index}`, path: `/employee-services/group-${index}`,
      redirect: children[0].path, meta: { title, icon: 'lucide:folder' }, children,
    }));
    result.push({ name: 'EmployeeServices', path: '/employee-services', redirect: children[0].redirect,
      meta: { title: '员工服务', icon: 'lucide:contact-round', order: -85 }, children });
  }
  // A department lead may see their team's records without becoming HR staff.
  const hr = result.find(route => route.name === 'Oa');
  if (hr && !can('oa_employee', 'update', true) && !can('oa_recruitment', 'create', true)) hr.meta = { ...hr.meta, title: '团队事务' };
  return result;
}
