import { nextId } from './snowflake.mjs';
import { listPageSize } from './list-options.mjs';
import { sortTableRows } from './table-sort.mjs';
import { filterTableRows } from './table-filters.mjs';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
export const defaultRatingRules = { A: 90, B: 80, C: 60 };
export function parseRatingRules(value) {
  let rules;
  try {
    rules = typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    fail(400, '评级规则格式无效');
  }
  if (
    !rules ||
    typeof rules !== 'object' ||
    Array.isArray(rules) ||
    Object.keys(rules).some((key) => !['A', 'B', 'C'].includes(key)) ||
    !['A', 'B', 'C'].every(
      (key) =>
        typeof rules[key] === 'number' &&
        Number.isFinite(rules[key]) &&
        rules[key] >= 0 &&
        rules[key] <= 100,
    ) ||
    !(rules.A > rules.B && rules.B > rules.C)
  )
    fail(400, '评级分数须满足 100 ≥ A > B > C ≥ 0，低于 C 为 D');
  return { A: rules.A, B: rules.B, C: rules.C };
}
export function migrateStandards(store, fieldNames) {
  if (
    store.db
      .prepare('SELECT id FROM module_migrations WHERE id=?')
      .get('performance-standards-v1')
  )
    return;
  store.transaction(() => {
    for (const role of store.load().roles) {
      const policies = { ...role.policies };
      if (
        !policies.oa_performance_standard ||
        role.system ||
        ['manager', 'staff'].includes(role.code || role.id) ||
        (role.code || role.id).endsWith(':oa-hr')
      ) {
        const manage = role.system || (role.code || role.id).endsWith(':oa-hr');
        const read =
          manage || policies.oa_performance?.actions?.includes('read');
        policies.oa_performance_standard = {
          scope: read ? 'all' : 'none',
          actions: manage
            ? ['read', 'create', 'update', 'export']
            : read
              ? ['read']
              : [],
          deptIds: [],
          fields: Object.fromEntries(
            fieldNames.map((key) => [
              key,
              {
                read: 'full',
                write: !!manage && !['deptId', 'ownerId'].includes(key),
              },
            ]),
          ),
        };
      }
      if (policies.oa_performance) {
        const policy = policies.oa_performance,
          fields = { ...policy.fields };
        for (const key of [
          'standardId',
          'standardName',
          'standardVersion',
          'ratingRules',
        ])
          if (!fields[key] && fields.goal)
            fields[key] = {
              ...fields.goal,
              write: key === 'standardId' && !!fields.goal.write,
            };
        policies.oa_performance = { ...policy, fields };
      }
      store.put('roles', { ...role, policies });
    }
    store.db
      .prepare('INSERT INTO module_migrations(id) VALUES (?)')
      .run('performance-standards-v1');
  });
}

