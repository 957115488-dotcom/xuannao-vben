import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rbacMenus } from '../menus.mjs';

const flatten = (routes) =>
  routes.flatMap((route) => [route, ...flatten(route.children || [])]);

test('product design and development are separate roots with stable business links and permissions', () => {
  for (const admin of [false, true]) {
    const menus = rbacMenus(admin);
    const product = menus.find(route => route.name === 'ProductDesign');
    const research = menus.find(route => route.name === 'Research');
    assert.equal(product.meta.title, '产品设计');
    assert.equal(research.meta.title, '研发管理');
    assert(product.meta.order < research.meta.order);
    assert.equal(product.redirect, '/business/product/productportfolio');
    assert.equal(research.redirect, '/business/research/tasks');
    assert.deepEqual(product.children.map(group => group.meta.title), ['产品规划', '用户与市场研究', '需求管理', '方案与设计', '评审与交接', '验证与复盘']);
    assert.deepEqual(research.children.map(group => group.meta.title), ['需求承接与迭代','技术设计与开发','测试与质量','构建与发布','故障与持续改进']);
    const productPages = flatten(product.children).filter(route => route.component);
    const researchPages = flatten(research.children).filter(route => route.component);
    assert.deepEqual(productPages.map(route => route.meta.businessModule), ['productportfolio','productroadmaps','userresearch','competitoranalyses','productfeedback','requirements','productdocs','productprototypes','productreviews','producthandoffs','productexperiments','productretrospectives']);
    assert.deepEqual(researchPages.map(route => route.path.split('/').at(-1)), ['research-intake','iterations','iteration-board','techdesigns','tasks','codereviews','testcases','testruns','defects','buildruns','environments','deployments','releases','incidents','techdebts','improvements','engineering-metrics']);
    assert(!researchPages.some(route=>route.meta.title.includes('工作台')));
    for (const route of [...productPages, ...researchPages.filter(r=>!['research-intake','iteration-board','engineering-metrics'].some(k=>r.path.endsWith('/'+k)))]) {
      assert.equal(route.path, `/business/${researchPages.includes(route)||route.meta.businessModule==='requirements'?'research':'product'}/${route.meta.businessModule}`);
      assert.equal(route.component, `/business/pages/${route.meta.businessModule}`);
    }
    assert(!flatten(menus).some(route => route.meta.title === '产品与研发'));
  }
});

test('sales separates catalogue, approvals, handoff, invoicing, collections and performance',()=>{
  const sales=flatten(rbacMenus(true)).find(route=>route.name==='Sales');
  assert.deepEqual(sales.children.map(group=>group.meta.title),['销售基础','销售过程','报价管理','商务审批','合同与交接','开票管理','回款管理','目标与业绩']);
  const routes=flatten(sales.children),paths=new Set(routes.map(route=>route.path));
  for(const page of ['salesproducts','priceplans','quote-versions','quote-approvals','contract-approvals','discountrequests','discount-approvals','saleshandoffs','contract-signing','contract-fulfilment','invoice-requests','invoice-approvals','invoice-issue','invoice-progress','collection-ledger','collection-overdue','performance-report'])assert(paths.has('/business/sales/'+page),page);
  assert(!routes.some(route=>route.meta.title==='销售工作台'));
});

test('business navigation resolves every page and redirect, preserving legacy OA addresses', () => {
  const routes = flatten(rbacMenus(true));
  const paths = new Set(routes.map((route) => route.path));
  assert.equal(paths.size, routes.length, 'route paths must be unique');
  assert.equal(
    new Set(routes.map((route) => route.name)).size,
    routes.length,
    'route names must be unique',
  );
  for (const route of routes) {
    if (route.component)
      assert.ok(
        existsSync(
          new URL(
            `../../web-ele/src/views${route.component}.vue`,
            import.meta.url,
          ),
        ),
        `Missing page for ${route.path}`,
      );
    if (route.redirect)
      assert.ok(
        paths.has(route.redirect),
        `Missing redirect target for ${route.path}`,
      );
  }
  for (const path of [
    'organization',
    'job-grade',
    'recruitment',
    'onboarding',
    'employees',
    'contract',
    'attendance',
    'leaves',
    'approvals',
    'training',
    'performance',
    'payroll',
    'offboarding',
    'self-service',
    'notice',
  ]) {
    assert.ok(paths.has(`/oa/${path}`), `Lost existing OA address: ${path}`);
  }
  assert.equal(
    routes.find((route) => route.path === '/oa/recruitment').component,
    '/oa/recruitment-onboarding',
  );
  assert.equal(
    routes.find((route) => route.path === '/oa/onboarding').redirect,
    '/oa/recruitment',
  );
  for (const path of [
    '/rbac',
    '/rbac/resources',
    '/rbac/access',
    '/rbac/organization',
    '/dashboard/workspace',
    '/dashboard/analytics',
  ])
    assert.ok(paths.has(path));
});

