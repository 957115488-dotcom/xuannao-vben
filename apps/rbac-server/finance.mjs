import { nextId } from './snowflake.mjs';
import { isOfficeSource, officeFinanceSummary, validateOfficeBill } from './office-finance.mjs';
import { validateCollectionBill, collectionCondition } from './receivable-rules.mjs';
import { randomUUID, createHash } from 'node:crypto';
import { filterFinanceRows } from './finance-list.mjs';
import {
  FINANCE_DEFINITIONS as D,
  FINANCE_STATUS,
  financeAllowed,
  financeAll,
} from './finance-model.mjs';
import { isAdmin } from './engine.mjs';
import { uploadedMaterial, attachmentData } from './material-files.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const text = (v, label, max = 500) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max)
    fail(400, `${label}不能为空且最多 ${max} 字`);
  return v.trim();
};
export const cents = (v) => {
  if (
    typeof v !== 'number' ||
    !Number.isFinite(v) ||
    v < 0 ||
    v > 1e10 ||
    Math.abs(v * 100 - Math.round(v * 100)) > 0.0001
  )
    fail(400, '金额必须为非负数且最多两位小数');
  return Math.round(v * 100);
};
const money = (n) => Math.round(n) / 100;
const day = (v) => {
  if (
    typeof v !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
    !Number.isFinite(Date.parse(v)) ||
    new Date(v).toISOString().slice(0, 10) !== v
  )
    fail(400, '日期无效');
  return v;
};
const month = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v))
    fail(400, '会计月份无效');
  return v;
};
const all = (s, a, type) =>
  s.hr_records.filter(
    (r) => r.tenantId === a.tenantId && (!type || r.type === type),
  );
const get = (s, a, id, type) => {
  const r = all(s, a, type).find((r) => r.id === id);
  if (!r) fail(400, '关联记录不存在或不属于当前公司');
  return r;
};
const enabled = (s, a, id, type) => {
  const r = get(s, a, id, type);
  if (r.status !== 'active') fail(400, `${r.name}已停用`);
  return r;
};
const access = (s, a, r, action) => {
  if (!financeAllowed(s, a, r, action)) fail(403, '没有该财务操作的数据权限');
};
const full = (s, a, type, action = 'read') => {
  if (!financeAll(s, a, type, action)) fail(403, '需要公司范围的财务权限');
};
const posted = (r) =>
  r.status === 'posted' ||
  (r.type === 'fin_journal' && r.status === 'reversed');
const control = (r) =>
  ({ receivable: '1122', payable: '2202', expense: '2241', loan: '1221' })[
    r.kind
  ];