export function handleStandards(ctx, parseIndicators) {
  const {
    path,
    method,
    body,
    url,
    state,
    actor,
    store,
    send,
    project,
    rules,
    writable,
  } = ctx;
  const match = /^\/api\/oa\/hr\/performance-standards(?:\/([^/]+))?$/.exec(
    path,
  );
  if (!match) {
    if (path.startsWith('/api/oa/hr/performance-standards/'))
      fail(404, '标准接口不存在');
    return false;
  }
  const id = match[1],
    type = 'oa_performance_standard';
  const candidate = {
    type,
    tenantId: actor.tenantId,
    deptId: actor.deptId,
    ownerId: actor.id,
  };
  const fields = [
    'name',
    'position',
    'goal',
    'indicators',
    'ratingRules',
    'status',
  ];
  const createFields = writable(rules(candidate, 'create'));
  const rows = state.hr_records.filter(
    (row) => row.type === type && row.tenantId === actor.tenantId,
  );
  if (method === 'GET' && id === 'options') {
    const positions = new Set();
    for (const row of [
      ...state.hr_records.filter(
        (row) => row.type === 'oa_job_grade' && row.status === 'active',
      ),
      ...state.employees.filter((row) => row.status !== 'left'),
    ]) {
      const visible = project(row),
        key = row.type === 'oa_job_grade' ? 'name' : 'position';
      if (visible?._access.fields[key] === 'full' && visible[key])
        positions.add(visible[key]);
    }
    send({
      positions: [...positions].sort(),
      canCreate: fields.every((key) => createFields.includes(key)),
    });
    return true;
  }
  if (method === 'GET' && (!id || id === 'export')) {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase(),
      status = url.searchParams.get('status'),
      position = url.searchParams.get('position');
    let result = rows
      .map((row) => {
        const visible = project(row, id === 'export' ? 'export' : 'read');
        return visible
          ? {
              ...visible,
              _revision: row.revision || 1,
              revision: row.revision || 1,
              _canEdit: fields.every(
                (key) =>
                  visible._access?.fields[key] === 'full' &&
                  writable(rules(row, 'update')).includes(key),
              ),
            }
          : null;
      })
      .filter(
        (row) =>
          row &&
          (!status || row.status === status) &&
          (!position || row.position === position) &&
          (!q ||
            [row.name, row.position].some((value) =>
              String(value || '')
                .toLowerCase()
                .includes(q),
            )),
      );
    result = filterTableRows(result,url);
    result = sortTableRows(result,url);
    if (id === 'export') {
      store.audit(actor, '岗位考核标准导出', type);
      send(result);
    } else {
      const page = Math.max(
        1,
        Math.trunc(Number(url.searchParams.get('page')) || 1),
      );
      send({
        items: result.slice((page - 1) * listPageSize(url), page * listPageSize(url)),
        total: result.length,
      });
    }
    return true;
  }
  if (!((method === 'POST' && !id) || (method === 'PUT' && id)))
    fail(405, '不支持的操作');
  const previous = id ? rows.find((row) => row.id === id) : undefined;
  if (id && (!previous || !project(previous))) fail(404, '标准不存在');
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => ![...fields, 'revision'].includes(key))
  )
    fail(400, '标准字段无效');
  if (previous && body.revision !== (previous.revision || 1))
    fail(409, '标准已更新，请刷新后重试');
  const keys = previous ? writable(rules(previous, 'update')) : createFields;
  if (!fields.every((key) => keys.includes(key)))
    fail(403, '没有岗位考核标准维护权限');
  const row = { ...candidate, ...previous, id: previous?.id || nextId() };
  for (const key of ['name', 'position', 'goal']) {
    const value = body[key];
    if (
      typeof value !== 'string' ||
      !value.trim() ||
      value.length > (key === 'goal' ? 2000 : 200)
    )
      fail(
        400,
        `${key === 'name' ? '标准名称' : key === 'position' ? '适用岗位' : '考核目标'}不能为空或过长`,
      );
    row[key] = value.trim();
  }
  if (
    rows.some(
      (item) =>
        item.id !== row.id &&
        item.name === row.name &&
        item.position === row.position,
    )
  )
    fail(409, '该岗位已存在同名标准');
  if (
    row.position !== previous?.position &&
    ![
      ...state.hr_records.filter(
        (item) => item.type === 'oa_job_grade' && item.status === 'active',
      ),
      ...state.employees.filter((item) => item.status !== 'left'),
    ].some(
      (item) =>
        item.tenantId === actor.tenantId &&
        (item.type === 'oa_job_grade' ? item.name : item.position) ===
          row.position &&
        project(item)?._access.fields[item.type === 'oa_job_grade' ? 'name' : 'position'] === 'full',
    )
  )
    fail(400, '请选择现有岗位');
  const metrics = parseIndicators(body.indicators);
  if (metrics.some((item) => item.score !== null))
    fail(400, '标准不应包含员工评分');
  row.indicators = JSON.stringify(metrics);
  row.ratingRules = JSON.stringify(parseRatingRules(body.ratingRules));
  if (!['draft', 'active', 'inactive'].includes(body.status))
    fail(400, '标准状态无效');
  row.status = body.status;
  row.revision = previous ? (previous.revision || 1) + 1 : 1;
  row.updatedAt = new Date().toISOString();
  store.transaction(() => {
    store.put('hr_records', row);
    store.audit(
      actor,
      previous ? '岗位考核标准更新' : '岗位考核标准创建',
      row.id,
      `版本 ${row.revision}`,
    );
  });
  send({ id: row.id });
  return true;
}