test('ordinary members retain OA and business entries without administration routes', () => {
  const member = flatten(rbacMenus(false));
  const admin = flatten(rbacMenus(true));
  assert.ok(member.some((route) => route.path === '/workbench'));
  assert.ok(member.some((route) => route.path === '/oa/employees'));
  for (const path of [
    '/system',
    '/rbac/access/roles',
    '/rbac/access/grants',
    '/rbac/organization/users',
    '/rbac/organization/departments',
    '/rbac/audit',
    '/rbac/ai-settings',
  ]) {
    assert.ok(admin.some((route) => route.path === path));
    assert.ok(
      !member.some((route) => route.path === path),
      `Admin route exposed in member menu: ${path}`,
    );
  }
  assert.deepEqual(
    [...new Set(member
      .filter((route) => route.meta.resourceType)
      .map((route) => route.meta.resourceType))]
      .sort(),
    ['customer', 'project'],
  );
  const history=member.find(route=>route.path==='/business/office/documents');
  assert.equal(history.redirect,'/business/office/officedocuments');
  assert.equal(history.meta.hideInMenu,true);
  // A consumer changing a menu must not alter future users' navigation.
  member.find((route) => route.path === '/workbench').meta.title = 'changed';
  assert.equal(rbacMenus(false)[0].meta.title, '我的工作台');
});

test('customer registry groups customer views and contacts, and sales opens on leads', () => {
  for (const admin of [false, true]) {
    const routes = flatten(rbacMenus(admin));
    const registry = routes.find(route => route.path === '/business/customer/customers');
    assert.equal(registry.redirect, '/business/customer/customers/all');
    assert.equal(registry.component, undefined);
    assert.deepEqual(registry.children.map(route => route.meta.title), ['全部客户', '意向客户', '成交客户', '战略伙伴', '联系人名录']);
    const categories = registry.children.filter(route => route.meta.customerCategory);
    assert.deepEqual(categories.map(route => route.meta.customerCategory), ['all', 'prospects', 'won', 'partners']);
    assert.ok(categories.every(route => route.meta.resourceType === 'customer' && route.component === '/rbac/resources'));
    assert.equal(registry.children.find(route => route.name === 'CustomerContacts').path, '/business/customer/contacts');
    assert.equal(registry.children.find(route => route.name === 'CustomerContacts').component, '/business/customer-contacts');
    const pool = routes.find(route => route.name === 'CustomerPool');
    assert.equal(pool.meta.title, '公海池');
    assert.equal(pool.redirect, '/business/customer/pool/general');
    assert.equal(pool.component, undefined);
    assert.deepEqual(pool.children.map(route => route.meta.title), ['普通公海池', '成交公海池', '优质公海池', '捞取分配']);
    assert.equal(pool.children.at(-1).path, '/business/customer/assignments');
    assert.ok(!routes.find(route => route.name === 'Customer').children.some(route => route.name === 'CustomerAssignments'));
    const service = routes.find(route => route.name === 'CustomerService');
    assert.equal(service.meta.title, '客户服务与维护');
    assert.deepEqual(service.children.map(route => route.meta.title), ['业务咨询', '客户投诉', '满意度回访', '续约维护']);
    assert.ok(service.children.every(route => route.meta.businessModule === 'customercare'));
    assert.equal(routes.find(route => route.name === 'Businesscustomercare').meta.hideInMenu, true);
    assert.equal(routes.find(route => route.path === '/business/sales').redirect, '/business/sales/leads');
    assert.ok(!routes.some(route => route.name === 'SalesWorkspace'));
  }
});

test('employee and training workflows have separate ordered groups', () => {
  const growth = flatten(rbacMenus(false)).find(route => route.path === '/oa/growth');
  assert.deepEqual(growth.children.map(route => route.meta.title), ['员工档案', '招聘入职', '员工转正', '员工异动', '合同证照', '离职办理']);
  const training = flatten(rbacMenus(false)).find(route => route.path === '/oa/training-management');
  assert.deepEqual(training.children.map(route => route.component), ['/oa/training', '/oa/training-attendance', '/oa/training-papers', '/oa/training-exams', '/oa/training-exam-results', '/oa/training-reports', '/oa/training-results']);
  const oa = rbacMenus(true).find(route => route.path === '/oa');
  assert.deepEqual(oa.children.filter(r=>!r.meta.hideInMenu).map(r=>r.meta.title), ['组织设置', '员工管理', '考勤管理', '绩效管理', '薪资管理', '培训与考试', '员工服务']);
});
test('payroll workflows have independent ordered entries and payslips belong to employee services', () => {
 const routes=flatten(rbacMenus(true));
 const compensation=routes.find(r=>r.path==='/oa/compensation');
 assert.deepEqual(compensation.children.map(r=>r.meta.title),['职级薪资标准','员工薪资档案','月度工资批次','工资审批','工资发放']);
 assert(!routes.some(r=>r.path==='/oa/report'));
 const services=routes.find(r=>r.path==='/oa/service');
 assert.deepEqual(services.children.map(r=>r.meta.title), ['请假申请','人事服务申请','我的工资条','我的考试','通知管理']);
 assert(routes.find(r=>r.path==='/oa/payroll').meta.hideInMenu);
 for(const path of ['salary-standards','salary-profiles','payroll-batches','payroll-approvals','payroll-payments','my-payslips'])assert(routes.some(r=>r.path==='/oa/'+path&&r.component==='/oa/'+path));
});
