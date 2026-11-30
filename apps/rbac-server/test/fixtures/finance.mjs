import { randomUUID } from 'node:crypto';
import { hashPassword } from '../../store.mjs';
import { handleFinance, financeReport } from '../../finance.mjs';
export const marker = 'finance-acceptance-2026-v1';
// Test fixture only: there is no command-line entry point or default database connection.
export function seedFinance(target) {
  if (target.storage !== 'sqlite' || !target.demoMode || target.db.prepare('PRAGMA database_list').all().some((db) => db.file)) {
    throw new Error('Finance fixtures may only use an in-memory SQLite test store');
  }
  const initial = target.load();
  const tenantId = 'demo-company';
  if (initial.hr_records.some((r) => r.seedSource === marker))
    return { skipped: true, reason: '验收数据已存在，保留用户后续操作' };
  let state = structuredClone(initial);
  const added = { users: [], hr_records: [] };
  const mem = {
    load: () => structuredClone(state),
    put: (table, row) => {
      const i = state[table].findIndex((x) => x.id === row.id);
      const tagged = { ...row, seedSource: marker };
      if (i < 0) state[table].push(structuredClone(tagged));
      else state[table][i] = structuredClone(tagged);
    },
    transaction: (fn) => {
      const before = structuredClone(state);
      try {
        return fn();
      } catch (e) {
        state = before;
        throw e;
      }
    },
    audit: () => {},
  };
  const base = state.users.find(
    (u) => u.tenantId === tenantId && u.username === 'vben',
  );
  if (!base) throw Error('未找到演示公司的管理员');
  const deptId =
    state.depts.find((d) => d.tenantId === tenantId && /财务/.test(d.name))
      ?.id || base.deptId;
  const actors = {};
  for (const [key, name, role] of [
    ['entry', '验收财务制单', 'accountant'],
    ['review', '验收财务审核', 'reviewer'],
    ['chief', '验收财务主管', 'accountant'],
  ]) {
    const id = `${marker}:user:${key}`;
    const row = {
      id,
      tenantId,
      username: `finance_${key}`,
      realName: name,
      deptId,
      roleIds: [`finance-${role}-${tenantId}`],
      enabled: true,
      passwordHash: hashPassword('FinanceDemo#2026!'),
    };
    if (state.users.some((u) => u.username === row.username))
      throw Error(`验收账号 ${row.username} 已存在，停止避免覆盖`);
    mem.put('users', row);
    actors[key] = row;
  }
  function call(section, method, body = {}, row, op, actor = actors.entry) {
    let result;
    const path = `/api/finance/${section}${row ? `/${row.id}` : ''}${op ? `/${op}` : ''}`;
    handleFinance({
      path,
      method,
      body: row ? { version: row.version, ...body } : body,
      url: new URL(`http://local${path}`),
      state: mem.load(),
      actor,
      store: mem,
      send: (v) => (result = v),
    });
    return result;
  }
  const create = (section, data) =>
    call(section, 'POST', { requestId: randomUUID(), ...data });
  const act = (section, row, op, body = {}, actor = actors.entry) =>
    call(
      section,
      'POST',
      { note: '【验收样例】正常审批办理', ...body },
      row,
      op,
      actor,
    );
  const complete = (section, row) => {
    row = act(section, row, 'submit');
    row = act(section, row, 'approve', {}, actors.review);
    if (row.status === 'review')
      row = act(section, row, 'approve', {}, actors.chief);
    return act(section, row, 'post');
  };
  const periods = ['2026-10', '2026-11', '2026-12'].map((month) =>
    create('periods', { month }),
  );
  const partners = [
    ['示例客户－星河科技', '客户'],
    ['示例客户－远山贸易', '客户'],
    ['示例供应商－云杉设备', '供应商'],
    ['示例供应商－青禾办公', '供应商'],
    ['示例员工－陈晨', '员工'],
    ['示例员工－李悦', '员工'],
  ].map(([name, category], i) =>
    create('partners', {
      name: `【验收】${name}`,
      category,
      taxId: `DEMO-TAX-${i + 1}`,
      bankName: '演示银行',
      bankNumber: `DEMO-ACCOUNT-${i + 1}`,
      contact: '模拟联系人',
    }),
  );
  const bank = create('accounts', {
    name: '【验收】基本存款账户',
    bankName: '演示银行营业部',
    bankNumber: 'DEMO-BANK-001',
    subject: '1002',
    notes: '模拟账户，不用于真实支付',
  });
  const cash = create('accounts', {
    name: '【验收】备用现金',
    bankName: '现金库',
    bankNumber: 'DEMO-CASH-001',
    subject: '1001',
    notes: '模拟现金账户',
  });
  const opening = complete(
    'journals',
    create('journals', {
      name: '【验收】账套期初资本投入',
      date: '2026-10-01',
      opening: '期初',
      notes: '验收期初余额',
      lines: [
        {
          subject: '1002',
          debit: 1000000,
          credit: 0,
          accountId: bank.id,
          cashflow: '期初',
        },
        {
          subject: '1001',
          debit: 10000,
          credit: 0,
          accountId: cash.id,
          cashflow: '期初',
        },
        { subject: '4001', debit: 0, credit: 1010000 },
      ],
    }),
  );
  const october = create('journals', {
    name: '【验收】十月银行手续费',
    date: '2026-10-20',
    opening: '普通',
    notes: '月末损益结转示例',
    lines: [
      { subject: '6603', debit: 100, credit: 0 },
      {
        subject: '1002',
        debit: 0,
        credit: 100,
        accountId: bank.id,
        cashflow: '经营',
      },
    ],
  });
  complete('journals', october);
  act('periods', periods[0], 'close');
  const budgets = ['差旅', '办公', '采购'].map((category, i) =>
    complete(
      'budgets',
      create('budgets', {
        name: `【验收】十一月${category}预算`,
        deptId,
        category,
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        amount: [30000, 20000, 100000][i],
        notes: '模拟预算，用于验证占用、执行与调整',
      }),
    ),
  );
  const bills = [];
  const bill = (section, name, amount, partner, index, extra = {}) => {
    const b = create(section, {
      name: `【验收】${name}`,
      date: '2026-11-03',
      deptId,
      partnerId: partners[partner].id,
      amount,
      dueDate: index % 3 === 0 ? '2026-11-15' : '2026-12-15',
      category: '其他',
      subject:
        section === 'receivables'
          ? '6001'
          : section === 'loans'
            ? '1221'
            : '6602',
      taxAmount: 0,
      project: '示例项目－企业平台',
      notes: '模拟验收单据',
      ...(section === 'expenses'
        ? {
            receiptNumber: `DEMO-EXP-${bills.length + 1}`,
            items: [{ name, date: '2026-11-03', amount }],
          }
        : {}),
      ...extra,
    });
    bills.push({ section, id: b.id });
    return b;
  };
  const postedBills = [];
  for (let i = 0; i < 8; i++)
    postedBills.push(
      complete(
        'receivables',
        bill(
          'receivables',
          `软件服务第 ${i + 1} 期应收`,
          10600 + i * 1060,
          i % 2,
          i,
          { taxAmount: 600 + i * 60 },
        ),
      ),
    );
  for (let i = 0; i < 5; i++)
    postedBills.push(
      complete(
        'payables',
        bill(
          'payables',
          `办公采购第 ${i + 1} 批应付`,
          2260 + i * 1130,
          2 + (i % 2),
          i,
          {
            category: '采购',
            budgetId: budgets[2].id,
            taxAmount: 260 + i * 130,
            subject: i === 0 ? '1601' : '6602',
          },
        ),
      ),
    );
  const loan = complete('loans', bill('loans', '陈晨出差借款', 5000, 4, 1));
  postedBills.push(loan);
  let seq = 0;
  const payment = (b, amount, date = '2026-11-10', match = true) => {
    const p = complete(
      'payments',
      create('payments', {
        name: `【验收】${b.name.replace('【验收】', '')}结算`,
        date,
        direction: b.kind === 'receivable' ? '收款' : '付款',
        partnerId: b.partnerId,
        accountId: bank.id,
        amount,
        reference: `DEMO-PAY-${++seq}`,
        cashflow: '经营',
        notes: '模拟银行结算',
        allocations: [{ billId: b.id, amount }],
      }),
    );
    if (match) {
      const st = create('statements', {
        name: `【验收】银行回单 ${seq}`,
        date,
        accountId: bank.id,
        direction: p.direction,
        amount,
        reference: p.reference,
      });
      act('statements', st, 'match', { paymentId: p.id });
    }
    return p;
  };
  for (let i = 0; i < postedBills.length; i++)
    if (i % 3 !== 2)
      payment(
        postedBills[i],
        i % 3 === 0 ? postedBills[i].amount : postedBills[i].amount / 2,
      );
  // Fully fund the employee advance before expense offset.
  const remaining = call('loans', 'GET', {}, loan).remaining;
  if (remaining) payment(loan, remaining);
  const expense = complete(
    'expenses',
    bill('expenses', '陈晨差旅报销并冲借款', 3600, 4, 2, {
      category: '差旅',
      budgetId: budgets[0].id,
      advanceId: loan.id,
    }),
  );
  const expense2 = complete(
    'expenses',
    bill('expenses', '李悦办公耗材报销', 680, 5, 1, {
      category: '办公',
      budgetId: budgets[1].id,
    }),
  );
  payment(expense2, 680);
  const pending = act(
    'expenses',
    bill('expenses', '待审核差旅报销', 2800, 5, 0, {
      category: '差旅',
      budgetId: budgets[0].id,
    }),
    'submit',
  );
  const draft = bill('expenses', '草稿－客户拜访交通费', 260, 5, 2, {
    category: '交通',
  });
  const high = act(
    'payables',
    bill('payables', '大额设备预备采购应付', 56500, 2, 0, {
      subject: '1601',
      taxAmount: 6500,
      category: '采购',
      budgetId: budgets[2].id,
    }),
    'submit',
  );
  act('payables', high, 'approve', {}, actors.review);
  for (let i = 0; i < 5; i++) {
    const b = postedBills[i];
    complete(
      'invoices',
      create('invoices', {
        name: `【验收】服务发票 ${i + 1}`,
        date: '2026-11-12',
        direction: '销项',
        partnerId: b.partnerId,
        reference: `DEMO-INV-${i + 1}`,
        billId: b.id,
        amount: b.amount,
        taxRate: 6,
        notes: '模拟发票号码，无真实票据效力',
      }),
    );
  }
  const refundBase = payment(postedBills[2], 2000, '2026-11-18');
  const refund = act('payments', refundBase, 'refund', {
    amount: 500,
    date: '2026-11-20',
    reference: 'DEMO-REFUND-001',
    note: '【验收】部分退收款 500 元',
  });
  complete('payments', refund);
  const unmatched = create('statements', {
    name: '【验收】待核查银行流水',
    date: '2026-11-25',
    accountId: bank.id,
    direction: '收款',
    amount: 800,
    reference: 'DEMO-UNMATCHED-001',
  });
  const report = financeReport(
    mem.load(),
    actors.entry,
    '2026-11-01',
    '2026-11-30',
  );
  if (report.balanceSheet.difference !== 0) throw Error('验收账簿不平衡');
  for (const table of Object.keys(added))
    added[table] = state[table].filter(
      (r) =>
        r.seedSource === marker && !initial[table].some((x) => x.id === r.id),
    );
  const manifest = {
    marker,
    counts: Object.fromEntries(
      Object.entries(added).map(([k, v]) => [k, v.length]),
    ),
    types: Object.fromEntries(
      [...new Set(added.hr_records.map((r) => r.type))].map((type) => [
        type,
        added.hr_records.filter((r) => r.type === type).length,
      ]),
    ),
    scenarios: {
      opening: opening.id,
      loan: loan.id,
      offsetExpense: expense.id,
      pending: pending.id,
      draft: draft.id,
      unmatched: unmatched.id,
    },
    report: report.balanceSheet,
  };
  target.transaction(() => {
    for (const [table, rows] of Object.entries(added))
      for (const r of rows) target.put(table, r);
    target.audit(
      base,
      '初始化财务验收数据',
      marker,
      JSON.stringify(manifest.counts),
    );
  });
  return manifest;
}
