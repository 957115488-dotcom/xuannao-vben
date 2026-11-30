import { nextId } from './snowflake.mjs';
import {
  salaryInputs as inputs,
  cents,
  payrollPermission as permission,
} from './payroll-access.mjs';
import { handleSalaryStandards } from './salary-standards.mjs';
export { cents } from './payroll-access.mjs';
import { attachmentData } from './material-files.mjs';
import { prepareNoticeMaterials, noticeMaterialMetadata } from './notice-materials.mjs';

const TYPE = 'oa_payroll',
  PROFILE = 'payroll_profile',
  BATCH = 'payroll_batch';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const text = (v, label, max = 500) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max)
    fail(400, `请填写${label}（最多 ${max} 字）`);
  return v.trim();
};
const keys = (body, allowed) => {
  if (
    !body ||
    Array.isArray(body) ||
    typeof body !== 'object' ||
    Object.keys(body).some((k) => !allowed.includes(k))
  )
    fail(400, '参数包含不允许的字段');
};
const month = (v) => {
  if (typeof v !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(v)) fail(400, '请选择有效月份');
  return v;
};
const manager = (state, actor, row) =>
  ['create', 'update', 'approve', 'pay', 'publish'].some((a) => permission(state, actor, row, a));
export function canUploadPayroll(state, actor) {
  return state.hr_records.some(
    (r) =>
      r.type === BATCH &&
      ['approved', 'paying'].includes(r.status) &&
      r.lines.every((l) => permission(state, actor, l, 'pay')),
  );
}
export function migratePayroll(store) {
  if (store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('payroll-workflow-v1'))
    return;
  store.transaction(() => {
    for (const role of store.load().roles) {
      const p = role.policies?.[TYPE];
      if (!p) continue;
      const fields = { ...p.fields };
      for (const f of ['allowance', 'performanceBase', 'housingFund'])
        fields[f] ??= { ...(fields.baseSalary || { read: 'hidden', write: false }) };
      const actions =
        role.system || (role.code || role.id).endsWith(':oa-hr')
          ? [...new Set([...p.actions, 'approve', 'pay', 'publish'])]
          : p.actions;
      store.put('roles', {
        ...role,
        policies: { ...role.policies, [TYPE]: { ...p, fields, actions } },
      });
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('payroll-workflow-v1');
  });
}
function calculate(line) {
  const grossPay = line.baseSalary + line.allowance + line.bonus + line.adjustment;
  const netPay = grossPay - line.deduction - line.socialInsurance - line.housingFund - line.tax;
  if (!Number.isSafeInteger(netPay) || netPay < 0)
    fail(400, `${line.name}的应发或实发金额无效，请核对扣减项`);
  return { ...line, grossPay, netPay };
}
export function handlePayroll({ path, method, body, url, state, store, actor, send, project }) {
  if (handleSalaryStandards({ path, method, body, url, state, store, actor, send })) return true;
  // Block the former generic write path: it could otherwise bypass approval and publication.
  if (/^\/api\/oa\/hr\/payroll(?:\/|$)/.test(path)) {
    if (method !== 'GET') {
      const target = {
        type: TYPE,
        tenantId: actor.tenantId,
        ownerId: actor.id,
        deptId: actor.deptId,
      };
      if (!manager(state, actor, target)) fail(403, '没有薪资维护权限');
      fail(409, '请通过薪资档案和月度批次办理薪资');
    }
    const exporting = path.endsWith('/export');
    const items = state.hr_records
      .filter(
        (r) =>
          r.type === TYPE &&
          manager(state, actor, r) &&
          (!exporting || permission(state, actor, r, 'export')),
      )
      .map((r) => project(r, exporting ? 'export' : 'read'))
      .filter(Boolean);
    send(path.endsWith('/export') ? items : { items, total: items.length });
    return true;
  }
  const match = /^\/api\/oa\/payroll(?:\/([^/]+)(?:\/([^/]+)(?:\/([^/]+)(?:\/([^/]+))?)?)?)?$/.exec(
    path,
  );
  if (!match) return false;
  const [, section, id, action, fileId] = match;
  const same = (r) => r.tenantId === actor.tenantId;
  const employees = state.employees.filter(same);
  const records = state.hr_records.filter(same);
  const profiles = records.filter((r) => r.type === PROFILE);
  const batches = records.filter((r) => r.type === BATCH);
  const employeeRow = (e) => ({ ...e, type: TYPE });
  const eligible = (e) =>
    ['active', 'probation'].includes(e.status) &&
    state.users.some((u) => u.id === e.ownerId && u.enabled && same(u));
  const canReadBatch = (b) =>
    b.lines.length &&
    b.lines.every((l) => permission(state, actor, l, 'read') && manager(state, actor, l));
  const canBatch = (b, a) =>
    canReadBatch(b) && b.lines.every((l) => permission(state, actor, l, a));
  const reviewCandidates = (b) =>
    state.users
      .filter(
        (u) =>
          u.enabled &&
          same(u) &&
          ![b.createdBy, b.submittedBy, b.lastEditedBy, ...(b.editorIds || [])].includes(u.id) &&
          b.lines.every(
            (l) => permission(state, u, l, 'read') && permission(state, u, l, 'approve'),
          ),
      )
      .map((u) => ({ id: u.id, name: u.realName }));
  const capabilities = (b) => ({
    edit: ['draft', 'rejected'].includes(b.status) && canBatch(b, 'update'),
    submit: ['draft', 'rejected'].includes(b.status) && canBatch(b, 'update'),
    approve:
      b.status === 'submitted' &&
      b.reviewerId === actor.id &&
      reviewCandidates(b).some((u) => u.id === actor.id),
    pay: ['approved', 'paying'].includes(b.status) && canBatch(b, 'pay'),
    publish: b.status === 'paid' && canBatch(b, 'publish'),
    cancel: ['draft', 'rejected'].includes(b.status) && canBatch(b, 'update'),
    export: canBatch(b, 'export'),
  });
  const batchView = (b) => ({
    ...b,
    capabilities: capabilities(b),
    reviewers: ['draft', 'rejected', 'submitted'].includes(b.status) ? reviewCandidates(b) : [],
  });
  const notify = (ownerId, title, message, query) => {
    if (!state.users.some((u) => u.id === ownerId && same(u) && u.enabled)) return;
    store.put('hr_records', {
      id: nextId(),
      type: 'user_notification',
      tenantId: actor.tenantId,
      ownerId,
      title,
      message,
      createdAt: new Date().toISOString(),
      isRead: false,
      dismissed: false,
      link: query.slipId
        ? '/oa/my-payslips'
        : title === '工资批次待审批'
          ? '/oa/payroll-approvals'
          : '/oa/payroll-batches',
      query,
    });
  };
  const persist = (row, event, note = '', related = () => {}) => {
    const now = new Date().toISOString();
    row = {
      ...row,
      revision: (row.revision || 0) + 1,
      updatedAt: now,
      history: [...(row.history || []), { action: event, actor: actor.realName, time: now, note }],
    };
    store.transaction(() => {
      store.put('hr_records', row);
      related(row);
      store.audit(actor, 'payroll:' + event, row.id, note);
    });
    return row;
  };
  const guard = (row) => {
    if (body?.revision !== row.revision) fail(409, '数据已更新，请刷新后重试');
  };
  const sourceSnapshot = (e, period) => {
    const readable = (row, fields) => {
      const v = project(row);
      return v && fields.every((f) => v._access.fields[f] === 'full');
    };
    const attendance = state.attendance.filter(
      (r) => same(r) && r.ownerId === e.ownerId && r.workDate?.startsWith(period),
    );
    const nextMonth = new Date(`${period}-01T00:00:00Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const end = nextMonth.toISOString().slice(0, 10);
    const leaves = state.leaves.filter(
      (r) =>
        same(r) &&
        r.ownerId === e.ownerId &&
        r.status === 'approved' &&
        r.startAt?.slice(0, 10) < end &&
        r.endAt?.slice(0, 10) >= `${period}-01`,
    );
    const performance = records.filter(
      (r) =>
        r.type === 'oa_performance' &&
        r.employeeId === e.id &&
        r.period === period &&
        r.status === 'completed',
    );
    const visibleAttendance = attendance.filter((r) =>
      readable(r, ['workDate', 'status', 'checkIn', 'checkOut']),
    );
    const visibleLeaves = leaves.filter((r) =>
      readable(r, ['startAt', 'endAt', 'leaveType', 'status']),
    );
    const visiblePerformance = performance.filter((r) =>
      readable(r, ['period', 'score', 'rating', 'status']),
    );
    const warnings = [];
    if (!attendance.length) warnings.push('本月暂无考勤记录');
    if (visibleAttendance.some((r) => !r.checkOut)) warnings.push('存在未签退考勤');
    if (
      attendance.length !== visibleAttendance.length ||
      leaves.length !== visibleLeaves.length ||
      performance.length !== visiblePerformance.length
    )
      warnings.push('部分来源数据无查看权限，请联系有权限人员核对');
    if (visiblePerformance.length !== 1)
      warnings.push(
        visiblePerformance.length
          ? '本月有多份已确认绩效，请人工核定奖金'
          : '本月暂无已确认绩效，绩效奖金暂为 0',
      );
    if (e.joinDate?.startsWith(period))
      warnings.push('本月入职，默认基本薪资为整月金额，请核定折算调整');
    if (visibleLeaves.length) warnings.push('本月有已批准请假，请核定是否扣款');
    return {
      capturedAt: new Date().toISOString(),
      attendance: visibleAttendance.map((r) => ({
        id: r.id,
        date: r.workDate,
        status: r.status,
        checkIn: r.checkIn,
        checkOut: r.checkOut,
      })),
      leaves: visibleLeaves.map((r) => ({
        id: r.id,
        type: r.leaveType,
        startAt: r.startAt,
        endAt: r.endAt,
      })),
      performance: visiblePerformance.map((r) => ({
        id: r.id,
        period: r.period,
        score: r.score,
        rating: r.rating,
      })),
      warnings,
    };
  };
  if (section === 'options' && method === 'GET') {
    const items = employees
      .filter(
        (e) =>
          permission(state, actor, employeeRow(e), 'create') &&
          permission(state, actor, employeeRow(e), 'read'),
      )
      .map((e) => ({
        id: e.id,
        name: e.name,
        employeeNo: e.employeeNo,
        deptId: e.deptId,
        department: state.depts.find((d) => same(d) && d.id === e.deptId)?.name || e.deptId,
        eligible: eligible(e),
        joinDate: e.joinDate,
        currentGradeCode:
          records.find((g) => g.type === 'oa_job_grade' && g.id === e.gradeId)?.code || '',
      }));
    send({
      employees: items,
      canManage:
        items.length > 0 ||
        batches.some(canReadBatch) ||
        profiles.some((p) => manager(state, actor, p)),
      me: actor.id,
    });
    return true;
  }
  if (section === 'profiles') {
    if (method === 'GET' && !id) {
      send({
        items: profiles
          .filter((p) => permission(state, actor, p, 'read') && manager(state, actor, p))
          .sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth))
          .map((p) => {
            const employee = employees.find((e) => e.id === p.employeeId);
            const grade = records.find(
              (g) => g.type === 'oa_job_grade' && g.id === employee?.gradeId,
            );
            return {
              ...p,
              name: employee?.name || p.name,
              department: state.depts.find((d) => same(d) && d.id === p.deptId)?.name || p.deptId,
              currentGradeCode: grade?.code || '',
              canEdit: permission(state, actor, p, 'update'),
            };
          }),
      });
      return true;
    }
    const previous = id && profiles.find((p) => p.id === id);
    if (id && !previous) fail(404, '薪资档案不存在');
    if (!['POST', 'PUT'].includes(method) || !!id !== (method === 'PUT')) fail(405, '不支持的操作');
    keys(body, ['employeeId', 'effectiveMonth', ...inputs, 'note', ...(id ? ['revision'] : [])]);
    const employee = employees.find((e) => e.id === body.employeeId);
    if (!employee || !eligible(employee)) fail(400, '请选择有有效账号的在职员工');
    const anchor = employeeRow(employee);
    if (
      !permission(state, actor, anchor, id ? 'update' : 'create') ||
      !permission(state, actor, anchor, 'read')
    )
      fail(403, '没有薪资档案维护权限');
    if (previous) {
      guard(previous);
      if (previous.employeeId !== employee.id || previous.effectiveMonth !== body.effectiveMonth)
        fail(400, '调整员工或生效月份请新增档案版本');
    }
    const effectiveMonth = month(body.effectiveMonth);
    if (
      profiles.some(
        (p) => p.id !== id && p.employeeId === employee.id && p.effectiveMonth === effectiveMonth,
      )
    )
      fail(409, '该员工此生效月份已存在档案，请编辑原档案或选择新月份');
    const amounts = Object.fromEntries(inputs.map((k) => [k, cents(body[k])]));
    const updated = {
      ...(previous || {}),
      id: id || nextId(),
      type: PROFILE,
      tenantId: actor.tenantId,
      employeeId: employee.id,
      ownerId: employee.ownerId,
      deptId: employee.deptId,
      name: employee.name,
      effectiveMonth,
      ...amounts,
      note: text(body.note, '建档或调薪原因'),
      versions: [
        ...(previous?.versions || []),
        ...(previous
          ? [
              {
                effectiveMonth: previous.effectiveMonth,
                ...Object.fromEntries(inputs.map((k) => [k, previous[k]])),
                note: previous.note,
                updatedAt: previous.updatedAt,
              },
            ]
          : []),
      ],
    };
    send(persist(updated, id ? '调整薪资档案' : '建立薪资档案', updated.note));
    return true;
  }
  if (section === 'slips' && method === 'GET') {
    const items = batches
      .filter((b) => b.status === 'published')
      .flatMap((b) =>
        b.lines
          .filter((l) => l.ownerId === actor.id && permission(state, actor, l, 'read'))
          .map((l) => ({
            id: l.id,
            batchId: b.id,
            period: b.period,
            name: l.name,
            department: l.department,
            baseSalary: l.baseSalary,
            allowance: l.allowance,
            bonus: l.bonus,
            adjustment: l.adjustment,
            adjustmentNote: l.adjustmentNote,
            deduction: l.deduction,
            socialInsurance: l.socialInsurance,
            housingFund: l.housingFund,
            tax: l.tax,
            grossPay: l.grossPay,
            netPay: l.netPay,
            paidAmount: l.payment.amount,
            paidAt: l.payment.paidAt,
            publishedAt: b.publishedAt,
          })),
      );
    if (id) {
      const slip = items.find((l) => l.id === id);
      if (!slip) fail(404, '工资条尚未发布或无权查看');
      send(slip);
    } else send({ items: items.sort((a, b) => b.period.localeCompare(a.period)) });
    return true;
  }
  if (section === 'legacy' && method === 'GET') {
    send({
      items: records
        .filter((r) => r.type === TYPE && manager(state, actor, r))
        .map((r) => project(r))
        .filter(Boolean),
    });
    return true;
  }
  if (section !== 'batches') fail(404, '薪资操作不存在');
  if (method === 'GET' && !id) {
    send({
      items: batches
        .filter(canReadBatch)
        .sort((a, b) => b.period.localeCompare(a.period) || b.updatedAt.localeCompare(a.updatedAt))
        .map((b) => ({
          id: b.id,
          period: b.period,
          name: b.name,
          status: b.status,
          revision: b.revision,
          count: b.lines.length,
          total: b.lines.reduce((s, l) => s + l.netPay, 0),
          paid: b.lines.filter((l) => l.payment?.status === 'success').length,
          createdAt: b.createdAt,
          capabilities: capabilities(b),
        })),
    });
    return true;
  }
  if (method === 'POST' && !id) {
    keys(body, ['period', 'employeeIds']);
    const period = month(body.period);
    if (
      !Array.isArray(body.employeeIds) ||
      !body.employeeIds.length ||
      body.employeeIds.length > 1000 ||
      new Set(body.employeeIds).size !== body.employeeIds.length
    )
      fail(400, '请选择 1 至 1000 名不重复的员工');
    const lines = body.employeeIds.map((employeeId) => {
      const e = employees.find((e) => e.id === employeeId);
      if (!e || !eligible(e)) fail(400, '存在不在职或未关联有效账号的员工');
      const anchor = employeeRow(e);
      if (!permission(state, actor, anchor, 'create') || !permission(state, actor, anchor, 'read'))
        fail(403, '无权为选定员工生成工资');
      if (e.joinDate?.slice(0, 7) > period) fail(400, `${e.name}在此月份尚未入职`);
      if (
        batches.some(
          (b) =>
            b.period === period &&
            b.status !== 'cancelled' &&
            b.lines.some((l) => l.employeeId === e.id || l.ownerId === e.ownerId),
        )
      )
        fail(409, `${e.name}在此月份已有工资批次`);
      const profile = profiles
        .filter((p) => p.employeeId === e.id && p.effectiveMonth <= period)
        .sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth))[0];
      if (!profile) fail(400, `${e.name}缺少此月份生效的薪资档案`);
      const source = sourceSnapshot(e, period),
        score = source.performance.length === 1 ? Number(source.performance[0].score) : 0;
      if (!Number.isFinite(score) || score < 0 || score > 100)
        fail(400, '绩效评分无效，请先修正考核记录');
      return calculate({
        id: nextId(),
        type: TYPE,
        tenantId: actor.tenantId,
        employeeId: e.id,
        ownerId: e.ownerId,
        deptId: e.deptId,
        name: e.name,
        department: state.depts.find((d) => same(d) && d.id === e.deptId)?.name || e.deptId,
        period,
        ...Object.fromEntries(inputs.map((k) => [k, profile[k]])),
        profileId: profile.id,
        profileRevision: profile.revision,
        profileMonth: profile.effectiveMonth,
        bonus: Math.round((profile.performanceBase * score) / 100),
        deduction: 0,
        adjustment: 0,
        adjustmentNote: '',
        checked: false,
        checkNote: '',
        source,
        payment: null,
        paymentHistory: [],
      });
    });
    if (new Set(lines.map((l) => l.ownerId)).size !== lines.length)
      fail(400, '多个员工档案关联同一账号，请先修正员工档案');
    const now = new Date().toISOString();
    const row = {
      id: nextId(),
      type: BATCH,
      tenantId: actor.tenantId,
      name: `${period} 工资批次`,
      period,
      status: 'draft',
      createdBy: actor.id,
      lastEditedBy: actor.id,
      editorIds: [actor.id],
      createdAt: now,
      lines,
      history: [],
    };
    send(batchView(persist(row, '生成月度工资批次')));
    return true;
  }
  const batch = batches.find((b) => b.id === id);
  if (!batch || !canReadBatch(batch)) fail(404, '批次不存在或无权查看');
  if (method === 'GET') {
    if (action === 'files' && fileId) {
      const file = state.attachments.find(
        (f) => same(f) && f.payrollBatchId === id && f.id === fileId,
      );
      if (!file) fail(404, '凭证不存在');
      send({ ...noticeMaterialMetadata(file), data: attachmentData(file) });
      return true;
    }
    if (action === 'export' && !canBatch(batch, 'export')) fail(403, '没有导出权限');
    if (action && !['export'].includes(action)) fail(404, '操作不存在');
    send(batchView(batch));
    return true;
  }
  if (method !== 'POST') fail(405, '不支持的操作');
  guard(batch);
  const caps = capabilities(batch);
  let updated = structuredClone(batch),
    event = '',
    note = '',
    related = () => {};
  if (action === 'line') {
    keys(body, [
      'revision',
      'lineId',
      'bonus',
      'deduction',
      'adjustment',
      'socialInsurance',
      'housingFund',
      'tax',
      'adjustmentNote',
      'checked',
      'checkNote',
    ]);
    if (!caps.edit) fail(403, '只有草稿或驳回的批次可核对修改');
    const i = updated.lines.findIndex((l) => l.id === body.lineId);
    if (i < 0) fail(404, '工资明细不存在');
    const current = updated.lines[i];
    for (const field of ['adjustmentNote', 'checkNote'])
      if (typeof body[field] !== 'string' || body[field].length > 500) fail(400, '说明格式无效');
    const amounts = Object.fromEntries(
      ['bonus', 'deduction', 'adjustment', 'socialInsurance', 'housingFund', 'tax'].map((k) => [
        k,
        cents(body[k], k === 'adjustment'),
      ]),
    );
    const changed = Object.entries(amounts).some(([k, v]) => v !== current[k]);
    if (typeof body.checked !== 'boolean') fail(400, '核对状态无效');
    if (changed || amounts.adjustment || amounts.deduction)
      text(body.adjustmentNote, '调整或扣款说明');
    if (body.checked) text(body.checkNote, '核对说明');
    updated.lines[i] = calculate({
      ...current,
      ...amounts,
      adjustmentNote: body.adjustmentNote || '',
      checked: body.checked,
      checkNote: body.checkNote || '',
      checkedBy: body.checked ? actor.id : '',
      checkedAt: body.checked ? new Date().toISOString() : '',
    });
    updated.lastEditedBy = actor.id;
    updated.editorIds = [...new Set([...(updated.editorIds || []), actor.id])];
    event = '核对工资明细';
    note = `${current.name}：${body.checkNote || body.adjustmentNote || '暂存'}`;
  } else if (action === 'refresh') {
    keys(body, ['revision']);
    if (!caps.edit) fail(403, '当前状态不能刷新来源');
    updated.lines = updated.lines.map((l) => {
      const e = employees.find((e) => e.id === l.employeeId);
      if (!e) fail(409, '员工档案已变更，请作废批次后重新生成');
      const source = sourceSnapshot(e, batch.period);
      return calculate({
        ...l,
        source,
        bonus:
          source.performance.length === 1
            ? Math.round((l.performanceBase * Number(source.performance[0].score)) / 100)
            : 0,
        checked: false,
        checkNote: '',
        checkedBy: '',
        checkedAt: '',
      });
    });
    updated.lastEditedBy = actor.id;
    updated.editorIds = [...new Set([...(updated.editorIds || []), actor.id])];
    event = '重新汇总考勤绩效';
    note = '重算绩效奖金，清除全部核对标记';
  } else if (action === 'submit') {
    keys(body, ['revision', 'reviewerId']);
    if (!caps.submit) fail(403, '当前状态不能提交审批');
    if (updated.lines.some((l) => !l.checked)) fail(400, '请逐人核对全部工资明细');
    updated.submittedBy = actor.id;
    if (!reviewCandidates(updated).some((u) => u.id === body.reviewerId))
      fail(400, '请选择有审批权限且未参与编制的其他人员');
    updated.reviewerId = body.reviewerId;
    updated.status = 'submitted';
    updated.submittedAt = new Date().toISOString();
    event = '提交审批';
    related = (r) =>
      notify(r.reviewerId, '工资批次待审批', `${r.period} 工资批次已提交，请核对审批。`, {
        batchId: r.id,
      });
  } else if (['approve', 'reject'].includes(action)) {
    keys(body, ['revision', 'note']);
    if (!caps.approve) fail(403, '仅指定审批人可审批，编制人不能审批自己的批次');
    note = text(body.note, '审批意见');
    updated.status = action === 'approve' ? 'approved' : 'rejected';
    updated.reviewedBy = actor.id;
    updated.reviewedAt = new Date().toISOString();
    updated.reviewNote = note;
    event = action === 'approve' ? '审批通过' : '审批驳回';
    related = (r) =>
      notify(r.submittedBy, '工资批次审批结果', `${r.period} 工资批次${event}。`, {
        batchId: r.id,
      });
  } else if (action === 'payment') {
    keys(body, [
      'revision',
      'lineId',
      'status',
      'amount',
      'paidAt',
      'receiptNo',
      'note',
      'materials',
    ]);
    if (!caps.pay) fail(403, '审批通过后才可登记实际发放');
    const line = updated.lines.find((l) => l.id === body.lineId);
    if (!line) fail(404, '工资明细不存在');
    if (line.payment?.status === 'success') fail(409, '此员工已成功发放，不能重复登记');
    if (!['success', 'failed'].includes(body.status)) fail(400, '请选择发放结果');
    note = text(body.note, '发放说明');
    let amount = 0,
      paidAt = '',
      receiptNo = '';
    if (body.status === 'success') {
      amount = cents(body.amount);
      if (amount !== line.netPay) fail(400, '本次实际发放金额须与核准实发金额一致');
      paidAt = text(body.paidAt, '发放日期', 10);
      if (
        !/^20\d{2}-\d{2}-\d{2}$/.test(paidAt) ||
        !Number.isFinite(Date.parse(paidAt)) ||
        new Date(paidAt).toISOString().slice(0, 10) !== paidAt ||
        paidAt > new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
      )
        fail(400, '请选择有效且不晚于今天的发放日期');
      receiptNo = text(body.receiptNo, '银行流水号或发放凭证编号', 100);
    }
    const plan = prepareNoticeMaterials(
      state,
      actor,
      batch,
      body.materials || [],
      'payrollBatchId',
    );
    // Evidence is append-only; another employee's receipt cannot be removed by this operation.
    if (plan.attachments.some((f) => state.attachments.some((old) => old.id === f.id)))
      fail(400, '请为本次发放上传独立凭证');
    const payment = {
      status: body.status,
      amount,
      paidAt,
      receiptNo,
      note,
      recordedBy: actor.realName,
      recordedAt: new Date().toISOString(),
      materials: plan.attachments.map(noticeMaterialMetadata),
    };
    line.payment = payment;
    line.paymentHistory.push(payment);
    updated.status = updated.lines.every((l) => l.payment?.status === 'success')
      ? 'paid'
      : 'paying';
    event = '登记发放结果';
    note = `${line.name}：${body.status === 'success' ? '成功' : '失败'}；${note}`;
    related = () => {
      for (const file of plan.attachments) store.put('attachments', file);
    };
  } else if (action === 'publish') {
    keys(body, ['revision']);
    if (!caps.publish || updated.lines.some((l) => l.payment?.status !== 'success'))
      fail(403, '全部员工发放成功后才能发布工资条');
    updated.status = 'published';
    updated.publishedAt = new Date().toISOString();
    event = '发布个人工资条';
    related = (r) => {
      for (const l of r.lines)
        notify(l.ownerId, '工资条已发布', `${r.period} 工资条已发布，请前往我的工资条查看。`, {
          slipId: l.id,
        });
    };
  } else if (action === 'cancel') {
    keys(body, ['revision', 'note']);
    if (!caps.cancel) fail(403, '仅草稿或被驳回的批次可以作废');
    note = text(body.note, '作废原因');
    updated.status = 'cancelled';
    event = '作废批次';
  } else fail(404, '薪资操作不存在');
  send(batchView(persist(updated, event, note, related)));
  return true;
}
