import navigation from '../web-ele/src/router/business-navigation.json' with { type: 'json' };
import { completeFinanceRead } from './finance-policy.mjs';
import { userRoles } from './engine.mjs';
import { officeOperator } from './office-rules.mjs';
import { employeeServiceMenus } from './employee-service-menus.mjs';

const oaPages = {
  organization: 'organization', 'job-grade': 'job_grade', employees: 'employee', recruitment: 'recruitment',
  onboarding: 'onboarding', probation: 'onboarding', 'employee-changes': 'employee', contract: 'contract', offboarding: 'offboarding',
  attendance: 'attendance', approvals: 'leave', leaves: 'leave', 'performance-standards': 'performance_standard', performance: 'performance',
  'salary-standards': 'payroll', 'salary-profiles': 'payroll', 'payroll-batches': 'payroll', 'payroll-approvals': 'payroll', 'payroll-payments': 'payroll',
  'payroll-history': 'payroll', payroll: 'payroll', 'my-payslips': 'payroll', 'self-service': 'self_service', notice: 'notice',
};
const financePages = { expenses:'bill', loans:'bill', receivables:'bill', payables:'bill', payments:'payment', invoices:'invoice', budgets:'budget', journals:'journal', statements:'statement', periods:'period', reports:'journal', partners:'partner', accounts:'account', subjects:'subject' };

export function authorizedMenus(state, actor) {
  if (!actor?.enabled) return [];
  const roles = userRoles(state, actor);
  if (roles.some(r => r.system)) return rbacMenus(true);
  const can = (type, action = 'read', broad = false) => roles.some(r => {
    const p = r.policies?.[type];
    return p && completeFinanceRead(type, p) && p.scope !== 'none' && (!broad || !['self','published','finance_source','assigned_review'].includes(p.scope)) && p.actions?.includes(action);
  });
  const hasGrant = type => state.grants?.some(g => g.tenantId === actor.tenantId && g.enabled && (!g.expiresAt || Date.parse(g.expiresAt) > Date.now()) && g.actions.includes('read') && (g.subjectType === 'user' ? g.subjectId === actor.id : roles.some(r => r.id === g.subjectId)) && state.resources?.some(r => r.id === g.resourceId && r.type === type && r.tenantId === actor.tenantId));
  const leaf = route => {
    const path = route.path, key = path.split('/').at(-1);
    if (path === '/workbench') return true;
    if (route.meta?.authority?.includes('super')) return false;
    if (route.meta?.resourceType) return can(route.meta.resourceType) || hasGrant(route.meta.resourceType);
    if (route.meta?.businessModule) {
      const action = key.endsWith('-approvals') ? 'approve' : key === 'invoice-issue' ? 'settle' : 'read';
      return can(`biz_${route.meta.businessModule}`, action);
    }
    if (path.startsWith('/oa/')) {
      const type = `oa_${key.includes('training') ? 'training' : oaPages[key]}`;
      if (key === 'approvals') return can(type, 'approve');
      if (key === 'payroll-approvals') return can(type, 'approve', true);
      if (key === 'payroll-payments') return can(type, 'pay', true);
      if (['salary-standards','salary-profiles','payroll-batches','payroll-history','payroll'].includes(key)) return can(type, 'read', true);
      if (key.startsWith('training-')) return can(type, 'update', true) || can(type, 'create', true);
      if (key === 'employee-changes') return can(type, 'update', true);
      return can(type);
    }
    if (path.startsWith('/business/finance/')) return can(`fin_${financePages[key]}`, 'read', !['expenses','loans','partners','budgets'].includes(key));
    if (path.startsWith('/business/customer/')) return can('customer') || hasGrant('customer');
    if (path === '/rbac/resources') return ['project','customer','document'].some(t => can(t) || hasGrant(t));
    return false;
  };
  const filter = routes => routes.flatMap(route => {
    if (route.meta?.authority?.includes('super')) return [];
    if (route.children) {
      const children = filter(route.children);
      if (!children.length) return [];
      const first = children.find(r => !r.meta?.hideInMenu) || children[0];
      return [{ ...structuredClone(route), children, redirect: first.redirect || first.path }];
    }
    // Alias routes are resolved only after their actual targets have been filtered.
    return leaf(route) || route.redirect ? [structuredClone(route)] : [];
  });
  const result = employeeServiceMenus(filter(navigation), can, officeOperator(state, actor));
  const paths = new Set();
  const collect = routes => { for (const r of routes) { paths.add(r.path); if (r.children) collect(r.children); } };
  collect(result);
  const prune = routes => routes.filter(r => !r.redirect || paths.has(r.redirect)).map(r => ({ ...r, ...(r.children ? { children: prune(r.children) } : {}) }));
  return prune(result);
}

// Frontend and backend access modes share the same navigation and page mapping.
export function rbacMenus(admin) {
  function filter(routes) {
    return routes
      .filter((route) => admin || !route.meta?.authority?.includes('super'))
      .map((route) => ({
        ...structuredClone(route),
        ...(route.children ? { children: filter(route.children) } : {}),
      }));
  }
  return filter(navigation);
}
