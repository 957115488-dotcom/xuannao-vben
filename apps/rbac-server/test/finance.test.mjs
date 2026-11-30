import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openStore } from '../store.mjs';
import { migrateFinance } from '../finance-model.mjs';
import { handleFinance, financeReport } from '../finance.mjs';
import { seedFinance } from './fixtures/finance.mjs';

function fixture(t) {
  const store = openStore(':memory:');
  migrateFinance(store);
  const manifest = seedFinance(store);
  t.after(() => store.close());
  const users = store.load().users;
  const entry = users.find((u) => u.username === 'finance_entry'),
    review = users.find((u) => u.username === 'finance_review'),
    chief = users.find((u) => u.username === 'finance_chief'),
    root = users.find((u) => u.username === 'vben'),
    staff = users.find((u) => u.username === 'jack');
  const call = (section, method = 'GET', body = {}, row, op, actor = entry) => {
    let result;
    const path = `/api/finance/${section}${row ? `/${row.id}` : ''}${op ? `/${op}` : ''}`;
    handleFinance({
      path,
      method,
      body: row ? { version: row.version, ...body } : body,
      url: new URL('http://local' + path),
      state: store.load(),
      actor,
      store,
      send: (v) => (result = v),
    });
    return result;
  };
  const create = (section, body) =>
    call(section, 'POST', { requestId: randomUUID(), ...body });
  const act = (section, row, op, body = {}, actor = entry) =>
    call(section, 'POST', { note: '测试办理', ...body }, row, op, actor);
  const complete = (section, row) => {
    row = act(section, row, 'submit');
    row = act(section, row, 'approve', {}, review);
    if (row.status === 'review') row = act(section, row, 'approve', {}, chief);
    return act(section, row, 'post');
  };
  const rows = (type) => store.load().hr_records.filter((r) => r.type === type);
  return {
    store,
    manifest,
    entry,
    review,
    chief,
    root,
    staff,
    call,
    create,
    act,
    complete,
    rows,
  };
}
const rejects = (fn, status, pattern) =>
  assert.throws(
    fn,
    (e) => e.status === status && (!pattern || pattern.test(e.message)),
  );

test('finance: unmatched bank statements can be voided and cannot be matched afterwards', t => {
  const f=fixture(t);
  const period=f.create('periods',{month:'2025-01'});
  const row=f.create('statements',{name:'误录流水',date:'2025-01-01',accountId:f.rows('fin_account')[0].id,direction:'收款',amount:1,reference:'VOID-TEST'});
  assert(row.actions.includes('cancel'));
  const cancelled=f.act('statements',row,'cancel');
  assert.equal(cancelled.status,'cancelled');
  assert.deepEqual(cancelled.actions,[]);
  assert.throws(()=>f.act('statements',cancelled,'match',{paymentId:'missing'}));
  assert.throws(()=>f.call('statements','PUT',{name:'篡改'},cancelled));
  const closed=f.act('periods',period,'close',{},f.root);
  assert.equal(closed.status,'closed');
});

test('finance: payroll accrual and payments create linked balanced vouchers once', (t) => {
  const f = fixture(t),
    batch = {
      id: 'payroll-fixture',
      tenantId: f.entry.tenantId,
      type: 'payroll_batch',
      name: '测试薪资批次',
      period: '2026-11',
      status: 'paid',
      lines: [
        {
          id: 'line-1',
          grossPay: 1000000,
          deduction: 10000,
          netPay: 800000,
          socialInsurance: 100000,
          housingFund: 50000,
          tax: 40000,
          payment: {
            status: 'success',
            amount: 800000,
            paidAt: '2026-11-20',
            receiptNo: 'PAYROLL-001',
          },
        },
      ],
    };
  f.store.put('hr_records', batch);
  const sources = f.call('payroll-sources');
  assert.equal(sources.length, 2);
  const accrual = sources.find((s) => s.event === 'accrual'),
    payment = sources.find((s) => s.event === 'payment'),
    bank = f.rows('fin_account').find((a) => a.subject === '1002');
  rejects(
    () =>
      f.call('payroll-sources', 'POST', {
        sourceId: payment.id,
        accountId: bank.id,
        date: '2026-11-20',
      }),
    409,
    /先记账/,
  );
  let j = f.call('payroll-sources', 'POST', {
    sourceId: accrual.id,
    date: '2026-11-20',
  });
  assert.equal(
    j.lines.reduce((n, l) => n + l.debit - l.credit, 0),
    0,
  );
  assert.equal(j.lines[0].debit, 9900);
  f.complete('journals', j);
  rejects(
    () =>
      f.call('payroll-sources', 'POST', {
        sourceId: accrual.id,
        date: '2026-11-20',
      }),
    409,
  );
  j = f.call('payroll-sources', 'POST', {
    sourceId: payment.id,
    accountId: bank.id,
    date: '2026-11-20',
  });
  j = f.complete('journals', j);
  assert.equal(j.lines[1].credit, 8000);
  const statement = f.create('statements', {
    name: '工资银行流水',
    date: '2026-11-20',
    accountId: bank.id,
    direction: '付款',
    amount: 8000,
    reference: 'PAYROLL-001',
  });
  assert.equal(
    f.act('statements', statement, 'match', { paymentId: `${j.id}#1` }).status,
    'matched',
  );
  assert.equal(
    financeReport(f.store.load(), f.entry, '2026-11-01', '2026-11-30')
      .balanceSheet.difference,
    0,
  );
});