const sign = (r) => (r.refundOf ? -1 : 1);
const line = (subject, debit, credit, extra = {}) => ({
  subject,
  debit: money(debit),
  credit: money(credit),
  ...extra,
});
function periodOpen(s, a, date) {
  day(date);
  const p = all(s, a, 'fin_period').find((p) => p.month === date.slice(0, 7));
  if (!p) fail(409, '请先建立对应会计期间');
  if (p.status === 'closed') fail(409, '该期间已结账，不能记账或更改');
}
function subject(s, a, code) {
  const r = all(s, a, 'fin_subject').find(
    (r) => r.code === code && r.status === 'active',
  );
  if (!r) fail(400, `科目 ${code} 不存在或已停用`);
  return r;
}
function settled(s, a, billId) {
  return all(s, a, 'fin_payment')
    .filter(posted)
    .reduce(
      (n, p) =>
        n +
        sign(p) *
          (p.allocations || [])
            .filter((x) => x.billId === billId)
            .reduce((v, x) => v + cents(x.amount), 0),
      0,
    );
}
function balance(s, a, accountId) {
  return all(s, a, 'fin_journal')
    .filter(posted)
    .flatMap((j) => j.lines)
    .filter((l) => l.accountId === accountId)
    .reduce((n, l) => n + cents(l.debit) - cents(l.credit), 0);
}
function reconciliationEntries(s, a) {
  const payments = all(s, a, 'fin_payment')
    .filter(posted)
    .filter((p) => financeAllowed(s, a, p, 'read'));
  const journals = all(s, a, 'fin_journal')
    .filter(posted)
    .filter(
      (j) =>
        j.opening !== '期初' &&
        financeAllowed(s, a, j, 'read') &&
        !payments.some((p) => p.journalId === j.id),
    );
  return [
    ...payments,
    ...journals.flatMap((j) =>
      j.lines.flatMap((l, i) =>
        l.accountId
          ? [
              {
                ...j,
                id: `${j.id}#${i}`,
                status: 'posted',
                accountId: l.accountId,
                direction: l.debit ? '收款' : '付款',
                amount: l.debit || l.credit,
                reference: j.number,
              },
            ]
          : [],
      ),
    ),
  ];
}
function budgetUsed(s, a, b) {
  return all(s, a, 'fin_bill')
    .filter(
      (r) =>
        r.budgetId === b.id &&
        ['pending', 'review', 'approved', 'posted'].includes(r.status),
    )
    .reduce(
      (v, r) => {
        v.committed += cents(r.amount);
        if (r.status === 'posted') v.executed += cents(r.amount);
        return v;
      },
      { committed: 0, executed: 0 },
    );
}
function project(s, a, r) {
  const result = { ...r };
  if (r.sourceId)
    result.sourceName =
      all(s, a).find((x) => x.id === r.sourceId)?.name ||
      (r.payrollSource ? '人事薪资批次' : r.name);
  if (r.type === 'fin_bill') {
    result.settled = money(settled(s, a, r.id) + cents(r.offset || 0));
    result.remaining = money(cents(r.amount) - cents(result.settled));
    result.settlementStatus =
      r.status !== 'posted'
        ? r.status
        : result.remaining === 0
          ? 'settled'
          : result.settled > 0
            ? 'partial'
            : 'posted';
    result.overdue =
      r.status === 'posted' &&
      result.remaining > 0 &&
      r.dueDate <
        new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
    result.overdueDays = result.overdue
      ? Math.floor(
          (Date.parse(
            new Date().toLocaleDateString('en-CA', {
              timeZone: 'Asia/Shanghai',
            }),
          ) -
            Date.parse(r.dueDate)) /
            86400000,
        )
      : 0;
  }
  if (r.type === 'fin_account') result.balance = money(balance(s, a, r.id));
  if (r.type === 'fin_budget') {
    const u = budgetUsed(s, a, r);
    result.committed = money(u.committed);
    result.executed = money(u.executed);
    result.available = money(cents(r.amount) - u.committed);
  }
  if (r.type === 'fin_bill' && r.kind === 'loan')
    result.outstanding = money(
      settled(s, a, r.id) -
        all(s, a, 'fin_bill')
          .filter((b) => b.advanceId === r.id && b.status === 'posted')
          .reduce((n, b) => n + cents(b.offset || 0), 0),
    );
  if (result.files)
    result.files = result.files.map(({ path, data, ...f }) => f);
  result.canEdit =
    financeAllowed(s, a, r, 'update') &&
    !r.payrollSource &&
    (r.status === 'draft' ||
      ['fin_partner', 'fin_subject', 'fin_account'].includes(r.type));
  result.actions = actions(s, a, r);
  return result;
}
function actions(s, a, r) {
  const list = [];
  const can = (p) => financeAllowed(s, a, r, p);
  const master = ['fin_partner', 'fin_account', 'fin_subject'].includes(r.type);
  if (master) {
    if (financeAll(s, a, r.type, 'update'))
      list.push(r.status === 'active' ? 'disable' : 'enable');
    return list;
  }
  if (r.type === 'fin_period') {
    if (can('settle') && (r.status === 'open' || isAdmin(s, a)))
      list.push(r.status === 'open' ? 'close' : 'reopen');
    return list;
  }
  if (r.type === 'fin_statement') {
    if (can('settle') && ['draft','matched'].includes(r.status)) list.push(r.status === 'matched' ? 'unmatch' : 'match');
    if (r.status === 'draft' && can('update')) list.push('cancel');
    return list;
  }
  if (r.status === 'draft' && can('update')) list.push('submit', 'cancel');
  if (
    ['pending', 'review'].includes(r.status) &&
    r.ownerId === a.id &&
    can('update')
  )
    list.push('withdraw');
  if (
    ['pending', 'review'].includes(r.status) &&
    r.ownerId !== a.id &&
    can('approve') &&
    (r.status !== 'review' || r.reviewerId !== a.id)
  )
    list.push('approve', 'reject');
  if (r.status === 'approved' && can('settle')) list.push('post');
  if (r.status === 'approved' && can('approve') && r.ownerId !== a.id)
    list.push('reject');
  if (
    r.status === 'posted' &&
    can('settle') &&
    ['fin_journal', 'fin_bill', 'fin_invoice'].includes(r.type) &&
    (!r.sourceId || r.type !== 'fin_journal' || r.payrollSource)
  )
    list.push('reverse');
  if (
    r.status === 'posted' &&
    r.type === 'fin_budget' &&
    can('approve') &&
    r.ownerId !== a.id
  )
    list.push('adjust');
  if (
    r.status === 'posted' &&
    r.type === 'fin_payment' &&
    !r.refundOf &&
    can('create')
  )
    list.push('refund');
  return list;
}
function validate(s, a, section, input, prior) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    fail(400, '单据格式无效');
  const def = D[section];
  const allowed = new Set([
    ...def.fields.map((f) => f.key),
    'lines',
    'allocations',
    'sourceId',
    'version',
    'requestId',
  ]);
  for (const k of Object.keys(input))
    if (!allowed.has(k)) fail(400, `不允许修改 ${k}`);
  const r = { ...(prior || {}) };
  for (const f of def.fields) {
    if (input[f.key] === undefined && prior) continue;
    let v = input[f.key];
    if (v === undefined || v === null || v === '') {
      if (f.required) fail(400, `${f.label}不能为空`);
      r[f.key] = ['files', 'items'].includes(f.kind)
        ? []
        : f.kind === 'money'
          ? 0
          : '';
      continue;
    }
    if (f.kind === 'items') {
      if (
        !Array.isArray(v) ||
        v.length > 100 ||
        v.some((x) => !x || typeof x !== 'object' || Array.isArray(x))
      )
        fail(400, '费用明细格式无效或超过100行');
      v = v.map((x) => ({
        name: text(x.name, '明细说明', 200),
        date: day(x.date),
        amount: money(cents(x.amount)),
      }));
    } else if (f.kind === 'files') {
      if (!Array.isArray(v) || v.length > 30) fail(400, '附件最多30个');
      const seen = new Set();
      v = v.map((file) => {
        if (file.id) {
          const old = prior?.files?.find((x) => x.id === file.id);
          if (!old || seen.has(file.id)) fail(400, '附件引用无效');
          seen.add(file.id);
          return old;
        }
        return { id: nextId(), ...uploadedMaterial(file.uploadId, a) };
      });
    } else if (f.kind === 'money') {
      cents(v);
    } else if (f.kind === 'rate') {
      if (typeof v !== 'number' || v < 0 || v > 100 || !Number.isFinite(v))
        fail(400, '税率无效');
    } else if (f.kind === 'date') day(v);
    else if (f.kind === 'month') month(v);
    else if (f.kind === 'select') {
      if (!f.options.includes(v)) fail(400, `${f.label}选项无效`);
    } else if (f.kind === 'department') {
      if (!s.depts.some((d) => d.id === v && d.tenantId === a.tenantId))
        fail(400, '部门无效');
    } else if (f.kind === 'subject') {
      subject(s, a, v);
    } else if (['partner', 'account'].includes(f.kind)) {
      enabled(s, a, v, `fin_${f.kind}`);
    } else if (['bill', 'budget'].includes(f.kind)) {
      get(s, a, v, `fin_${f.kind}`);
    } else v = text(v, f.label, f.kind === 'textarea' ? 4000 : 200);
    r[f.key] = v;
  }
  r.type = def.type;
  if (
    r.type === 'fin_partner' &&
    !financeAll(s, a, 'fin_partner', 'update') &&
    r.category !== '员工'
  )
    fail(403, '个人收款资料不能修改为其他往来类型');
  if (def.kind) r.kind = def.kind;
  if (
    [
      'fin_bill',
      'fin_payment',
      'fin_invoice',
      'fin_budget',
      'fin_statement',
    ].includes(r.type) &&
    !(r.amount > 0)
  )
    fail(400, '金额必须大于零');
  if (r.type === 'fin_bill') {
    if (
      r.items?.length &&
      r.items.reduce((n, x) => n + cents(x.amount), 0) !== cents(r.amount)
    )
      fail(400, '费用明细合计必须等于报销金额');
    if (r.dueDate < r.date) fail(400, '到期日不能早于业务日期');
    if (cents(r.taxAmount || 0) >= cents(r.amount))
      fail(400, '税额必须小于总额');
    const sc = subject(s, a, r.subject);
    if (r.kind === 'receivable' && sc.category !== '收入')
      fail(400, '应收业务科目请选择收入科目');
    if (
      ['payable', 'expense'].includes(r.kind) &&
      !['资产', '成本', '费用'].includes(sc.category)
    )
      fail(400, '支出业务请选择资产、成本或费用科目');
    if (r.kind === 'loan' && (r.taxAmount || r.budgetId || r.advanceId))
      fail(400, '借款不能带税额、预算或冲抵借款');
    if (r.advanceId) {
      const adv = get(s, a, r.advanceId, 'fin_bill');
      if (
        r.kind !== 'expense' ||
        adv.kind !== 'loan' ||
        adv.partnerId !== r.partnerId ||
        adv.status !== 'posted'
      )
        fail(400, '仅能冲抵同一员工已记账借款');
    }
    if (r.budgetId) {
      const b = get(s, a, r.budgetId, 'fin_budget');
      if (
        b.status !== 'posted' ||
        b.deptId !== r.deptId ||
        b.category !== r.category ||
        r.date < b.startDate ||
        r.date > b.endDate
      )
        fail(400, '预算必须已生效且与部门、类别、日期一致');
    }
  }
  if (r.type === 'fin_budget') {
    if (r.endDate < r.startDate) fail(400, '预算结束日不能早于开始日');
  }
  if (r.type === 'fin_payment') {
    const partner = enabled(s, a, r.partnerId, 'fin_partner');
    r.partnerSnapshot = {
      name: partner.name,
      bankName: partner.bankName,
      bankNumber: partner.bankNumber,
    };
    if (input.allocations !== undefined) r.allocations = input.allocations;
    if (
      !Array.isArray(r.allocations) ||
      !r.allocations.length ||
      r.allocations.length > 100 ||
      r.allocations.some((x) => !x || typeof x !== 'object' || Array.isArray(x))
    )
      fail(400, '请选择需要核销的应收应付单据');
    if (
      new Set(r.allocations.map((x) => x.billId)).size !== r.allocations.length
    )
      fail(400, '核销单据重复');
    r.allocations = r.allocations.map((x) => {
      if (!x || cents(x.amount) <= 0) fail(400, '核销金额必须大于零');
      const b = get(s, a, x.billId, 'fin_bill');
      access(s, a, b, 'read');
      if (b.partnerId !== r.partnerId || b.status !== 'posted')
        fail(400, '核销单据必须为同一往来单位的已记账单据');
      const direction = b.kind === 'receivable' ? '收款' : '付款';
      if (!r.refundOf && direction !== r.direction)
        fail(400, '收付方向与单据不一致');
      return { billId: b.id, amount: x.amount };
    });
    if (
      r.allocations.reduce((n, x) => n + cents(x.amount), 0) !== cents(r.amount)
    )
      fail(400, '核销金额合计必须等于实际收付款金额');
  }
  if (r.type === 'fin_invoice') {
    const b = get(s, a, r.billId, 'fin_bill');
    access(s, a, b, 'read');
    if (
      b.partnerId !== r.partnerId ||
      b.kind === 'loan' ||
      r.direction !== (b.kind === 'receivable' ? '销项' : '进项')
    )
      fail(400, '发票购销方、方向与业务单据不一致');
    r.taxAmount = money(
      Math.round((cents(r.amount) * r.taxRate) / (100 + r.taxRate)),
    );
    r.netAmount = money(cents(r.amount) - cents(r.taxAmount));
  }
  if (r.type === 'fin_journal')
    r.lines = journalLines(s, a, input.lines ?? r.lines);
  if (r.type === 'fin_account' && !['1001', '1002'].includes(r.subject))
    fail(400, '资金账户必须关联库存现金或银行存款');
  if (r.type === 'fin_subject') {
    if (!/^\d{4,12}$/.test(r.code)) fail(400, '科目编码需为4至12位数字');
    if (
      prior &&
      all(s, a, 'fin_journal').some((j) =>
        j.lines?.some((l) => l.subject === prior.code),
      ) &&
      ['code', 'category', 'direction'].some((k) => r[k] !== prior[k])
    )
      fail(409, '已使用科目的编码、分类和方向不能修改');
  }
  return r;
}
function journalLines(s, a, lines) {
  if (
    !Array.isArray(lines) ||
    lines.length < 2 ||
    lines.length > 200 ||
    lines.some((l) => !l || typeof l !== 'object' || Array.isArray(l))
  )
    fail(400, '凭证需要 2–200 条分录');
  let d = 0,
    c = 0;
  const out = lines.map((l) => {
    subject(s, a, l.subject);
    const debit = cents(l.debit || 0),
      credit = cents(l.credit || 0);
    if (debit > 0 === credit > 0) fail(400, '每条分录必须且只能填写借方或贷方');
    d += debit;
    c += credit;
    const extra = {};
    if (['1001', '1002'].includes(l.subject)) {
      const account = enabled(s, a, l.accountId, 'fin_account');
      if (account.subject !== l.subject) fail(400, '资金账户与科目不一致');
      extra.accountId = l.accountId;
    }
    if (l.partnerId) {
      enabled(s, a, l.partnerId, 'fin_partner');
      extra.partnerId = l.partnerId;
    }
    if (l.billId) {
      get(s, a, l.billId, 'fin_bill');
      extra.billId = l.billId;
    }
    if (l.cashflow) {
      if (!['经营', '投资', '筹资', '期初'].includes(l.cashflow))
        fail(400, '现金流分类无效');
      extra.cashflow = l.cashflow;
    } else if (extra.accountId) fail(400, '资金分录必须选择现金流分类');
    return line(l.subject, debit, credit, extra);
  });
  if (d !== c) fail(400, '凭证借贷不平衡');
  return out;
}
function unique(s, a, r) {
  validateCollectionBill(s,r);
  validateOfficeBill(s,r);
  const peers = all(s, a, r.type).filter(
    (x) => x.id !== r.id && x.status !== 'cancelled' && x.status !== 'reversed',
  );
  let keys = [];
  if (
    r.type === 'fin_bill' &&
    r.kind === 'expense' &&
    r.receiptNumber &&
    peers.some(
      (p) => p.kind === 'expense' && p.receiptNumber === r.receiptNumber,
    )
  )
    fail(409, '该报销票据已被使用，请勿重复报销');
  if (r.type === 'fin_subject') keys = ['code'];
  if (r.type === 'fin_partner') keys = ['name'];
  if (r.type === 'fin_account') keys = ['bankNumber'];
  if (r.type === 'fin_period') keys = ['month'];
  if (['fin_invoice', 'fin_statement', 'fin_payment'].includes(r.type))
    keys =
      r.type === 'fin_invoice' ? ['reference'] : ['accountId', 'reference'];
  if (keys.length && peers.some((x) => keys.every((k) => x[k] === r[k])))
    fail(409, '编号、账户或流水重复，请检查已有记录');
  if (
    r.type === 'fin_bill' &&
    r.sourceId &&
    !isOfficeSource(all(s,a).find(x=>x.id===r.sourceId)) &&
    peers.some((x) => x.sourceId === r.sourceId)
  )
    fail(409, '该业务来源已生成财务单据');
}
function save(store, a, r, label) {
  r.version = (r.version || 0) + 1;
  r.updatedAt = new Date().toISOString();
  r.history = [
    ...(r.history || []),
    { at: r.updatedAt, actor: a.realName, actorId: a.id, action: label },
  ];
  store.put('hr_records', r);
  store.audit(a, label, r.id, r.name || r.code || r.month || '');
  return r;
}
function journal(store, s, a, source, lines, label) {
  periodOpen(s, a, source.date);
  for (const accountId of new Set(
    lines.map((l) => l.accountId).filter(Boolean),
  )) {
    const change = lines
      .filter((l) => l.accountId === accountId)
      .reduce((n, l) => n + cents(l.debit) - cents(l.credit), 0);
    if (balance(s, a, accountId) + change < 0)
      fail(409, '记账后资金账户余额不能为负');
  }
  const r = {
    id: nextId(),
    tenantId: a.tenantId,
    type: 'fin_journal',
    name: label,
    date: source.date,
    ownerId: a.id,
    deptId: a.deptId,
    status: 'posted',
    opening: '普通',
    sourceId: source.id,
    number: `记-${source.date.replaceAll('-', '')}-${randomUUID().slice(0, 8)}`,
    lines: journalLines(s, a, lines),
    notes: source.notes || '',
    version: 0,
  };
  save(store, a, r, '自动记账');
  return r;
}
function budgetCheck(s, a, r) {
  if (!r.budgetId) return;
  const b = get(s, a, r.budgetId, 'fin_budget');
  const used =
    budgetUsed(s, a, b).committed -
    (['pending', 'review', 'approved', 'posted'].includes(
      get(s, a, r.id, 'fin_bill').status,
    )
      ? cents(r.amount)
      : 0);
  if (used + cents(r.amount) > cents(b.amount))
    fail(409, '可用预算不足，请先审批预算调整');
}
function post(store, s, a, r) {
  if (r.type === 'fin_bill' && r.sourceId) {
    const original = get(s, a, r.sourceId);
    if (isOfficeSource(original)) validateOfficeBill(s,r);
    else if (
      cents(original.amount) !== cents(r.amount) ||
      !['approved', 'completed'].includes(original.status)
    )
      fail(409, '来源业务金额或状态不一致，请核对后重新生成财务单据');
  }
  if (r.type === 'fin_budget') {
    if (
      all(s, a, 'fin_budget').some(
        (b) =>
          b.id !== r.id &&
          b.status === 'posted' &&
          b.deptId === r.deptId &&
          b.category === r.category &&
          b.startDate <= r.endDate &&
          b.endDate >= r.startDate,
      )
    )
      fail(409, '同部门同类别的生效预算期间不能重叠');
    return;
  }
  periodOpen(s, a, r.date);
  if (r.type === 'fin_bill') {
    budgetCheck(s, a, r);
    const n = cents(r.amount),
      tax = cents(r.taxAmount || 0),
      extra = { partnerId: r.partnerId, billId: r.id };
    let lines;
    if (r.kind === 'receivable')
      lines = [
        line('1122', n, 0, extra),
        line(r.subject, 0, n - tax, extra),
        ...(tax ? [line('222102', 0, tax, extra)] : []),
      ];
    else if (r.kind === 'loan') {
      return;
    } else
      lines = [
        line(r.subject, n - tax, 0, extra),
        ...(tax ? [line('222101', tax, 0, extra)] : []),
        line(control(r), 0, n, extra),
      ];
    if (r.advanceId) {
      const advance = get(s, a, r.advanceId, 'fin_bill');
      const paid = all(s, a, 'fin_payment')
        .filter(posted)
        .reduce(
          (n, p) =>
            n +
            sign(p) *
              (p.allocations || [])
                .filter((x) => x.billId === advance.id)
                .reduce((v, x) => v + cents(x.amount), 0),
          0,
        );
      const used = all(s, a, 'fin_bill')
        .filter((x) => x.advanceId === advance.id && x.status === 'posted')
        .reduce((n, x) => n + cents(x.offset || 0), 0);
      const offset = Math.min(n, paid - used);
      if (offset <= 0) fail(409, '借款尚未支付或已全部冲抵');
      r.offset = money(offset);
      lines.push(
        line('2241', offset, 0, extra),
        line('1221', 0, offset, { ...extra, billId: advance.id }),
      );
    }
    const j = journal(
      store,
      s,
      a,
      r,
      lines,
      `${D[Object.keys(D).find((k) => D[k].kind === r.kind)].title}：${r.name}`,
    );
    r.journalId = j.id;
  }
  if (r.type === 'fin_payment') {
    enabled(s, a, r.accountId, 'fin_account');
    const partner = enabled(s, a, r.partnerId, 'fin_partner');
    if (
      r.partnerSnapshot &&
      ['name', 'bankName', 'bankNumber'].some(
        key => r.partnerSnapshot[key] !== partner[key],
      )
    )
      fail(409, '往来单位收付款资料已变更，请退回重新审核');
    const n = cents(r.amount);
    if (r.direction === '付款' && balance(s, a, r.accountId) < n)
      fail(409, '账户账面余额不足');
    for (const x of r.allocations) {
      const b = get(s, a, x.billId, 'fin_bill');
      if (b.status !== 'posted') fail(409, '关联业务单据状态已变化');
      if (
        !r.refundOf &&
        settled(s, a, b.id) + cents(b.offset || 0) + cents(x.amount) >
          cents(b.amount)
      )
        fail(409, '核销金额超过未结余额');
    }
    if (r.refundOf) {
      const original = get(s, a, r.refundOf, 'fin_payment');
      for (const x of r.allocations) {
        const orig = original.allocations.find((y) => y.billId === x.billId);
        const refunded = all(s, a, 'fin_payment')
          .filter((p) => p.refundOf === original.id && posted(p))
          .flatMap((p) => p.allocations)
          .filter((y) => y.billId === x.billId)
          .reduce((n, y) => n + cents(y.amount), 0);
        if (!orig || refunded + cents(x.amount) > cents(orig.amount))
          fail(409, '退款超过原收付金额');
        const b = get(s, a, x.billId, 'fin_bill');
        if (b.kind === 'loan') {
          const offset = all(s, a, 'fin_bill')
            .filter((z) => z.advanceId === b.id && z.status === 'posted')
            .reduce((n, z) => n + cents(z.offset || 0), 0);
          if (settled(s, a, b.id) - cents(x.amount) < offset)
            fail(409, '退还借款不能超过尚未冲抵的金额');
        }
      }
    }
    const bank = get(s, a, r.accountId, 'fin_account');
    const incoming = r.direction === '收款';
    const lines = [
      line(bank.subject, incoming ? n : 0, incoming ? 0 : n, {
        accountId: bank.id,
        cashflow: r.cashflow,
        partnerId: r.partnerId,
      }),
      ...r.allocations.map((x) => {
        const b = get(s, a, x.billId, 'fin_bill');
        return line(
          control(b),
          incoming ? 0 : cents(x.amount),
          incoming ? cents(x.amount) : 0,
          { partnerId: r.partnerId, billId: b.id },
        );
      }),
    ];
    r.journalId = journal(
      store,
      s,
      a,
      r,
      lines,
      `${r.refundOf ? '退收退款' : '收付款'}：${r.name}`,
    ).id;
  }
  if (r.type === 'fin_invoice') {
    const b = get(s, a, r.billId, 'fin_bill');
    if (b.status !== 'posted') fail(409, '业务单据尚未记账');
    const invoices = all(s, a, 'fin_invoice').filter(
      (x) => x.billId === b.id && posted(x),
    );
    if (
      invoices.reduce((n, x) => n + cents(x.amount), 0) + cents(r.amount) >
      cents(b.amount)
    )
      fail(409, '累计发票金额超过业务单据');
    if (
      invoices.reduce((n, x) => n + cents(x.taxAmount), 0) +
        cents(r.taxAmount) >
      cents(b.taxAmount || 0)
    )
      fail(409, '累计税额超过业务单据税额，请检查税率和含税金额');
  }
  if (r.type === 'fin_journal') {
    r.lines = journalLines(s, a, r.lines);
    if (r.opening === '期初') {
      if (all(s, a, 'fin_journal').some((j) => posted(j) && j.date < r.date))
        fail(409, '期初日期不能晚于已有记账日期');
      if (r.lines.some((l) => l.accountId && l.cashflow !== '期初'))
        fail(400, '期初资金分录需选择期初现金流分类');
    } else if (r.lines.some((l) => l.cashflow === '期初'))
      fail(400, '普通凭证不能使用期初现金流分类');
    const ids = [...new Set(r.lines.map((l) => l.accountId).filter(Boolean))];
    for (const id of ids)
      if (
        balance(s, a, id) +
          r.lines
            .filter((l) => l.accountId === id)
            .reduce((n, l) => n + cents(l.debit) - cents(l.credit), 0) <
        0
      )
        fail(409, '记账后资金账户余额不能为负');
    r.number ||= `记-${r.date.replaceAll('-', '')}-${randomUUID().slice(0, 8)}`;
  }
}

