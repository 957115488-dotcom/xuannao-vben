// Mirrors the application routes when Vben uses backend or mixed access mode.
export function rbacMenus(admin) {
  const menus = [
    {
      name: 'Oa',
      path: '/oa',
      redirect: '/oa/organization',
      meta: { title: '人事 OA', icon: 'lucide:briefcase-business', order: -25 },
      children: [
        {
          name: 'OaOrganization',
          path: '/oa/organization',
          component: '/oa/organization',
          meta: { title: '组织架构', icon: 'lucide:network' },
        },
        {
          name: 'OaJobGrade',
          path: '/oa/job-grade',
          component: '/oa/job-grade',
          meta: { title: '岗位职级', icon: 'lucide:list-ordered' },
        },
        {
          name: 'OaRecruitment',
          path: '/oa/recruitment',
          component: '/oa/recruitment',
          meta: { title: '招聘管理', icon: 'lucide:user-search' },
        },
        {
          name: 'OaOnboarding',
          path: '/oa/onboarding',
          component: '/oa/onboarding',
          meta: { title: '入职办理', icon: 'lucide:user-plus' },
        },
        {
          name: 'OaEmployees',
          path: '/oa/employees',
          component: '/oa/employees',
          meta: { title: '员工档案', icon: 'lucide:contact-round' },
        },
        {
          name: 'OaContract',
          path: '/oa/contract',
          component: '/oa/contract',
          meta: { title: '合同证照', icon: 'lucide:file-badge' },
        },
        {
          name: 'OaAttendance',
          path: '/oa/attendance',
          component: '/oa/attendance',
          meta: { title: '考勤记录', icon: 'lucide:calendar-check' },
        },
        {
          name: 'OaLeaves',
          path: '/oa/leaves',
          component: '/oa/leaves',
          meta: { title: '请假申请', icon: 'lucide:calendar-plus' },
        },
        {
          name: 'OaApprovals',
          path: '/oa/approvals',
          component: '/oa/approvals',
          meta: { title: '审批中心', icon: 'lucide:clipboard-check' },
        },
        {
          name: 'OaTraining',
          path: '/oa/training',
          component: '/oa/training',
          meta: { title: '培训管理', icon: 'lucide:graduation-cap' },
        },
        {
          name: 'OaPerformance',
          path: '/oa/performance',
          component: '/oa/performance',
          meta: { title: '绩效考核', icon: 'lucide:target' },
        },
        {
          name: 'OaPayroll',
          path: '/oa/payroll',
          component: '/oa/payroll',
          meta: { title: '薪酬福利', icon: 'lucide:banknote' },
        },
        {
          name: 'OaOffboarding',
          path: '/oa/offboarding',
          component: '/oa/offboarding',
          meta: { title: '离职办理', icon: 'lucide:user-minus' },
        },
        {
          name: 'OaSelfService',
          path: '/oa/self-service',
          component: '/oa/self-service',
          meta: { title: '员工自助', icon: 'lucide:life-buoy' },
        },
        {
          name: 'OaNotice',
          path: '/oa/notice',
          component: '/oa/notice',
          meta: { title: '通知消息', icon: 'lucide:bell' },
        },
        {
          name: 'OaReport',
          path: '/oa/report',
          component: '/oa/report',
          meta: { title: '报表分析', icon: 'lucide:chart-column' },
        },
      ],
    },
    {
      name: 'RbacConsole',
      path: '/rbac',
      redirect: '/rbac/resources',
      component: '/rbac/index',
      meta: { title: '数据资源', hideInMenu: true, hideInTab: true },
    },
    {
      name: 'RbacResources',
      path: '/rbac/resources',
      component: '/rbac/resources',
      meta: { title: '数据资源', icon: 'lucide:database', order: -20 },
    },
  ];
  if (!admin) return menus;
  return [
    ...menus,
    {
      name: 'RbacAccess',
      path: '/rbac/access',
      redirect: '/rbac/access/roles',
      meta: { title: '权限管理', icon: 'lucide:shield-check', order: -30 },
      children: [
        {
          name: 'RbacRoles',
          path: '/rbac/access/roles',
          component: '/rbac/roles',
          meta: { title: '角色权限', icon: 'lucide:badge-check' },
        },
        {
          name: 'RbacGrants',
          path: '/rbac/access/grants',
          component: '/rbac/grants',
          meta: { title: '资源授权', icon: 'lucide:key-round' },
        },
      ],
    },
    {
      name: 'RbacOrganization',
      path: '/rbac/organization',
      redirect: '/rbac/organization/users',
      meta: { title: '组织管理', icon: 'lucide:users', order: -40 },
      children: [
        {
          name: 'RbacUsers',
          path: '/rbac/organization/users',
          component: '/rbac/users',
          meta: { title: '用户管理', icon: 'lucide:user-round' },
        },
        {
          name: 'RbacDepartments',
          path: '/rbac/organization/departments',
          component: '/rbac/depts',
          meta: { title: '部门管理', icon: 'lucide:network' },
        },
      ],
    },
    {
      name: 'RbacAudit',
      path: '/rbac/audit',
      component: '/rbac/audit',
      meta: { title: '审计记录', icon: 'lucide:scroll-text', order: -10 },
    },
  ];
}