test('finance: demo is idempotent and journal/subledger reports balance', (t) => {
  const f = fixture(t);
  const report = financeReport(
    f.store.load(),
    f.entry,
    '2026-11-01',
    '2026-11-30',
  );
  assert.equal(report.balanceSheet.difference, 0);
  assert.equal(report.profit.net, 85720);
  assert.equal(
    report.trial.reduce(
      (n, r) => n + Math.round((r.debit - r.credit) * 100),
      0,
    ),
    0,
  );
  assert.deepEqual(seedFinance(f.store).skipped, true);
  const loan = f.call('loans', 'GET', {}, { id: f.manifest.scenarios.loan });
  assert.equal(loan.outstanding, 1400);
  const expense = f.call(
    'expenses',
    'GET',
    {},
    { id: f.manifest.scenarios.offsetExpense },
  );
  assert.equal(expense.remaining, 0);
  assert.equal(expense.offset, 3600);
  const budget = f.rows('fin_budget').find((r) => r.category === '差旅');
  assert.equal(f.call('budgets', 'GET', {}, budget).committed, 6400);
  assert.equal(
    f.rows('fin_period').find((r) => r.month === '2026-10').status,
    'closed',
  );
});

test('finance: permissions, self approval, multi reviewer and optimistic versions', (t) => {
  const f = fixture(t);
  let row = f
    .rows('fin_bill')
    .find((r) => r.id === f.manifest.scenarios.pending);
  rejects(() => f.act('expenses', row, 'approve'), 403);
  rejects(() => f.act('expenses', row, 'approve', {}, f.staff), 403);
  assert.equal(
    f.call('expenses', 'GET', {}, undefined, undefined, f.staff).items.length,
    0,
  );
  rejects(
    () => financeReport(f.store.load(), f.staff, '2026-11-01', '2026-11-30'),
    403,
  );
  row = f.act('expenses', row, 'approve', {}, f.review);
  rejects(
    () => f.act('expenses', { ...row, version: row.version - 1 }, 'post'),
    409,
  );
  row = f.act('expenses', row, 'post');
  rejects(() => f.act('expenses', row, 'post'), 403);
  const high = f.rows('fin_bill').find((r) => r.status === 'review');
  rejects(() => f.act('payables', high, 'approve', {}, f.review), 403);
  assert.equal(
    f.act('payables', high, 'approve', {}, f.chief).status,
    'approved',
  );
});

test('finance: over allocation and duplicate transfers rollback without journal side effects', (t) => {
  const f = fixture(t);
  const b = f.rows('fin_bill').find((r) => r.kind === 'receivable');
  const bank = f.rows('fin_account').find((r) => r.subject === '1002');
  const payment = {
    name: '测试超额收款',
    date: '2026-11-29',
    direction: '收款',
    partnerId: b.partnerId,
    accountId: bank.id,
    amount: b.amount + 1,
    reference: 'TEST-OVER',
    cashflow: '经营',
    notes: '测试',
    allocations: [{ billId: b.id, amount: b.amount + 1 }],
  };
  let p = f.create('payments', payment);
  p = f.act('payments', p, 'submit');
  p = f.act('payments', p, 'approve', {}, f.review);
  const before = f.rows('fin_journal').length;
  rejects(() => f.act('payments', p, 'post'), 409, /未结余额/);
  assert.equal(f.rows('fin_journal').length, before);
  assert.equal(f.call('payments', 'GET', {}, p).status, 'approved');
  rejects(() => f.create('payments', payment), 409, /重复/);
  rejects(
    () =>
      f.create('payments', { ...payment, reference: 'NEGATIVE', amount: -1 }),
    400,
  );
  rejects(
    () =>
      f.create('payments', {
        ...payment,
        reference: 'INVALID-SPLIT',
        allocations: [{ billId: b.id, amount: 1 }],
      }),
    400,
    /合计/,
  );
});

