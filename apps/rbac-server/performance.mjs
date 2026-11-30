import { nextId } from './snowflake.mjs';
import { listPageSize, departmentFilter } from './list-options.mjs';
import { sortTableRows } from './table-sort.mjs';
import { filterTableRows } from './table-filters.mjs';
import {
  handleStandards,
  parseRatingRules,
  defaultRatingRules,
} from './performance-standards.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const text = (value, label, max = 200, required = false) => {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    (required && !value.trim())
  )
    fail(400, `${label}格式无效`);
  return value.trim();
};
export function normalizePeriod(value) {
  const period = text(value, '考核周期', 10, true).toUpperCase();
  if (!/^20\d{2}(?:-Q[1-4]|-(?:0[1-9]|1[0-2]))?$/.test(period))
    fail(400, '周期应为年度、季度或月份，例如 2026、2026-Q4、2026-11');
  return period;
}
export function parseIndicators(value) {
  let items;
  try {
    items = typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    fail(400, '考核指标格式无效');
  }
  if (!Array.isArray(items) || !items.length || items.length > 30)
    fail(400, '请设置 1 至 30 项考核指标');
  const names = new Set();
  const result = items.map((item) => {
    if (
      !item ||
      typeof item !== 'object' ||
      Object.keys(item).some(
        (key) => !['name', 'target', 'weight', 'score'].includes(key),
      )
    )
      fail(400, '考核指标字段无效');
    const name = text(item.name, '指标名称', 100, true),
      target = text(item.target, '衡量标准', 500, true);
    if (names.has(name)) fail(400, '指标名称不能重复');
    names.add(name);
    if (!Number.isInteger(item.weight) || item.weight < 1 || item.weight > 100)
      fail(400, '权重应为 1 至 100 的整数');
    if (
      item.score !== null &&
      (typeof item.score !== 'number' ||
        !Number.isFinite(item.score) ||
        item.score < 0 ||
        item.score > 100)
    )
      fail(400, '评分应为 0 至 100 分，未评分请留空');
    return { name, target, weight: item.weight, score: item.score };
  });
  if (result.reduce((sum, item) => sum + item.weight, 0) !== 100)
    fail(400, '指标权重合计必须为 100%');
  return result;
}
const resultOf = (items, ratingRules = defaultRatingRules) => {
  const thresholds = parseRatingRules(ratingRules);
  if (items.some((item) => item.score === null))
    return { score: '', rating: '' };
  const score =
    Math.round(
      items.reduce((sum, item) => sum + (item.score * item.weight) / 100, 0) *
        100,
    ) / 100;
  return {
    score,
    rating:
      score >= thresholds.A
        ? 'A'
        : score >= thresholds.B
          ? 'B'
          : score >= thresholds.C
            ? 'C'
            : 'D',
  };
};

// Existing grants retain their scope; new fields inherit equivalent field grants.
export function migratePerformance(store) {
  if (
    store.db
      .prepare('SELECT id FROM module_migrations WHERE id=?')
      .get('performance-v1')
  )
    return;
  store.transaction(() => {
    for (const role of store.load().roles) {
      const policy = role.policies?.oa_performance;
      if (!policy) continue;
      const fields = { ...policy.fields };
      for (const [key, source] of Object.entries({
        employeeId: 'name',
        reviewerId: 'reviewer',
        indicators: 'goal',
        reviewComment: 'score',
        confirmationNote: 'status',
        confirmedAt: 'status',
      })) {
        if (!fields[key] && fields[source])
          fields[key] = {
            ...fields[source],
            write:
              !['confirmationNote', 'confirmedAt'].includes(key) &&
              !!fields[source].write,
          };
      }
      store.put('roles', {
        ...role,
        policies: { ...role.policies, oa_performance: { ...policy, fields } },
      });
    }
    store.db
      .prepare('INSERT INTO module_migrations(id) VALUES (?)')
      .run('performance-v1');
  });
}

