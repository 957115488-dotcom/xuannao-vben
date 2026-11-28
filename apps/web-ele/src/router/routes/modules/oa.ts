import type { RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    name: 'Oa',
    path: '/oa',
    redirect: '/oa/organization',
    meta: { title: '人事 OA', icon: 'lucide:briefcase-business', order: -25 },
    children: [
      {
        name: 'OaOrganization',
        path: '/oa/organization',
        component: () => import('#/views/oa/organization.vue'),
        meta: { title: '组织架构', icon: 'lucide:network' },
      },
      {
        name: 'OaJobGrade',
        path: '/oa/job-grade',
        component: () => import('#/views/oa/job-grade.vue'),
        meta: { title: '岗位职级', icon: 'lucide:list-ordered' },
      },
      {
        name: 'OaRecruitment',
        path: '/oa/recruitment',
        component: () => import('#/views/oa/recruitment-onboarding.vue'),
        meta: { title: '招聘入职', icon: 'lucide:user-round' },
      },
      {
        name: 'OaOnboarding',
        path: '/oa/onboarding',
        redirect: '/oa/recruitment',
        meta: { title: '入职办理', hideInMenu: true, hideInTab: true },
      },
      {
        name: 'OaEmployees',
        path: '/oa/employees',
        component: () => import('#/views/oa/employees.vue'),
        meta: { title: '员工档案', icon: 'lucide:contact-round' },
      },
      {
        name: 'OaContract',
        path: '/oa/contract',
        component: () => import('#/views/oa/contract.vue'),
        meta: { title: '合同证照', icon: 'lucide:file-badge' },
      },
      {
        name: 'OaAttendance',
        path: '/oa/attendance',
        component: () => import('#/views/oa/attendance.vue'),
        meta: { title: '考勤记录', icon: 'lucide:calendar-check' },
      },
      {
        name: 'OaLeaves',
        path: '/oa/leaves',
        component: () => import('#/views/oa/leaves.vue'),
        meta: { title: '请假申请', icon: 'lucide:calendar-plus' },
      },
      {
        name: 'OaApprovals',
        path: '/oa/approvals',
        component: () => import('#/views/oa/approvals.vue'),
        meta: { title: '审批中心', icon: 'lucide:clipboard-check' },
      },
      {
        name: 'OaTraining',
        path: '/oa/training',
        component: () => import('#/views/oa/training.vue'),
        meta: { title: '培训管理', icon: 'lucide:graduation-cap' },
      },
      {
        name: 'OaPerformance',
        path: '/oa/performance',
        component: () => import('#/views/oa/performance.vue'),
        meta: { title: '绩效考核', icon: 'lucide:target' },
      },
      {
        name: 'OaPayroll',
        path: '/oa/payroll',
        component: () => import('#/views/oa/payroll.vue'),
        meta: { title: '薪酬福利', icon: 'lucide:banknote' },
      },
      {
        name: 'OaOffboarding',
        path: '/oa/offboarding',
        component: () => import('#/views/oa/offboarding.vue'),
        meta: { title: '离职办理', icon: 'lucide:user-minus' },
      },
      {
        name: 'OaSelfService',
        path: '/oa/self-service',
        component: () => import('#/views/oa/self-service.vue'),
        meta: { title: '员工自助', icon: 'lucide:life-buoy' },
      },
      {
        name: 'OaNotice',
        path: '/oa/notice',
        component: () => import('#/views/oa/notice.vue'),
        meta: { title: '通知消息', icon: 'lucide:bell' },
      },
      {
        name: 'OaReport',
        path: '/oa/report',
        component: () => import('#/views/oa/report.vue'),
        meta: { title: '报表分析', icon: 'lucide:chart-column' },
      },
    ],
  },
];
export default routes;