export function financeReport(s, a, from, to) {
  full(s, a, 'fin_journal');
  day(from);
  day(to);
  if (from > to) fail(400, '起止日期无效');
  const js = all(s, a, 'fin_journal')
    .filter(posted)
    .filter((j) => j.date <= to);
  const detail = js.flatMap((j) =>
    j.lines.map((l) => ({
      ...l,
      id: j.id,
      number: j.number,
      date: j.date,
      name: j.name,
      sourceId: j.sourceId,
      opening: j.opening,
    })),
  );
  const trial = all(s, a, 'fin_subject')
    .map((sc) => {
      const rows = detail.filter((l) => l.subject === sc.code);
      const opening = rows
        .filter((l) => l.date < from || l.opening === '期初')
        .reduce((n, l) => n + cents(l.debit) - cents(l.credit), 0);
      const current = rows.filter(
        (l) => l.date >= from && l.opening !== '期初',
      );
      const debit = current.reduce((n, l) => n + cents(l.debit), 0),
        credit = current.reduce((n, l) => n + cents(l.credit), 0);
      return {
        code: sc.code,
        name: sc.name,
        category: sc.category,
        opening: money(opening),
        debit: money(debit),
        credit: money(credit),
        closing: money(opening + debit - credit),
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
  const total = (cat) =>
    money(
      trial
        .filter((r) => r.category === cat)
        .reduce((n, r) => n + Math.round(r.closing * 100), 0),
    );
  const profit = money(
    -trial
      .filter((r) => ['收入', '成本', '费用'].includes(r.category))
      .reduce((n, r) => n + Math.round(r.closing * 100), 0),
  );
  const income = (cat) =>
    money(
      detail
        .filter(
          (l) =>
            l.date >= from &&
            l.opening !== '期初' &&
            !js.find((j) => j.id === l.id)?.closingTransfer &&
            trial.find((t) => t.code === l.subject)?.category === cat,
        )
        .reduce((n, l) => n + cents(l.credit) - cents(l.debit), 0),
    );
  const cashflows = ['经营', '投资', '筹资'].map((category) => {
    const lines = detail.filter(
      (l) => l.date >= from && l.cashflow === category,
    );
    const inflow = money(lines.reduce((n, l) => n + cents(l.debit), 0)),
      outflow = money(lines.reduce((n, l) => n + cents(l.credit), 0));
    return {
      category,
      inflow,
      outflow,
      net: money(Math.round(inflow * 100) - Math.round(outflow * 100)),
    };
  });
  return {
    from,
    to,
    trial,
    detail: detail.filter((l) => l.date >= from),
    balanceSheet: {
      assets: total('资产'),
      liabilities: -total('负债'),
      equity: -total('权益'),
      unclosedProfit: profit,
      difference: money(
        Math.round(
          (total('资产') + total('负债') + total('权益') - profit) * 100,
        ),
      ),
    },
    profit: {
      revenue: income('收入'),
      cost: -income('成本'),
      expenses: -income('费用'),
      net: money(
        Math.round((income('收入') + income('成本') + income('费用')) * 100),
      ),
    },
    cashflows,
  };
}

export function handleFinance({
  path,
  method,
  body,
  url,
  state,
  actor,
  store,
  send,
}) {
  if (!path.startsWith('/api/finance/')) return false;
  const [section, id, operation] = path
    .slice('/api/finance/'.length)
    .split('/');
  if (section === 'history' && method === 'GET') {
    const key = url.searchParams.get('section') || id;
    const legacy = {
      expenses: 'biz_expenses',
      payments: 'biz_payments',
      invoices: 'biz_invoices',
      budgets: 'biz_budgets',
      receivables: 'biz_collections',
      payables: 'biz_purchases',
    }[key];
    if (!legacy) fail(404, '历史台账不存在');
    const rows = all(state, actor, legacy).filter((r) =>
      financeAllowed(
        state,
        actor,
        { ...r, type: D[key].type, kind: D[key].kind },
        'read',
      ),
    );
    if (operation) {
      const row = rows.find((r) => r.id === operation);
      const file = row?.files?.find((f) => f.id === path.split('/')[7]);
      if (!file) fail(404, '附件不存在或无权访问');
      send({ name: file.name, data: attachmentData(file) });
      store.audit(actor, '下载历史财务附件', row.id, file.name);
      return true;
    }
    send(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        date: r.dueDate || r.startDate || r.createdAt?.slice(0, 10),
        amount: r.amount,
        status: r.status,
        reference: r.reference,
        notes: r.notes,
        files: (r.files || []).map(({ data, ...file }) => file),
        migrated: all(state, actor, 'fin_bill').some(
          (b) =>
            b.sourceId === r.id &&
            !['cancelled', 'reversed'].includes(b.status),
        ),
      })),
    );
    return true;
  }
  if (section === 'reports' && method === 'GET') {
    send(
      financeReport(
        state,
        actor,
        url.searchParams.get('from'),
        url.searchParams.get('to'),
      ),
    );
    return true;
  }
  if (section === 'payroll-sources') {
    full(state, actor, 'fin_journal', 'create');
    const candidates = (s) =>
      all(s, actor, 'payroll_batch')
        .filter((b) =>
          ['approved', 'paying', 'paid', 'published'].includes(b.status),
        )
        .flatMap((b) => {
          const accrual = {
            id: `payroll:${b.id}:accrual`,
            batchId: b.id,
            name: `${b.name || b.period} 薪资计提`,
            event: 'accrual',
            amount: money(
              b.lines.reduce((n, l) => n + l.grossPay - l.deduction, 0),
            ),
            date: `${b.period}-01`,
          };
          const payments = b.lines
            .filter((l) => l.payment?.status === 'success')
            .map((l) => ({
              id: `payroll:${b.id}:payment:${l.id}`,
              batchId: b.id,
              lineId: l.id,
              name: `${b.name || b.period} 薪资发放 · ${l.payment.receiptNo}`,
              event: 'payment',
              amount: money(l.payment.amount),
              date: l.payment.paidAt,
            }));
          return [accrual, ...payments].filter(
            (x) =>
              !all(s, actor, 'fin_journal').some(
                (j) => j.sourceId === x.id && j.status !== 'cancelled',
              ),
          );
        });
    if (method === 'GET') {
      send(candidates(state));
      return true;
    }
    if (method !== 'POST') fail(405, '不支持的操作');
    let result;
    store.transaction(() => {
      if (store.storage === 'mysql')
        store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(
          state.users
            .filter((u) => u.tenantId === actor.tenantId)
            .map((u) => u.id)
            .sort()[0],
        );
      const s = store.load();
      full(s, actor, 'fin_journal', 'create');
      const source = candidates(s).find((x) => x.id === body.sourceId);
      if (!source) fail(409, '该薪资来源已生成凭证或状态已变化');
      const batch = get(s, actor, source.batchId, 'payroll_batch');
      let lines;
      if (source.event === 'accrual') {
        const sum = (k) => batch.lines.reduce((n, l) => n + l[k], 0);
        const net = sum('netPay'),
          social = sum('socialInsurance') + sum('housingFund'),
          tax = sum('tax'),
          expense = sum('grossPay') - sum('deduction');
        lines = [
          line('6602', expense, 0),
          ...(net ? [line('2211', 0, net)] : []),
          ...(social ? [line('2241', 0, social)] : []),
          ...(tax ? [line('222103', 0, tax)] : []),
        ];
      } else {
        if (
          !all(s, actor, 'fin_journal').some(
            (j) =>
              j.sourceId === `payroll:${batch.id}:accrual` &&
              j.status === 'posted',
          )
        )
          fail(409, '请先记账该批次的薪资计提凭证');
        const account = enabled(s, actor, body.accountId, 'fin_account');
        lines = [
          line('2211', cents(source.amount), 0),
          line(account.subject, 0, cents(source.amount), {
            accountId: account.id,
            cashflow: '经营',
          }),
        ];
      }
      const r = {
        id: nextId(),
        tenantId: actor.tenantId,
        type: 'fin_journal',
        ownerId: actor.id,
        deptId: actor.deptId,
        name: source.name,
        date: day(body.date || source.date),
        opening: '普通',
        status: 'draft',
        version: 0,
        sourceId: source.id,
        payrollSource: true,
        lines: journalLines(s, actor, lines),
        notes: '由已批准薪资批次生成；请财务复核并记账。',
        files: [],
      };
      periodOpen(s, actor, r.date);
      save(store, actor, r, '生成薪资凭证草稿');
      result = project(store.load(), actor, r);
    });
    send(result);
    return true;
  }
  if (section === 'sources' && method === 'GET') {
    full(state, actor, 'fin_bill', 'create');
    const used = new Set(
      all(state, actor, 'fin_bill')
        .filter((r) => r.status !== 'cancelled' && r.status !== 'reversed')
        .map((r) => r.sourceId),
    );
    send(
      all(state, actor)
        .filter(
          (r) =>
            ['biz_expenses', 'biz_collections', 'biz_purchases'].includes(
              r.type,
            ) &&
            (r.type === 'biz_purchases' ? ['partial','completed'].includes(r.status) && officeFinanceSummary(state,r).available > 0 : ['approved','completed'].includes(r.status) && !used.has(r.id)),
        )
        .filter((r) => r.type === 'biz_purchases' || r.status !== 'completed')
        .filter(r=>r.type!=='biz_collections' || collectionCondition(state,r).ready)
        .map((r) => ({
          id: r.id,
          name: r.name,
          amount: r.type==='biz_purchases' ? officeFinanceSummary(state,r).available : r.amount,
          type: r.type,
          deptId: r.deptId,
          date: r.dueDate,
          notes: r.notes,
          ...(r.type === 'biz_collections' ? { partnerId: state.resources.find(c => c.type === 'customer' && c.tenantId === actor.tenantId && c.id === all(state, actor, 'biz_contracts').find(contract => contract.id === r.contractId)?.customerId)?.financePartnerId } : {}),
        })),
    );
    return true;
  }
  const def = D[section];
  if (!def) fail(404, '财务功能不存在');
  if (section === 'statements' && id === 'import' && method === 'POST') {
    full(state, actor, 'fin_statement', 'create');
    if (
      !Array.isArray(body.rows) ||
      !body.rows.length ||
      body.rows.length > 1000
    )
      fail(400, '每次导入1至1000条流水');
    let count = 0;
    store.transaction(() => {
      if (store.storage === 'mysql')
        store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(
          state.users
            .filter((u) => u.tenantId === actor.tenantId)
            .map((u) => u.id)
            .sort()[0],
        );
      const s = store.load();
      full(s, actor, 'fin_statement', 'create');
      for (const input of body.rows) {
        const r = validate(s, actor, 'statements', input);
        periodOpen(s, actor, r.date);
        Object.assign(r, {
          id: nextId(),
          tenantId: actor.tenantId,
          ownerId: actor.id,
          deptId: actor.deptId,
          status: 'draft',
          version: 0,
        });
        unique(s, actor, r);
        save(store, actor, r, '导入银行流水');
        s.hr_records.push(r);
        count++;
      }
    });
    send({ count });
    return true;
  }
  const relevant = (r) =>
    r.type === def.type && (!def.kind || r.kind === def.kind);
  if (id === 'context' && method === 'GET') {
    const visible = (type) =>
      all(state, actor, type)
        .filter((r) => financeAllowed(state, actor, r, 'read'))
        .map((r) => project(state, actor, r));
    send({
      definition: def,
      sources: financeAll(state, actor, 'fin_bill', 'create'),
      statuses: FINANCE_STATUS,
      me: { id: actor.id, deptId: actor.deptId },
      create: financeAllowed(
        state,
        actor,
        {
          type: def.type,
          kind: def.kind,
          tenantId: actor.tenantId,
          ownerId: actor.id,
          deptId: actor.deptId,
        },
        'create',
      ),
      partners: visible('fin_partner'),
      accounts: visible('fin_account'),
      subjects: visible('fin_subject'),
      bills: visible('fin_bill'),
      budgets: visible('fin_budget'),
      payments: reconciliationEntries(state, actor),
      departments: state.depts.filter((d) => d.tenantId === actor.tenantId),
    });
    return true;
  }
  if (method === 'GET') {
    const exporting = url.searchParams.get('export') === '1';
    let rows = all(state, actor)
      .filter(relevant)
      .filter((r) =>
        financeAllowed(state, actor, r, exporting ? 'export' : 'read'),
      );
    if (exporting) store.audit(actor, '导出财务', def.type);
    if (id) {
      const r = rows.find((r) => r.id === id);
      if (!r) fail(404, '记录不存在或无权访问');
      if (operation === 'files') {
        const file = r.files?.find((f) => f.id === path.split('/')[6]);
        if (!file) fail(404, '附件不存在');
        store.audit(actor, '下载财务附件', r.id, file.name);
        send({ name: file.name, data: attachmentData(file) });
        return true;
      }
      send(project(state, actor, r));
      return true;
    }
    const q = (url.searchParams.get('q') || '').toLowerCase(),
      status = url.searchParams.get('status');
    rows = rows
      .map((r) => project(state, actor, r))
      .filter(
        (r) =>
          (!q ||
            [r.name, r.number, r.reference, r.code, r.month, r.notes].some(
              (v) =>
                String(v || '')
                  .toLowerCase()
                  .includes(q),
            )) &&
          (!status ||
            (status === 'overdue'
              ? r.overdue
              : r.settlementStatus === status || r.status === status)),
      )
      .sort((a, b) =>
        String(b.updatedAt || '').localeCompare(a.updatedAt || ''),
      );
    rows = filterFinanceRows(rows, state.depts.filter(d => d.tenantId === actor.tenantId), url);
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1),
      size = Math.min(
        200,
        Math.max(1, Number(url.searchParams.get('size')) || 20),
      );
    const summary = {
      total: rows.length,
      amount: money(rows.reduce((n, r) => n + cents(r.amount || 0), 0)),
      remaining: money(
        rows
          .filter((r) => r.status === 'posted')
          .reduce((n, r) => n + Math.round((r.remaining || 0) * 100), 0),
      ),
      overdue: rows.filter((r) => r.overdue).length,
    };
    send({
      items: rows.slice((page - 1) * size, page * size),
      total: rows.length,
      summary,
    });
    return true;
  }
  if (!['POST', 'PUT'].includes(method)) fail(405, '不支持的操作');
  let result;
  store.transaction(() => {
    if (store.storage === 'mysql')
      store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(
        state.users
          .filter((u) => u.tenantId === actor.tenantId)
          .map((u) => u.id)
          .sort()[0],
      );
    const s = store.load();
    const a = s.users.find((u) => u.id === actor.id && u.enabled);
    if (!a) fail(403, '账号已停用');
    let r = id ? get(s, a, id, def.type) : null;
    if (r && !relevant(r)) fail(404, '单据不属于当前功能');
    if (r && r.version !== body.version) fail(409, '单据已更新，请刷新后重试');
    if (!id) {
      if (method !== 'POST') fail(405, '不支持的操作');
      text(body.requestId, '请求标识', 80);
      const hash = createHash('sha256')
        .update(JSON.stringify(body))
        .digest('hex');
      const existing = all(s, a, def.type).find(
        (x) => x.requestId === body.requestId && x.ownerId === a.id,
      );
      if (existing) {
        if (existing.requestHash !== hash) fail(409, '重复请求内容不一致');
        access(s, a, existing, 'read');
        result = project(s, a, existing);
        return;
      }
      r = validate(s, a, section, body);
      if (r.type === 'fin_statement') periodOpen(s, a, r.date);
      Object.assign(r, {
        id: nextId(),
        tenantId: a.tenantId,
        ownerId: a.id,
        deptId: r.deptId || a.deptId,
        status: def.master
          ? 'active'
          : section === 'periods'
            ? 'open'
            : 'draft',
        version: 0,
        requestId: body.requestId,
        requestHash: hash,
      });
      if (body.sourceId) {
        full(s,a,'fin_bill','create');
        const source=get(s,a,body.sourceId);
        if(source.type==='biz_purchases') { r.sourceId=source.id; validateOfficeBill(s,r); }
        else {
          if(!['biz_expenses','biz_collections'].includes(source.type)||source.status!=='approved')fail(400,'业务来源不可导入');
          if(cents(source.amount)!==cents(r.amount)||({biz_expenses:'expense',biz_collections:'receivable'})[source.type]!==r.kind)fail(400,'来源类型或金额不一致');
          r.sourceId=source.id;
        }
      }
      access(s, a, r, 'create');
      if ((def.master && def.type !== 'fin_partner') || section === 'periods')
        full(s, a, def.type, 'create');
      unique(s, a, r);
      save(store, a, r, '创建');
    } else if (!operation) {
      access(s, a, r, 'update');
      if (r.payrollSource)
        fail(409, '薪资来源凭证不可直接编辑，请退回作废后重新生成');
      if (!def.master && r.status !== 'draft') fail(409, '仅草稿可编辑');
      if (
        def.master &&
        r.type === 'fin_account' &&
        all(s, a, 'fin_journal').some((j) =>
          j.lines?.some((l) => l.accountId === r.id),
        ) &&
        ['subject', 'bankNumber'].some(
          (k) => body[k] !== undefined && body[k] !== r[k],
        )
      )
        fail(409, '已使用账户不能更换科目或账号');
      r = validate(s, a, section, body, r);
      unique(s, a, r);
      save(store, a, r, '编辑');
    } else {
      if (!actions(s, a, r).includes(operation) && operation !== 'adjust')
        fail(403, '当前状态或权限不允许操作；制单人与复核人必须分离');
      if (
        [
          'approve',
          'reject',
          'cancel',
          'reverse',
          'refund',
          'adjust',
          'close',
          'reopen',
        ].includes(operation)
      )
        text(body.note, '办理说明', 2000);
      if (operation === 'submit') {
        if (r.type === 'fin_bill') budgetCheck(s, a, r);
        r.status = 'pending';
      }
      if (operation === 'approve') {
        if (
          r.status === 'pending' &&
          r.type === 'fin_bill' &&
          r.amount >= 50000
        ) {
          r.status = 'review';
          r.reviewerId = a.id;
        } else r.status = 'approved';
        r.approverId = a.id;
      }
      if (operation === 'reject') {
        r.status = 'draft';
        delete r.reviewerId;
        delete r.approverId;
      }
      if (operation === 'withdraw') {
        r.status = 'draft';
        delete r.reviewerId;
        delete r.approverId;
      }
      if (operation === 'cancel') r.status = 'cancelled';
      if (operation === 'post') {
        if (r.approverId === r.ownerId) fail(409, '单据尚未有效复核');
        unique(s, a, r);
        post(store, s, a, r);
        r.status = 'posted';
      }
      if (operation === 'disable') {
        if (r.type === 'fin_account' && balance(s, a, r.id) !== 0)
          fail(409, '账户余额不为零，不能停用');
        if (
          r.type === 'fin_subject' &&
          ([
            '1001',
            '1002',
            '1122',
            '1221',
            '2202',
            '2241',
            '222101',
            '222102',
            '4103',
          ].includes(r.code) ||
            all(s, a, 'fin_journal').some((j) =>
              j.lines?.some((l) => l.subject === r.code),
            ))
        )
          fail(409, '系统控制或已使用科目不能停用');
        r.status = 'inactive';
      }
      if (operation === 'enable') r.status = 'active';
      if (operation === 'adjust') {
        if (r.type !== 'fin_budget' || r.status !== 'posted')
          fail(409, '只能调整生效预算');
        access(s, a, r, 'approve');
        if (r.ownerId === a.id) fail(403, '不能调整本人编制的预算');
        const n = cents(body.amount);
        if (n < budgetUsed(s, a, r).committed)
          fail(409, '新预算不能低于已占用金额');
        r.adjustments = [
          ...(r.adjustments || []),
          {
            before: r.amount,
            after: body.amount,
            actorId: a.id,
            note: body.note,
            at: new Date().toISOString(),
          },
        ];
        r.amount = body.amount;
      }
      if (operation === 'refund') {
        const n = cents(body.amount);
        if (n <= 0) fail(400, '退款金额必须大于零');
        let remaining = n;
        const allocations = [];
        for (const x of r.allocations) {
          const used = all(s, a, 'fin_payment')
            .filter(
              (p) =>
                p.refundOf === r.id &&
                !['cancelled', 'reversed'].includes(p.status),
            )
            .flatMap((p) => p.allocations)
            .filter((y) => y.billId === x.billId)
            .reduce((v, y) => v + cents(y.amount), 0);
          const take = Math.min(remaining, cents(x.amount) - used);
          if (take > 0) {
            allocations.push({ billId: x.billId, amount: money(take) });
            remaining -= take;
          }
        }
        if (remaining) fail(409, '退款超过可退金额');
        const refund = {
          ...r,
          id: nextId(),
          name: `退收退款：${r.name}`,
          date: day(body.date),
          reference: text(body.reference, '退款流水号'),
          direction: r.direction === '付款' ? '收款' : '付款',
          amount: body.amount,
          allocations,
          refundOf: r.id,
          status: 'draft',
          ownerId: a.id,
          version: 0,
          history: [],
          notes: body.note,
        };
        for (const k of [
          'requestId',
          'requestHash',
          'journalId',
          'approverId',
          'reviewerId',
        ])
          delete refund[k];
        unique(s, a, refund);
        save(store, a, refund, '创建退款申请');
        result = project(store.load(), a, refund);
        return;
      }
      if (operation === 'reverse') {
        const reversalDate = day(body.date);
        periodOpen(s, a, reversalDate);
        if (reversalDate < r.date) fail(400, '冲销日期不能早于原业务日期');
        if (
          r.type === 'fin_bill' &&
          (settled(s, a, r.id) ||
            all(s, a, 'fin_invoice').some(
              (i) => i.billId === r.id && posted(i),
            ))
        )
          fail(409, '请先处理关联结算、借款冲抵和发票');
        const original =
          r.type === 'fin_journal'
            ? r
            : r.journalId
              ? get(s, a, r.journalId, 'fin_journal')
              : null;
        if (original) {
          const reversed = {
            id: nextId(),
            date: reversalDate,
            notes: body.note,
          };
          const j = journal(
            store,
            s,
            a,
            reversed,
            original.lines.map((l) => ({
              ...l,
              debit: l.credit,
              credit: l.debit,
            })),
            `冲销 ${original.number}`,
          );
          r.reversalJournalId = j.id;
        }
        r.status = 'reversed';
      }
      if (operation === 'match') {
        periodOpen(s, a, r.date);
        const p = reconciliationEntries(s, a).find(
          (p) => p.id === body.paymentId,
        );
        if (!p) fail(400, '可匹配的资金记录不存在或不可访问');
        if (
          p.status !== 'posted' ||
          p.accountId !== r.accountId ||
          p.direction !== r.direction ||
          cents(p.amount) !== cents(r.amount)
        )
          fail(400, '账户、方向、金额须与已记账收付款一致');
        if (
          all(s, a, 'fin_statement').some(
            (x) =>
              x.id !== r.id && x.paymentId === p.id && x.status === 'matched',
          )
        )
          fail(409, '该收付款已匹配银行流水');
        r.paymentId = p.id;
        r.status = 'matched';
      }
      if (operation === 'unmatch') {
        periodOpen(s, a, r.date);
        r.status = 'draft';
        delete r.paymentId;
      }
      if (operation === 'close') {
        full(s, a, 'fin_journal', 'settle');
        if (
          all(s, a, 'fin_period').some(
            (p) => p.month < r.month && p.status !== 'closed',
          )
        )
          fail(409, '请先结清前期');
        const unfinished = all(s, a).filter(
          (x) =>
            x.date?.slice(0, 7) === r.month &&
            ['fin_bill', 'fin_payment', 'fin_invoice', 'fin_journal'].includes(
              x.type,
            ) &&
            ['pending', 'review', 'approved'].includes(x.status),
        );
        if (unfinished.length)
          fail(409, `尚有 ${unfinished.length} 张在途单据`);
        if (
          all(s, a, 'fin_statement').some(
            (x) => x.date?.slice(0, 7) === r.month && !['matched', 'cancelled'].includes(x.status),
          )
        )
          fail(409, '存在未匹配银行流水');
        if (
          all(s, a, 'fin_payment').some(
            (p) =>
              posted(p) &&
              p.date.slice(0, 7) === r.month &&
              !all(s, a, 'fin_statement').some(
                (x) => x.paymentId === p.id && x.status === 'matched',
              ),
          )
        )
          fail(409, '存在未对账的收付款');
        const end = new Date(
          Date.UTC(Number(r.month.slice(0, 4)), Number(r.month.slice(5)), 0),
        )
          .toISOString()
          .slice(0, 10);
        const report = financeReport(s, a, `${r.month}-01`, end);
        const lines = [];
        let net = 0;
        for (const t of report.trial.filter((t) =>
          ['收入', '成本', '费用'].includes(t.category),
        )) {
          const n = Math.round(t.closing * 100);
          if (n) {
            lines.push(line(t.code, n < 0 ? -n : 0, n > 0 ? n : 0));
            net += n;
          }
        }
        if (net)
          lines.push(line('4103', net > 0 ? net : 0, net < 0 ? -net : 0));
        if (lines.length) {
          const j = journal(
            store,
            s,
            a,
            { ...r, date: end },
            lines,
            `${r.month} 损益结转`,
          );
          j.closingTransfer = true;
          store.put('hr_records', j);
          r.closingJournalId = j.id;
        }
        r.status = 'closed';
      }
      if (operation === 'reopen') {
        if (!isAdmin(s, a)) fail(403, '反结账需要系统管理员');
        if (
          all(s, a, 'fin_period').some(
            (p) => p.month > r.month && p.status === 'closed',
          )
        )
          fail(409, '请先反结账后续期间');
        if (r.closingJournalId) {
          const j = get(s, a, r.closingJournalId, 'fin_journal');
          j.status = 'cancelled';
          save(store, a, j, '反结账撤销系统结转');
          delete r.closingJournalId;
        }
        r.status = 'open';
      }
      if (body.note)
        r.notesLog = [
          ...(r.notesLog || []),
          {
            action: operation,
            note: body.note,
            actor: a.realName,
            at: new Date().toISOString(),
          },
        ];
      save(store, a, r, operation);
    }
    for (const file of r.files || [])
      if (file.fileId)
        store.put('attachments', {
          ...file,
          tenantId: a.tenantId,
          businessId: r.id,
          uploadedAt: r.updatedAt,
        });
    result = project(store.load(), a, r);
  });
  send(result);
  return true;
}
