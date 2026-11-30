import { createHash } from 'node:crypto';

import { isAdmin, userRoles, policyAllowsAction } from './engine.mjs';
import { authorizedMenus } from './menus.mjs';
import { projectOa } from './oa.mjs';

function fieldAccess(fields = {}) {
  const entries = Object.entries(fields);
  return {
    readable: entries
      .filter(([, access]) => access.read === 'full')
      .map(([field]) => field),
    masked: entries
      .filter(([, access]) => access.read === 'mask')
      .map(([field]) => field),
    writable: entries
      .filter(([, access]) => access.read === 'full' && access.write)
      .map(([field]) => field),
  };
}

// Explicit allowlists: never serialize user rows, employee rows or configuration.
export function assistantContext(state, actor) {
  const roles = userRoles(state, actor);
  const department = [];
  const seen = new Set();
  let id = actor.deptId;
  while (id && !seen.has(id)) {
    seen.add(id);
    const dept = state.depts.find(
      (row) => row.id === id && row.tenantId === actor.tenantId,
    );
    if (!dept) break;
    department.unshift({ id: dept.id, name: dept.name });
    id = dept.parentId;
  }
  const employee = (state.employees || []).find(
    (row) => row.tenantId === actor.tenantId && row.ownerId === actor.id,
  );
  const visible = employee && projectOa(state, actor, employee);
  const profile = {};
  for (const field of [
    'employeeNo',
    'position',
    'joinDate',
    'status',
    'phone',
    'email',
  ]) {
    if (visible?._access?.fields[field] === 'full')
      profile[field] = visible[field];
  }
  const pages = [];
  const collect = (routes) => {
    for (const route of routes) {
      if (route.meta?.hideInMenu) continue;
      if (route.children) collect(route.children);
      else if (!route.redirect)
        pages.push({ name: route.meta?.title, path: route.path });
    }
  };
  collect(authorizedMenus(state, actor));
  const grants = (state.grants || []).filter(
    (grant) =>
      grant.tenantId === actor.tenantId &&
      grant.enabled &&
      (!grant.expiresAt || Date.parse(grant.expiresAt) > Date.now()) &&
      (grant.subjectType === 'user'
        ? grant.subjectId === actor.id
        : roles.some((role) => role.id === grant.subjectId)),
  );
  const context = {
    account: {
      id: actor.id,
      username: actor.username,
      name: actor.realName,
      tenantId: actor.tenantId,
      department,
      profile,
    },
    roles: roles.map((role) => ({ name: role.name, code: role.code })),
    administrator: isAdmin(state, actor),
    pages,
    // Keep each policy separate: do not combine one role's scope with another's fields.
    permissions: isAdmin(state, actor)
      ? []
      : roles.flatMap((role) =>
          Object.entries(role.policies || {})
            .filter(([, policy]) =>
              (policy.actions || []).some((action) =>
                policyAllowsAction(policy, action),
              ),
            )
            .map(([resource, policy]) => ({
              role: role.name,
              resource,
              scope: policy.scope,
              departmentIds:
                policy.scope === 'custom' ? policy.deptIds : undefined,
              actions: (policy.actions || []).filter((action) =>
                policyAllowsAction(policy, action),
              ),
              ...fieldAccess(policy.fields),
            })),
        ),
    individualGrantCount: grants.length,
    individualPermissions: [
      ...new Map(
        grants.flatMap((grant) => {
          const resource = (state.resources || []).find(
            (row) =>
              row.id === grant.resourceId && row.tenantId === actor.tenantId,
          );
          if (!resource) return [];
          const permission = {
            resource: resource.type,
            scope: 'specific_record',
            actions: grant.actions.filter((action) => action !== 'create'),
            ...fieldAccess(grant.fields),
          };
          return [[JSON.stringify(permission), permission]];
        }),
      ).values(),
    ],
    limits:
      '页面入口不等于所有记录或所有操作的权限。管理员权限也仅限当前租户（管理员无需逐项列出权限）。普通账号每条权限的范围、动作、字段必须一起满足；未列出的字段不可读。具体记录、字段和操作始终由服务端实时校验。没有提供的资料不得猜测。业务数据需要通过 read_platform_data 按需查询；查询不代表获得写入、审批或删除能力。客户录入可选择本人专属客户或公海，归属由服务端按登录账号及现有权限处理，不需用户自行查找页面选项。',
  };
  // Include underlying authorization definitions for revocations/custom scope changes,
  // but send only the digest (not grants or raw role definitions) to the browser.
  const version = createHash('sha256')
    .update(JSON.stringify({ context, roles, grants }))
    .digest('hex');
  return { context, version };
}
