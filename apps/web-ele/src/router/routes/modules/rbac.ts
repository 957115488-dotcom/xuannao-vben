import type { RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    name: 'RbacConsole',
    path: '/rbac',
    redirect: '/rbac/resources',
    meta: { title: '数据资源', hideInMenu: true, hideInTab: true },
  },
  {
    name: 'RbacResources',
    path: '/rbac/resources',
    component: () => import('#/views/rbac/resources.vue'),
    meta: { title: '数据资源', icon: 'lucide:database', order: -20 },
  },
  {
    name: 'RbacAccess',
    path: '/rbac/access',
    redirect: '/rbac/access/roles',
    meta: {
      title: '权限管理',
      icon: 'lucide:shield-check',
      order: -30,
      authority: ['super'],
    },
    children: [
      {
        name: 'RbacRoles',
        path: '/rbac/access/roles',
        component: () => import('#/views/rbac/roles.vue'),
        meta: {
          title: '角色权限',
          icon: 'lucide:badge-check',
          authority: ['super'],
        },
      },
      {
        name: 'RbacGrants',
        path: '/rbac/access/grants',
        component: () => import('#/views/rbac/grants.vue'),
        meta: {
          title: '资源授权',
          icon: 'lucide:key-round',
          authority: ['super'],
        },
      },
    ],
  },
  {
    name: 'RbacOrganization',
    path: '/rbac/organization',
    redirect: '/rbac/organization/users',
    meta: {
      title: '组织管理',
      icon: 'lucide:users',
      order: -40,
      authority: ['super'],
    },
    children: [
      {
        name: 'RbacUsers',
        path: '/rbac/organization/users',
        component: () => import('#/views/rbac/users.vue'),
        meta: {
          title: '用户管理',
          icon: 'lucide:user-round',
          authority: ['super'],
        },
      },
      {
        name: 'RbacDepartments',
        path: '/rbac/organization/departments',
        component: () => import('#/views/rbac/depts.vue'),
        meta: {
          title: '部门管理',
          icon: 'lucide:network',
          authority: ['super'],
        },
      },
    ],
  },
  {
    name: 'RbacAudit',
    path: '/rbac/audit',
    component: () => import('#/views/rbac/audit.vue'),
    meta: {
      title: '审计记录',
      icon: 'lucide:scroll-text',
      order: -10,
      authority: ['super'],
    },
  },
];
export default routes;
