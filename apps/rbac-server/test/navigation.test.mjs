import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rbacMenus } from '../menus.mjs';

const flatten = (routes) =>
  routes.flatMap((route) => [route, ...flatten(route.children || [])]);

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
    'report',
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
  ]) {
    assert.ok(admin.some((route) => route.path === path));
    assert.ok(
      !member.some((route) => route.path === path),
      `Admin route exposed in member menu: ${path}`,
    );
  }
  assert.deepEqual(
    member
      .filter((route) => route.meta.resourceType)
      .map((route) => route.meta.resourceType)
      .sort(),
    ['customer', 'document', 'project'],
  );
  // A consumer changing a menu must not alter future users' navigation.
  member.find((route) => route.path === '/workbench').meta.title = 'changed';
  assert.equal(rbacMenus(false)[0].meta.title, '我的工作台');
});