export function handlePerformance(ctx) {
  if (handleStandards(ctx, parseIndicators)) return true;
  const {
    path,
    method,
    body,
    url,
    state,
    store,
    actor,
    send,
    project,
    rules,
    writable,
    admin,
  } = ctx;
  const match = /^\/api\/oa\/hr\/performance(?:\/([^/]+))?$/.exec(path);
  if (!match) {
    if (path.startsWith('/api/oa/hr/performance/')) fail(404, '绩效接口不存在');
    return false;
  }
  const id = match[1];
  const ownRows = state.hr_records.filter(
    (row) => row.type === 'oa_performance' && row.tenantId === actor.tenantId,
  );
  const isVisible = (row) => (!!row.employeeId || admin) && project(row);
  const mayEdit = (row) => {
    const keys = writable(rules(row, 'update'));
    return row.status === 'pending'
      ? keys.length > 0
      : row.status === 'processing' &&
          (admin || row.reviewerId === actor.id) &&
          keys.length > 0;
  };
  const actions = (row) => {
    const fields = writable(rules(row, 'update'));
    const visible = project(row);
    const canResult = ['indicators', 'score', 'rating', 'reviewComment'].every(
      (key) => visible?._access.fields[key] === 'full',
    );
    return {
      edit: mayEdit(row),
      cancel: row.status === 'pending' && fields.includes('status'),
      start:
        !!row.employeeId &&
        row.status === 'pending' &&
        fields.includes('status'),
      submit:
        row.status === 'processing' &&
        (admin || row.reviewerId === actor.id) &&
        fields.includes('status'),
      confirm:
        row.status === 'reviewing' && row.ownerId === actor.id && canResult,
      repair: !row.employeeId && row.status !== 'cancelled' && admin,
    };
  };
  const view = (row) => {
    const visible = isVisible(row);
    return visible
      ? {
          ...visible,
          _revision: row.revision || 0,
          _legacy: !row.employeeId && row.status !== 'cancelled',
          _actions: actions(row),
        }
      : null;
  };
  if (method === 'GET' && id === 'options') {
    const employees = state.employees
      .filter(
        (employee) =>
          employee.tenantId === actor.tenantId && employee.status !== 'left',
      )
      .flatMap((employee) => {
        const visible = project(employee);
        const target = { ...employee, type: 'oa_performance' };
        const keys = writable(rules(target, 'create'));
        return visible?._access.fields.name === 'full' &&
          ['employeeId', 'period', 'goal', 'reviewerId', 'indicators'].every(
            (key) => keys.includes(key),
          )
          ? [
              {
                id: employee.id,
                name: employee.name,
                department: visible.deptId || '',
                employeeNo: visible.employeeNo || '',
                position: visible.position || '',
                writable: keys,
              },
            ]
          : [];
      });
    // Reviewers are selected from visible employee records, never an unscoped user directory.
    const reviewers = state.employees.flatMap((employee) => {
      if (
        employee.tenantId !== actor.tenantId ||
        employee.status === 'left' ||
        !state.users.some(
          (user) =>
            user.id === employee.ownerId &&
            user.tenantId === actor.tenantId &&
            user.enabled,
        )
      )
        return [];
      const visible = project(employee);
      return visible?._access.fields.name === 'full'
        ? [
            {
              id: employee.ownerId,
              name: employee.name,
              department: visible.deptId || '',
              employeeIds: employees.filter((candidate) => {
                const targetEmployee = state.employees.find((item) => item.id === candidate.id);
                if (targetEmployee.ownerId === employee.ownerId) return false;
                const reviewer = state.users.find((user) => user.id === employee.ownerId);
                const target = { ...targetEmployee, type: 'oa_performance' };
                const fields = writable(ctx.rulesForActor(reviewer, target, 'update'));
                const access = ctx.projectForActor(reviewer, target)?._access.fields;
                return ['indicators', 'score', 'reviewComment', 'status'].every((key) => fields.includes(key)) &&
                  ['indicators', 'score', 'rating', 'reviewComment', 'goal', 'period'].every((key) => access?.[key] === 'full');
              }).map((candidate) => candidate.id),
            },
          ]
        : [];
    });
    const standards = state.hr_records
      .filter(
        (row) =>
          row.type === 'oa_performance_standard' &&
          row.tenantId === actor.tenantId &&
          row.status === 'active',
      )
      .flatMap((row) => {
        const visible = project(row);
        return ['name', 'position', 'goal', 'indicators', 'ratingRules'].every(
          (key) => visible?._access.fields[key] === 'full',
        )
          ? [{ ...visible, version: row.revision || 1 }]
          : [];
      });
    send({ employees, reviewers, standards, me: actor.id });
    return true;
  }
  if (method === 'GET' && (!id || id === 'export')) {
    let rows = ownRows
      .map((row) =>
        id === 'export'
          ? (row.employeeId || admin) && project(row, 'export')
          : view(row),
      )
      .filter(Boolean);
    const q = (url.searchParams.get('q') || '').trim().toLowerCase(),
      status = url.searchParams.get('status'),
      period = url.searchParams.get('period');
    rows = rows.filter(
      (row) =>
        (!status || row.status === status) &&
        (!period || row.period === period) &&
        (!q ||
          [row.name, row.period, row.reviewer].some((value) =>
            String(value || '')
              .toLowerCase()
              .includes(q),
          )),
    );
    if (url.searchParams.get('mine') === 'true')
      rows = rows.filter((row) => {
        const raw = ownRows.find((item) => item.id === row.id);
        return (
          (raw.status === 'reviewing' && raw.ownerId === actor.id) ||
          (raw.status === 'processing' && raw.reviewerId === actor.id)
        );
      });
    rows = filterTableRows(rows,url);
    rows = sortTableRows(departmentFilter(rows, url, state.depts.filter(d => d.tenantId === actor.tenantId)),url);
    if (id === 'export') {
      store.audit(actor, '绩效考核导出', 'performance', `${rows.length} 条`);
      send(rows);
    } else {
      const page = Math.max(
        1,
        Math.trunc(Number(url.searchParams.get('page')) || 1),
      );
      send({
        items: rows.slice((page - 1) * listPageSize(url), page * listPageSize(url)),
        total: rows.length,
      });
    }
    return true;
  }
  const previous = id ? ownRows.find((row) => row.id === id) : undefined;
  if (id && (!previous || !isVisible(previous))) fail(404, '考核记录不存在');
  if (!((method === 'POST' && !id) || (method === 'PUT' && id)))
    fail(405, '不支持的操作');
  if (!body || typeof body !== 'object' || Array.isArray(body))
    fail(400, '请求格式无效');
  if (previous && body.revision !== (previous.revision || 0))
    fail(409, '考核记录已更新，请刷新后重试');
  if (previous?.status === 'cancelled') fail(409, '已作废考核不可修改');
  if (previous?.status === 'completed' && previous.employeeId)
    fail(409, '已完成考核已锁定');
  const operation = body.operation || 'save';
  if (!['save', 'start', 'submit', 'confirm', 'return', 'cancel'].includes(operation))
    fail(400, '操作无效');
  const allowedKeys =
    operation === 'save'
      ? [
          'employeeId',
          'standardId',
          'reviewerId',
          'period',
          'goal',
          'indicators',
          'reviewComment',
          'revision',
          'operation',
        ]
      : ['revision', 'operation', 'confirmationNote'];
  if (Object.keys(body).some((key) => !allowedKeys.includes(key)))
    fail(400, '包含不可直接修改的字段');
  if (operation !== 'save') {
    if (!previous || (!previous.employeeId && operation !== 'cancel')) fail(400, '请先补全历史记录的员工关联与指标');
    const access = actions(previous);
    if (!(operation === 'return' ? access.confirm : access[operation]))
      fail(403, '无权执行当前状态的操作');
    let updated = { ...previous };
    if (operation === 'cancel') updated.status = 'cancelled';
    if (operation === 'start') {
      parseIndicators(previous.indicators);
      updated.status = 'processing';
    }
    if (operation === 'submit') {
      const items = parseIndicators(previous.indicators);
      if (items.some((item) => item.score === null))
        fail(400, '请完成所有指标评分');
      text(previous.reviewComment, '考核评语', 2000, true);
      updated = {
        ...updated,
        ...resultOf(items, previous.ratingRules || defaultRatingRules),
        status: 'reviewing',
        submittedAt: new Date().toISOString(),
      };
    }
    if (operation === 'confirm' || operation === 'return') {
      const note = text(
        body.confirmationNote || '',
        '确认意见',
        2000,
        operation === 'return',
      );
      updated = {
        ...updated,
        confirmationNote: note,
        status: operation === 'confirm' ? 'completed' : 'processing',
        confirmedAt: operation === 'confirm' ? new Date().toISOString() : '',
      };
    }
    updated.revision = (previous.revision || 0) + 1;
    store.transaction(() => {
      store.put('hr_records', updated);
      store.audit(actor, `绩效考核 ${operation}`, updated.id);
    });
    send({ id: updated.id });
    return true;
  }
  const repairing = previous && !previous.employeeId;
  if (previous && !(repairing ? admin : mayEdit(previous)))
    fail(403, '当前考核不可编辑');
  const employeeId = body.employeeId ?? previous?.employeeId;
  const employee = state.employees.find(
    (item) =>
      item.id === employeeId &&
      item.tenantId === actor.tenantId &&
      item.status !== 'left',
  );
  if (
    !employee ||
    !employee.ownerId ||
    !state.users.some(
      (user) =>
        user.id === employee.ownerId &&
        user.tenantId === actor.tenantId &&
        user.enabled,
    )
  )
    fail(400, '请选择有效在职员工');
  if (previous?.employeeId && previous.employeeId !== employee.id)
    fail(400, '创建后不能变更考核员工');
  const next = {
    ...previous,
    id: previous?.id || nextId(),
    type: 'oa_performance',
    tenantId: actor.tenantId,
    employeeId: employee.id,
    ownerId: employee.ownerId,
    deptId: employee.deptId,
    name: employee.name,
    status: repairing ? 'pending' : previous?.status || 'pending',
  };
  const editFields = writable(rules(next, previous ? 'update' : 'create'));
  if (
    previous?.employeeId &&
    previous.status === 'processing' &&
    Object.hasOwn(body, 'indicators') &&
    !editFields.includes('score')
  )
    fail(403, '没有评分权限');
  const changed = Object.keys(body).filter(
    (key) => !['revision', 'operation'].includes(key),
  );
  if (!editFields.length || changed.some((key) => !editFields.includes(key)))
    fail(403, '没有该员工或字段的考核维护权限');
  if (
    previous?.employeeId &&
    previous.status === 'processing' &&
    changed.some((key) => !['indicators', 'reviewComment'].includes(key))
  )
    fail(400, '考核开始后不能修改计划');
  next.period = normalizePeriod(body.period ?? previous?.period);
  if (
    ownRows.some(
      (row) =>
        row.id !== next.id &&
        row.status !== 'cancelled' &&
        row.employeeId === next.employeeId &&
        String(row.period).trim().toUpperCase() === next.period,
    )
  )
    fail(409, '该员工在此周期已有考核');
  const standardId = body.standardId ?? previous?.standardId ?? '';
  const adopting = !!standardId && standardId !== previous?.standardId;
  let standard;
  if (adopting) {
    if (
      !['standardId', 'goal', 'indicators'].every((key) =>
        editFields.includes(key),
      )
    )
      fail(403, '无权引用考核标准');
    standard = state.hr_records.find(
      (row) =>
        row.id === standardId &&
        row.type === 'oa_performance_standard' &&
        row.tenantId === actor.tenantId &&
        row.status === 'active',
    );
    const visible = standard && project(standard);
    if (
      !standard ||
      !['name', 'position', 'goal', 'indicators', 'ratingRules'].every(
        (key) => visible?._access.fields[key] === 'full',
      )
    )
      fail(400, '请选择有权查看的已启用标准');
    if (standard.position !== employee.position)
      fail(400, '所选标准与员工岗位不匹配');
  }
  next.standardId = standardId;
  next.standardName = standard
    ? standard.name
    : standardId
      ? previous.standardName
      : '';
  next.standardVersion = standard
    ? standard.revision || 1
    : standardId
      ? previous.standardVersion
      : '';
  next.ratingRules = standard
    ? standard.ratingRules
    : standardId
      ? previous.ratingRules
      : JSON.stringify(defaultRatingRules);
  next.goal = text(
    standard ? standard.goal : (body.goal ?? previous?.goal),
    '考核目标',
    2000,
    true,
  );
  if (
    previous?.standardId &&
    standardId === previous.standardId &&
    next.goal !== previous.goal
  )
    fail(400, '引用标准的考核目标不可单独修改');
  next.reviewerId = body.reviewerId ?? previous?.reviewerId;
  const reviewer = state.users.find(
    (user) =>
      user.id === next.reviewerId &&
      user.tenantId === actor.tenantId &&
      user.enabled,
  );
  if (!reviewer || reviewer.id === employee.ownerId)
    fail(400, '请选择其他在职人员作为考核人，不能自评');
  const reviewerEmployee = state.employees.find(
    (item) =>
      item.ownerId === reviewer.id &&
      item.tenantId === actor.tenantId &&
      item.status !== 'left',
  );
  if (!reviewerEmployee) fail(400, '考核人必须为在职员工');
  const reviewerFields = writable(ctx.rulesForActor(reviewer, next, 'update'));
  if (
    !['indicators', 'score', 'reviewComment', 'status'].every((key) =>
      reviewerFields.includes(key),
    ) ||
    !['indicators', 'score', 'rating', 'reviewComment', 'goal', 'period'].every(
      (key) =>
        ctx.projectForActor(reviewer, next)?._access.fields[key] === 'full',
    )
  )
    fail(400, '考核人没有该员工范围内的评分权限，请先配置角色授权');
  const subject = state.users.find(
    (user) => user.id === employee.ownerId && user.tenantId === actor.tenantId,
  );
  if (
    !['indicators', 'score', 'rating', 'reviewComment'].every(
      (key) =>
        ctx.projectForActor(subject, next)?._access.fields[key] === 'full',
    )
  )
    fail(400, '被考核员工没有查看本人考核结果的权限，无法完成结果确认');
  next.reviewer = reviewer.realName;
  const items = parseIndicators(
    standard ? standard.indicators : (body.indicators ?? previous?.indicators),
  );
  if (previous?.standardId && standardId === previous.standardId) {
    const plans = (values) =>
      parseIndicators(values).map(({ score, ...rest }) => rest);
    if (
      JSON.stringify(plans(items)) !==
      JSON.stringify(plans(previous.indicators))
    )
      fail(400, '引用标准的指标和权重不可单独修改');
  }
  if (next.status === 'pending' && items.some((item) => item.score !== null))
    fail(400, '待考核阶段不能评分');
  if (previous?.employeeId && next.status === 'processing') {
    const original = parseIndicators(previous.indicators);
    const plan = (values) => values.map(({ score, ...rest }) => rest);
    if (JSON.stringify(plan(items)) !== JSON.stringify(plan(original)))
      fail(400, '考核开始后不能修改指标及权重');
  }
  next.indicators = JSON.stringify(items);
  next.reviewComment = text(
    body.reviewComment ?? (repairing ? '' : previous?.reviewComment) ?? '',
    '考核评语',
    2000,
  );
  Object.assign(next, resultOf(items, next.ratingRules || defaultRatingRules), {
    revision: (previous?.revision || 0) + 1,
  });
  if (repairing) next.legacySnapshot = JSON.stringify(previous);
  store.transaction(() => {
    store.put('hr_records', next);
    store.audit(
      actor,
      repairing
        ? '绩效历史记录补全'
        : previous
          ? '绩效考核编辑'
          : '绩效考核创建',
      next.id,
    );
  });
  send({ id: next.id });
  return true;
}