test('finance: budget occupancy is global and overspend is blocked on submit', (t) => {
  const f = fixture(t);
  const b = f.rows('fin_budget').find((r) => r.category === '差旅'),
    partner = f.rows('fin_partner').find((r) => r.category === '员工');
  const r = f.create('expenses', {
    name: '超预算申请',
    date: '2026-11-29',
    dueDate: '2026-12-01',
    deptId: 'finance',
    partnerId: partner.id,
    amount: 30000,
    category: '差旅',
    subject: '6602',
    taxAmount: 0,
    budgetId: b.id,
    notes: '测试预算',
  });
  rejects(() => f.act('expenses', r, 'submit'), 409, /预算不足/);
  rejects(
    () => f.act('budgets', b, 'adjust', { amount: 1000 }, f.review),
    409,
    /已占用/,
  );
  assert.equal(
    f.act('budgets', b, 'adjust', { amount: 40000 }, f.review).amount,
    40000,
  );
  assert.equal(f.act('expenses', r, 'submit').status, 'pending');
});

test('finance: refund limits, periods and reversal preserve original accounting', (t) => {
  const f = fixture(t);
  const original = f
    .rows('fin_payment')
    .find((p) => p.reference === 'DEMO-REFUND-001');
  rejects(
    () =>
      f.act('payments', original, 'refund', {
        amount: 1,
        date: '2026-11-29',
        reference: 'NESTED',
      }),
    403,
  );
  const payment = f.rows('fin_payment').find((p) => p.id === original.refundOf);
  rejects(
    () =>
      f.act('payments', payment, 'refund', {
        amount: 2000,
        date: '2026-11-29',
        reference: 'OVERREFUND',
      }),
    409,
  );
  const oct = f
    .rows('fin_journal')
    .find((j) => j.name.includes('十月银行手续费'));
  const before = financeReport(
    f.store.load(),
    f.entry,
    '2026-11-01',
    '2026-11-30',
  ).balanceSheet.assets;
  rejects(
    () => f.act('journals', oct, 'reverse', { date: '2026-10-21' }),
    409,
    /已结账/,
  );
  f.act('journals', oct, 'reverse', { date: '2026-11-29' });
  const report = financeReport(
    f.store.load(),
    f.entry,
    '2026-11-01',
    '2026-11-30',
  );
  assert.equal(report.balanceSheet.assets, before + 100);
  assert.equal(report.balanceSheet.difference, 0);
  const nov = f.rows('fin_period').find((r) => r.month === '2026-11');
  rejects(() => f.act('periods', nov, 'close'), 409);
});

test('finance: bank import is atomic and matching is unique', (t) => {
  const f = fixture(t);
  const bank = f.rows('fin_account').find((r) => r.subject === '1002');
  const row = {
    name: '导入样例',
    date: '2026-11-29',
    accountId: bank.id,
    direction: '收款',
    amount: 123,
    reference: 'IMPORT-1',
  };
  const before = f.rows('fin_statement').length;
  rejects(() => f.call('statements/import', 'POST', { rows: [row, row] }), 409);
  assert.equal(f.rows('fin_statement').length, before);
  assert.equal(f.call('statements/import', 'POST', { rows: [row] }).count, 1);
  const p = f.rows('fin_payment').find((p) => p.reference === 'DEMO-PAY-1');
  const duplicate = f.create('statements', {
    ...row,
    amount: p.amount,
    direction: p.direction,
    reference: 'ANOTHER',
  });
  rejects(
    () => f.act('statements', duplicate, 'match', { paymentId: p.id }),
    409,
    /已匹配/,
  );
  const st = f.rows('fin_statement').find((r) => r.paymentId === p.id);
  f.act('statements', st, 'unmatch');
  assert.equal(
    f.act('statements', duplicate, 'match', { paymentId: p.id }).status,
    'matched',
  );
});

test('finance: journal balance, account overdraft and request idempotency', (t) => {
  const f = fixture(t);
  const bank = f.rows('fin_account').find((r) => r.subject === '1002');
  const body = {
    name: '测试手工凭证',
    date: '2026-11-29',
    opening: '普通',
    notes: '测试',
    lines: [
      { subject: '6602', debit: 1, credit: 0 },
      {
        subject: '1002',
        debit: 0,
        credit: 2,
        accountId: bank.id,
        cashflow: '经营',
      },
    ],
  };
  rejects(() => f.create('journals', body), 400, /借贷不平衡/);
  const requestId = randomUUID();
  body.lines[1].credit = 1;
  const one = f.call('journals', 'POST', { ...body, requestId });
  assert.equal(f.call('journals', 'POST', { ...body, requestId }).id, one.id);
  rejects(
    () => f.call('journals', 'POST', { ...body, name: '不同内容', requestId }),
    409,
  );
  const huge = f.create('journals', {
    ...body,
    lines: [
      { ...body.lines[0], debit: 2000000 },
      { ...body.lines[1], credit: 2000000 },
    ],
  });
  const submitted = f.act('journals', huge, 'submit');
  const approved = f.act('journals', submitted, 'approve', {}, f.review);
  rejects(() => f.act('journals', approved, 'post'), 409, /余额/);
});

test('finance: employees can claim only for themselves and receipts cannot be reused', (t) => {
  const f = fixture(t);
  const partner = f.rows('fin_partner').find((p) => p.ownerId === f.staff.id);
  const base = {
    name: '个人交通报销',
    date: '2026-11-29',
    dueDate: '2026-11-30',
    deptId: f.staff.deptId,
    partnerId: partner.id,
    amount: 120,
    category: '交通',
    subject: '6602',
    notes: '客户拜访',
    receiptNumber: 'STAFF-RECEIPT-001',
    items: [{ name: '往返交通', date: '2026-11-29', amount: 120 }],
  };
  const create = (section, body) =>
    f.call(
      section,
      'POST',
      { requestId: randomUUID(), ...body },
      undefined,
      undefined,
      f.staff,
    );
  let claim = create('expenses', base);
  assert.equal(
    f.call('expenses', 'GET', {}, undefined, undefined, f.staff).total,
    1,
  );
  rejects(
    () =>
      create('expenses', {
        ...base,
        receiptNumber: 'OTHER',
        deptId: 'finance',
      }),
    403,
  );
  rejects(
    () =>
      create('receivables', {
        ...base,
        receiptNumber: undefined,
        items: undefined,
        subject: '6001',
      }),
    400,
  );
  rejects(() => create('expenses', base), 409, /重复报销/);
  rejects(
    () =>
      create('expenses', {
        ...base,
        receiptNumber: 'BAD',
        items: [{ name: '金额不一致', date: '2026-11-29', amount: 121 }],
      }),
    400,
    /明细合计/,
  );
  claim = f.act('expenses', claim, 'submit', {}, f.staff);
  assert.equal(claim.status, 'pending');
  claim = f.act('expenses', claim, 'withdraw', {}, f.staff);
  assert.equal(claim.status, 'draft');
  const partners = f.call(
    'partners',
    'GET',
    {},
    undefined,
    undefined,
    f.staff,
  ).items;
  assert(partners.every((p) => p.ownerId === f.staff.id));
  assert.equal(
    f.call('accounts', 'GET', {}, undefined, undefined, f.staff).total,
    0,
  );
});

test('finance: historical payments remain readable without entering the new ledger', (t) => {
  const f = fixture(t);
  const before = financeReport(
    f.store.load(),
    f.entry,
    '2026-11-01',
    '2026-11-30',
  ).balanceSheet.assets;
  f.store.put('hr_records', {
    id: 'legacy-payment',
    type: 'biz_payments',
    tenantId: f.entry.tenantId,
    ownerId: f.entry.id,
    deptId: f.entry.deptId,
    name: '原财务收付款',
    amount: 500,
    status: 'completed',
    dueDate: '2026-11-01',
    files: [],
  });
  assert.equal(f.call('history/payments').length, 1);
  assert.equal(
    f.call('history/payments', 'GET', {}, undefined, undefined, f.staff).length,
    0,
  );
  assert.equal(
    financeReport(f.store.load(), f.entry, '2026-11-01', '2026-11-30')
      .balanceSheet.assets,
    before,
  );
});
