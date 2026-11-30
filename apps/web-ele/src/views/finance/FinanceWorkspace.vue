<script setup lang="ts">
import type { ColumnFilter } from "#/components/dense-table/filters";
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';

import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMediaQuery } from '@vueuse/core';
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDropdown,
  ElDropdownItem,
  ElDropdownMenu,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElTabs,
  ElTabPane,
  ElTag,
  ElTimeline,
  ElTimelineItem,
} from 'element-plus';
import {
  financeApi,
  type FinanceContext,
  type FinanceField,
  type FinanceRow,
} from '#/api/finance';
import RbacPage from '../rbac/RbacPage.vue';
import { downloadXlsx, downloadBlob } from '../oa/xlsx';
import { requestClient } from '#/api/request';
import { businessApi } from '#/api/business';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import ListTable from '#/components/dense-table/ListTable';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { useListPageSize } from '#/components/dense-table/useListPageSize';
import type { ColumnSort } from '#/components/dense-table/context';
import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import FinanceSelect from './FinanceSelect.vue';
import FinanceAttachments from './FinanceAttachments.vue';
import {
  createLabels,
  statusKeys,
  statusType,
  mainColumns,
  fieldGroups,
  dependentClears,
} from './finance-ui';
import './finance-ui.css';
const columnFilters = ref<ColumnFilter[]>([]);
const props = defineProps<{ section: string }>();
const narrow = useMediaQuery('(max-width: 600px)');
const route = useRoute(),
  router = useRouter();
const ctx = ref<FinanceContext>(),
  rows = ref<FinanceRow[]>([]),
  summary = ref<Record<string, number>>({}),
  total = ref(0),
  page = ref(1),
  size = useListPageSize(),
  q = ref(''),
  status = ref('');
const department = ref(''),
  includeChildren = ref(true),
  partner = ref('');
const dates = ref<[string, string] | null>(null),
  columnSort = ref<ColumnSort | null>(null);
const detailTab = ref('info'),
  sourceQuery = ref(''),
  billPicker = ref(false),
  billQuery = ref('');
const filteredSources = computed(() =>
  sources.value.filter((r) =>
    `${r.name} ${r.date || ''}`.includes(sourceQuery.value),
  ),
);
const filteredBills = computed(() =>
  eligibleBills.value.filter((r) =>
    `${r.name} ${r.number || ''} ${r.date}`.includes(billQuery.value),
  ),
);
const filterParams = () => ({
  q: q.value,
  status: status.value,
  deptId: department.value,
  includeChildren: String(includeChildren.value),
  partnerId: partner.value,
  from: dates.value?.[0] || '',
  to: dates.value?.[1] || '',
  columnFilters: JSON.stringify(columnFilters.value), columnSort: columnSort.value ? JSON.stringify(columnSort.value) : '',
});
function resetFilters() {
  q.value = '';
  status.value = '';
  department.value = '';
  partner.value = '';
  dates.value = null;
  includeChildren.value = true;
  resetDraft();
  search();
}
function sortChanged(sort: ColumnSort | null) {
  columnSort.value = sort;
  search();
}
const loading = ref(false),
  saving = ref(false),
  error = ref(''),
  formError = ref('');
const editor = ref(false),
  detail = ref<FinanceRow>(),
  detailOpen = ref(false),
  editing = ref<FinanceRow>(),
  values = ref<Record<string, any>>({}),
  requestId = ref('');
const actionOpen = ref(false),
  actionRow = ref<FinanceRow>(),
  actionKey = ref(''),
  actionValues = ref<Record<string, any>>({});
const sources = ref<any[]>([]),
  sourceOpen = ref(false);
const historyOpen = ref(false),
  historyRows = ref<any[]>([]);
async function openHistory() {
  try {
    historyRows.value = await requestClient.get<any[]>('/finance/history', {
      params: { section: props.section },
    });
    historyOpen.value = true;
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}
async function historyFile(row: any, file: any) {
  const r = await requestClient.get<{ data: string }>(
    `/finance/history/${props.section}/${row.id}/files/${file.id}`,
  );
  return new Blob([Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0))], {
    type: file.mimeType || 'application/octet-stream',
  });
}
const fileInput = ref<HTMLInputElement>(),
  csvInput = ref<HTMLInputElement>();
const importOpen = ref(false),
  importAccount = ref(''),
  importRows = ref<Record<string, any>[]>([]);
const payrollOpen = ref(false),
  payrollSources = ref<any[]>([]),
  payrollDate = ref('');
async function openPayroll() {
  try {
    payrollSources.value = await requestClient.get<any[]>(
      '/finance/payroll-sources',
    );
    payrollDate.value = today();
    formError.value = '';
    payrollOpen.value = true;
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}
async function importPayroll(source: any) {
  saving.value = true;
  formError.value = '';
  try {
    await requestClient.post('/finance/payroll-sources', {
      sourceId: source.id,
      date: payrollDate.value,
      accountId: importAccount.value,
    });
    ElMessage.success('薪资凭证草稿已生成，请审核记账');
    payrollSources.value = await requestClient.get<any[]>(
      '/finance/payroll-sources',
    );
    await load();
  } catch (e: any) {
    formError.value = e.message;
  } finally {
    saving.value = false;
  }
}
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(
    new Date(),
  );
const money = (v: any) =>
  Number(v || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const labels: Record<string, string> = {
  submit: '提交审核',
  withdraw: '撤回申请',
  approve: '审核通过',
  reject: '退回修改',
  post: '确认记账',
  cancel: '作废草稿',
  reverse: '冲销',
  refund: '申请退收退款',
  disable: '停用',
  enable: '启用',
  match: '匹配收付款',
  unmatch: '取消匹配',
  close: '结账',
  reopen: '反结账',
  adjust: '调整预算',
};
const descriptions: Record<string, string> = {
  receivables: '记录客户债权，按实际收款核销，跟踪未收余额与逾期账龄。',
  payables: '管理供应商应付款，按业务来源确认成本、税额和到期计划。',
  expenses: '费用确认、预算占用、借款冲抵与支付核销关联办理。',
  loans: '先申请借款，再安排付款；后续报销可冲抵已支付的借款。',
  payments: '登记真实发生的资金收付，分配到业务单据，审核记账后更新账户余额。',
  invoices:
    '登记进销项发票，与业务含税金额和税额核对；业务记账时已确认税额，发票登记不重复记账。',
  budgets:
    '提交业务单据时占用预算，业务记账时计入执行；预算按公司完整数据控制。',
  journals:
    '支持期初、手工凭证与业务自动凭证；审核后记账，已记账凭证通过冲销更正。',
  statements: '登记银行流水，再按账户、方向和金额匹配已记账收付款。',
  periods: '月末检查在途单据及银行对账，自动结转损益并锁定期间。',
  accounts: '维护现金和银行账户，余额来自已记账凭证；期初余额在会计凭证录入。',
  subjects: '维护科目分类与余额方向；已使用科目的关键属性不可修改。',
  partners: '统一维护客户、供应商与员工收付款资料。',
};
const fields = computed(() => ctx.value?.definition.fields || []);
const billMode = computed(() => ctx.value?.definition.type === 'fin_bill');
const columns = computed(() => mainColumns(props.section, fields.value));
const groups = computed(() => fieldGroups(fields.value));
const availableStatuses = computed(() => statusKeys(props.section));
const editorWidth = computed(() =>
  ['journals', 'payments'].includes(props.section)
    ? '1100px'
    : ctx.value?.definition.master
      ? '760px'
      : props.section === 'periods'
        ? '480px'
        : '900px',
);
const localFiles = new Map<string, File>();
function fieldChanged(key: string) {
  const cleared = dependentClears(key, values.value);
  Object.assign(values.value, cleared);
  if (Object.keys(cleared).length)
    ElMessage.info('关联条件已变化，请重新选择预算、借款或核销单据');
}
function selectorDisabled(f: FinanceField) {
  return f.kind === 'budget'
    ? !values.value.deptId || !values.value.category
    : f.kind === 'bill'
      ? !values.value.partnerId
      : false;
}
function selectorPlaceholder(f: FinanceField) {
  if (f.kind === 'budget' && selectorDisabled(f))
    return '请先选择部门和费用类别';
  if (f.kind === 'bill' && selectorDisabled(f))
    return '请先选择往来单位 / 员工';
  return f.kind === 'department' ? '请从部门树中选择' : `请选择${f.label}`;
}
function selectorEmpty(f: FinanceField) {
  if (f.kind === 'budget') return '该部门和费用类别暂无已记账预算';
  if (f.kind === 'bill') return '当前往来对象下暂无符合条件的已记账单据';
  return '暂无可选记录，请先维护对应基础资料';
}
function chooseBill(b: FinanceRow) {
  if (values.value.allocations.some((x: any) => x.billId === b.id)) return;
  values.value.allocations.push({
    billId: b.id,
    amount: Math.max(
      0,
      Math.min(
        b.remaining,
        Math.round(((values.value.amount || 0) - allocationTotal.value) * 100) /
          100,
      ),
    ),
  });
}
function journalSubjectChanged(row: any) {
  row.accountId = '';
  row.partnerId = '';
  row.cashflow = '';
}
function options(f: FinanceField): any[] {
  if (!ctx.value) return [];
  const c = ctx.value;
  if (f.kind === 'select')
    return (f.options || []).map((v) => ({ id: v, name: v }));
  if (f.kind === 'department') return c.departments;
  if (f.kind === 'partner')
    return c.partners.filter((r) => r.status === 'active');
  if (f.kind === 'account')
    return c.accounts.filter((r) => r.status === 'active');
  if (f.kind === 'subject')
    return c.subjects.filter(
      (r) =>
        r.status === 'active' &&
        (props.section !== 'accounts' || ['1001', '1002'].includes(r.code)),
    );
  if (f.kind === 'budget')
    return c.budgets
      .filter(
        (r) =>
          r.status === 'posted' &&
          r.deptId === values.value.deptId &&
          r.category === values.value.category,
      )
      .map((r) => ({ ...r, name: `${r.name} · 可用 ¥${money(r.available)}` }));
  if (f.kind === 'bill')
    return c.bills
      .filter(
        (r) =>
          r.status === 'posted' &&
          r.partnerId === values.value.partnerId &&
          (f.key !== 'advanceId' || (r.kind === 'loan' && r.outstanding > 0)) &&
          (props.section !== 'invoices' ||
            (values.value.direction === '销项'
              ? r.kind === 'receivable'
              : ['payable', 'expense'].includes(r.kind))),
      )
      .map((r) => ({
        ...r,
        name: `${r.name} · ${r.date} · ${f.key === 'advanceId' ? '待冲抵' : '含税金额'} ¥${money(f.key === 'advanceId' ? r.outstanding : r.amount)}`,
      }));
  return [];
}
function tableFilterLabels(f: FinanceField): Record<string,string> | undefined {
  if(f.kind === 'select') return Object.fromEntries((f.options || []).map(value => [value,value]));
  const lists: Record<string, any[]> = { partner:ctx.value?.partners || [], account:ctx.value?.accounts || [], subject:ctx.value?.subjects || [], department:ctx.value?.departments || [], bill:ctx.value?.bills || [], budget:ctx.value?.budgets || [] };
  return lists[f.kind] ? Object.fromEntries(lists[f.kind]!.map(row => [f.kind === 'subject' ? row.code : row.id,row.name])) : undefined;
}
function display(row: Record<string, any>, f: FinanceField) {
  const v = row[f.key];
  if (f.kind === 'files') return `${v?.length || 0} 个附件`;
  if (f.kind === 'items') return `${v?.length || 0} 条明细`;
  if (f.kind === 'money') return `¥ ${money(v)}`;
  if (f.kind === 'rate') return `${v ?? 0}%`;
  if (
    ['partner', 'account', 'subject', 'department', 'bill', 'budget'].includes(
      f.kind,
    )
  ) {
    const lists: Record<string, any[]> = {
      partner: ctx.value?.partners || [],
      account: ctx.value?.accounts || [],
      subject: ctx.value?.subjects || [],
      department: ctx.value?.departments || [],
      bill: ctx.value?.bills || [],
      budget: ctx.value?.budgets || [],
    };
    return (
      lists[f.kind]?.find((r) => (f.kind === 'subject' ? r.code : r.id) === v)
        ?.name ||
      v ||
      '—'
    );
  }
  return v || '—';
}
let serial = 0;
async function load() {
  const n = ++serial;
  loading.value = true;
  error.value = '';
  try {
    const [c, r] = await Promise.all([
      financeApi.context(props.section),
      financeApi.list(props.section, {
        ...filterParams(),
        page: page.value,
        size: size.value,
      }),
    ]);
    if (n !== serial) return;
    ctx.value = c;
    rows.value = r.items;
    total.value = r.total;
    summary.value = r.summary;
  } catch (e: any) {
    if (n === serial) error.value = e.message || '加载失败，请重试';
  } finally {
    if (n === serial) loading.value = false;
  }
}
function search() {
  page.value = 1;
  void load();
}
function edit(row?: any, source?: any) {
  localFiles.clear();
  editing.value = row;
  requestId.value = crypto.randomUUID();
  formError.value = '';
  values.value = {
    date: today(),
    dueDate: today(),
    deptId: ctx.value?.me.deptId,
    category: '其他',
    subject:
      props.section === 'receivables'
        ? '6001'
        : props.section === 'loans'
          ? '1221'
          : '6602',
    taxAmount: 0,
    taxRate: 0,
    cashflow: '经营',
    opening: '普通',
    direction: props.section === 'invoices' ? '销项' : '付款',
    allocations: [],
    items: [],
    lines: [
      { subject: '', debit: 0, credit: 0 },
      { subject: '', debit: 0, credit: 0 },
    ],
    ...Object.fromEntries(
      fields.value
        .filter((f) => f.kind === 'select')
        .map((f) => [f.key, f.options?.[0]]),
    ),
  };
  if (row) {
    values.value = JSON.parse(JSON.stringify(row));
  }
  if (source) {
    Object.assign(values.value, {
      sourceId: source.id,
      name: source.name,
      amount: source.amount,
      partnerId: source.partnerId || '',
      category: '其他',
      deptId: source.deptId,
      date: source.date && source.date < today() ? source.date : today(),
      dueDate: source.date || today(),
      notes: `来源：${source.name}\n${source.notes || ''}`,
    });
  }
  editor.value = true;
}
async function save() {
  if (saving.value) return;
  saving.value = true;
  formError.value = '';
  try {
    const body: Record<string, any> = {};
    for (const f of fields.value) body[f.key] = values.value[f.key] ?? '';
    if (props.section === 'payments')
      body.allocations = values.value.allocations;
    if (props.section === 'journals') body.lines = values.value.lines;
    if (values.value.sourceId) body.sourceId = values.value.sourceId;
    if (editing.value) body.version = editing.value.version;
    else body.requestId = requestId.value;
    await financeApi.save(props.section, body, editing.value?.id);
    editor.value = false;
    ElMessage.success('已保存');
    await load();
  } catch (e: any) {
    formError.value = e.message || '保存失败';
  } finally {
    saving.value = false;
  }
}
async function inspect(row: any) {
  try {
    detail.value = await financeApi.detail(props.section, row.id);
    detailTab.value = 'info';
    detailOpen.value = true;
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}
function action(row: any, key: string) {
  actionRow.value = row;
  actionKey.value = key;
  actionValues.value = {
    note: '',
    date: today(),
    amount: row.amount,
    reference: '',
    paymentId: '',
  };
  formError.value = '';
  actionOpen.value = true;
}
async function execute() {
  if (!actionRow.value || saving.value) return;
  saving.value = true;
  formError.value = '';
  try {
    const updated = await financeApi.action(
      props.section,
      actionRow.value,
      actionKey.value,
      actionValues.value,
    );
    actionOpen.value = false;
    ElMessage.success(
      actionKey.value === 'refund'
        ? '退款申请已创建，请提交审核'
        : `${labels[actionKey.value]}成功`,
    );
    await load();
    if (detailOpen.value)
      detail.value = await financeApi.detail(props.section, updated.id);
  } catch (e: any) {
    formError.value = e.message || '操作失败';
  } finally {
    saving.value = false;
  }
}
async function exportRows() {
  saving.value = true;
  try {
    const list: FinanceRow[] = [];
    for (let p = 1; ; p++) {
      const r = await financeApi.list(props.section, {
        ...filterParams(),
        page: p,
        size: 200,
        export: '1',
      });
      list.push(...r.items);
      if (list.length >= r.total) break;
    }
    const fs = fields.value;
    downloadXlsx(
      ctx.value?.definition.title || '财务',
      ctx.value?.definition.title || '财务',
      [
        '状态',
        ...fs.map((f) => f.label),
        ...(billMode.value ? ['已结算', '未结余额'] : []),
      ],
      list.map((r) => [
        ctx.value?.statuses[r.settlementStatus || r.status] || r.status,
        ...fs.map((f) => (f.kind === 'money' ? r[f.key] || 0 : display(r, f))),
        ...(billMode.value ? [r.settled, r.remaining] : []),
      ]),
    );
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    saving.value = false;
  }
}
async function openSources() {
  sourceQuery.value = '';
  try {
    sources.value = (await financeApi.sources()).filter(
      (r) =>
        (
          {
            biz_expenses: 'expenses',
            biz_collections: 'receivables',
            biz_purchases: 'payables',
          } as Record<string, string>
        )[r.type] === props.section,
    );
    sourceOpen.value = true;
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}
const eligibleBills = computed(
  () =>
    ctx.value?.bills.filter(
      (r) =>
        r.status === 'posted' &&
        r.partnerId === values.value.partnerId &&
        (r.kind === 'receivable' ? '收款' : '付款') ===
          values.value.direction &&
        r.remaining > 0,
    ) || [],
);
const allocationTotal = computed(
  () =>
    values.value.allocations?.reduce(
      (n: number, r: any) => n + Math.round(Number(r.amount || 0) * 100),
      0,
    ) / 100 || 0,
);
const journalTotals = computed(() => ({
  debit:
    (values.value.lines || []).reduce(
      (n: number, r: any) => n + Math.round(Number(r.debit || 0) * 100),
      0,
    ) / 100,
  credit:
    (values.value.lines || []).reduce(
      (n: number, r: any) => n + Math.round(Number(r.credit || 0) * 100),
      0,
    ) / 100,
}));
const matchingPayments = computed(
  () =>
    ctx.value?.payments.filter(
      (p) =>
        p.status === 'posted' &&
        p.accountId === actionRow.value?.accountId &&
        p.direction === actionRow.value?.direction &&
        p.amount === actionRow.value?.amount,
    ) || [],
);
function goJournal(id: string) {
  detailOpen.value = false;
  void router.push({ path: '/business/finance/journals', query: { id } });
}
async function uploadFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  saving.value = true;
  try {
    values.value.files ||= [];
    for (const file of Array.from(input.files || [])) {
      if (!file.size || file.size > 50 * 1024 * 1024)
        throw Error('文件不能为空，单个文件不超过 50MB');
      if (
        values.value.files.some(
          (f: any) => f.name === file.name && f.size === file.size,
        )
      )
        continue;
      const uploaded = await businessApi.upload(file);
      localFiles.set(uploaded.uploadId, file);
      values.value.files.push({
        uploadId: uploaded.uploadId,
        name: file.name,
        size: file.size,
        mimeType: file.type,
        local: true,
      });
    }
  } catch (e: any) {
    formError.value = e.message;
  } finally {
    saving.value = false;
    input.value = '';
  }
}
async function attachmentBlob(file: any, row = detail.value) {
  if (file.uploadId && localFiles.has(file.uploadId))
    return localFiles.get(file.uploadId)!;
  if (!row) throw Error('未选择单据');
  const r = await requestClient.get<{ data: string; name: string }>(
    `/finance/${props.section}/${row.id}/files/${file.id}`,
  );
  return new Blob([Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0))], {
    type: file.mimeType || 'application/octet-stream',
  });
}
function csvTemplate() {
  downloadBlob(
    new Blob(
      [
        '\uFEFF日期,摘要,收支方向,金额,流水号\n2026-11-29,客户回款,收款,1000,请替换为银行唯一流水号\n',
      ],
      { type: 'text/csv;charset=utf-8' },
    ),
    '银行流水导入模板.csv',
  );
}
async function readCsv(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  formError.value = '';
  try {
    const text = (await file.text()).replace(/^\uFEFF/, '');
    const parsed: string[][] = [];
    let row: string[] = [],
      cell = '',
      quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (quoted && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = !quoted;
      } else if (c === ',' && !quoted) {
        row.push(cell);
        cell = '';
      } else if (c === '\n' && !quoted) {
        row.push(cell.replace(/\r$/, ''));
        if (row.some((x) => x.trim())) parsed.push(row);
        row = [];
        cell = '';
      } else cell += c;
    }
    if (quoted) throw Error('CSV 引号未闭合');
    if (cell || row.length) {
      row.push(cell.replace(/\r$/, ''));
      parsed.push(row);
    }
    if (parsed[0]?.join(',') !== '日期,摘要,收支方向,金额,流水号')
      throw Error('请使用模板列：日期、摘要、收支方向、金额、流水号');
    importRows.value = parsed.slice(1).map((r, i) => {
      if (r.length !== 5) throw Error(`第 ${i + 2} 行列数不正确`);
      return {
        date: r[0],
        name: r[1],
        direction: r[2],
        amount: Number(r[3]),
        reference: r[4],
      };
    });
  } catch (e: any) {
    formError.value = e.message;
    importRows.value = [];
  } finally {
    input.value = '';
  }
}
async function importStatements() {
  saving.value = true;
  formError.value = '';
  try {
    const r = await requestClient.post<{ count: number }>(
      '/finance/statements/import',
      {
        rows: importRows.value.map((r) => ({
          ...r,
          accountId: importAccount.value,
        })),
      },
    );
    ElMessage.success(`已导入 ${r.count} 条银行流水`);
    importOpen.value = false;
    await load();
  } catch (e: any) {
    formError.value = e.message;
  } finally {
    saving.value = false;
  }
}
async function openLinkedFinanceRecord() {
  if (typeof route.query.sourceId === 'string' && props.section==='receivables' && ctx.value?.sources) {
    try {
      const source=(await financeApi.sources()).find(s=>s.id===route.query.sourceId && s.type==='biz_collections');
      if(source)edit(undefined,source);else ElMessage.warning('该付款节点尚未满足条件，或已生成应收，请刷新查看');
    } catch(e:any) { ElMessage.error(e.message); }
  }
  if (typeof route.query.id === 'string') {
    try {
      detail.value = await financeApi.detail(props.section, route.query.id);
      detailOpen.value = true;
    } catch (e: any) {
      ElMessage.error(e.message);
    }
  }
}
watch(
  () => [route.query.id,route.query.sourceId],
  () => {
    if (route.path.endsWith('/' + props.section))
      void openLinkedFinanceRecord();
  },
);
onMounted(async () => {
  await load();
  await openLinkedFinanceRecord();
});
const { draft: filterDraft, apply: applyFilters, reset: resetDraft } = useFilterDraft({ q, status, department, includeChildren, partner, dates });
function queryRecords() { applyFilters(); search(); }
</script>

<template>
  <RbacPage
    class="finance-page"
    :title="ctx?.definition.title || '财务管理'"
    :description="descriptions[section] || ''"
    :loading="loading"
    :error="error"
    @refresh="load"
  >
    <template #actions>
      <ElButton
        v-if="
          [
            'expenses',
            'payments',
            'invoices',
            'budgets',
            'receivables',
            'payables',
          ].includes(section)
        "
        @click="openHistory"
        >历史台账</ElButton
      >
      <ElButton
        v-if="section === 'journals' && ctx?.create"
        @click="openPayroll"
        >从薪资生成凭证</ElButton
      ><ElButton
        v-if="section === 'statements' && ctx?.create"
        @click="
          importOpen = true;
          formError = '';
          importRows = [];
        "
        >导入银行流水</ElButton
      ><ElButton :icon="actionIcons.download" :loading="saving" @click="exportRows">导出数据</ElButton
      ><ElButton
        v-if="
          ctx?.sources &&
          ['receivables', 'payables', 'expenses'].includes(section)
        "
        @click="openSources"
        >从业务单据生成</ElButton
      ><ElButton
        :loading="saving"
        v-if="ctx?.create"
        :icon="actionIcons.add"
        type="primary"
        @click="edit()"
        >{{ createLabels[section] || '新增记录' }}</ElButton
      ></template
    >
    <div v-if="billMode" class="finance-metrics">
      <div>
        <span>当前筛选单据</span><strong>{{ total }}</strong>
      </div>
      <div>
        <span>单据金额</span><strong>¥ {{ money(summary.amount) }}</strong>
      </div>
      <div>
        <span>已记账未结余额</span
        ><strong>¥ {{ money(summary.remaining) }}</strong>
      </div>
      <div>
        <span>逾期单据</span
        ><strong class="danger">{{ summary.overdue || 0 }}</strong>
      </div>
    </div>

    <ListTable :column-filters="columnFilters" @column-filter="columnFilters = $event"
      v-loading="loading"
      :data="rows"
      border
      stripe
      row-key="id"
      :table-key="`finance-${section}`"
      v-model:page="page"
      v-model:page-size="size"
      :remote-total="total"
      remote-sort
      @page-change="load"
      @size-change="search"
      @column-sort="sortChanged"
      @row-dblclick="inspect"
     @filters-apply="queryRecords" @filters-reset="resetFilters">
<template #filter-prefix><ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search"
          v-model="filterDraft.q"
          clearable
          placeholder="搜索摘要、编号、流水号"
          @keyup.enter="queryRecords"
        />
<ElSelect data-filter-key="status"
          v-model="filterDraft.status"
          clearable
          placeholder="全部状态"
          ><ElOption
            v-for="key in availableStatuses"
            :key="key"
            :label="key === 'overdue' ? '已逾期' : ctx?.statuses[key]"
            :value="key"
        /></ElSelect>
<DepartmentFilter data-filter-key="deptId"
          v-if="fields.some((f) => f.kind === 'department')"
          v-model="filterDraft.department"
          v-model:include-children="filterDraft.includeChildren"
          :departments="ctx?.departments || []"
        />
<FinanceSelect data-filter-key="partner"
          v-if="fields.some((f) => f.kind === 'partner')"
          v-model="filterDraft.partner"
          kind="partner"
          :options="ctx?.partners || []"
          placeholder="全部往来单位 / 员工"
          label="筛选往来单位"
        />
<ElDatePicker data-filter-key="dates"
          v-if="!ctx?.definition.master && section !== 'periods'"
          v-model="filterDraft.dates"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          aria-label="业务日期范围"
        /></template>

      <ElTableColumn
        :label="
          section === 'periods'
            ? '会计月份'
            : ctx?.definition.master
              ? '名称'
              : '摘要 / 名称'
        "
        :prop="section === 'periods' ? 'month' : 'name'"
        min-width="210"
        fixed
        show-overflow-tooltip
        ><template #default="{ row }"
          ><ElButton
            class="finance-record-link"
            link
            type="primary"
            @click="inspect(row)"
            >{{ row.name || row.month }}</ElButton
          ><small v-if="row.number" class="finance-sub">{{ row.number }}</small
          ><small v-if="row.sourceId" class="finance-sub"
            >关联业务来源</small
          ></template
        ></ElTableColumn
      >
      <ElTableColumn label="状态" prop="status" :filter-keys="['settlementStatus','status']" :sort-labels="ctx?.statuses" width="108"
        ><template #default="{ row }"
          ><ElTag
            :type="statusType(row.settlementStatus || row.status, row.overdue)"
            >{{
              ctx?.statuses[row.settlementStatus || row.status] || row.status
            }}</ElTag
          ><small v-if="row.overdue" class="danger finance-sub"
            >已逾期</small
          ></template
        ></ElTableColumn
      >
      <ElTableColumn
        v-for="f in columns"
        :key="f.key"
        :prop="f.key" :filter-departments="f.kind === 'department' ? ctx?.departments || [] : undefined" :filter-kind="f.kind" :filter-labels="tableFilterLabels(f)"
        :label="f.label"
        show-overflow-tooltip
        :min-width="
          ['partner', 'subject', 'account', 'bill', 'budget'].includes(f.kind)
            ? 180
            : 120
        "
        :align="f.kind === 'money' ? 'right' : 'left'"
        ><template #default="{ row }">{{
          display(row, f)
        }}</template></ElTableColumn
      >
      <ElTableColumn
        v-if="billMode"
        label="已结算 / 冲抵"
        prop="settled" filter-kind="number"
        width="145"
        align="right"
        ><template #default="{ row }">{{
          money(row.settled)
        }}</template></ElTableColumn
      ><ElTableColumn
        v-if="billMode"
        prop="remaining" filter-kind="number"
        label="未结余额"
        :fixed="narrow ? false : 'right'"
        width="130"
        align="right"
        ><template #default="{ row }">{{
          money(row.remaining)
        }}</template></ElTableColumn
      >
      <ElTableColumn
        v-if="section === 'accounts'"
        label="账面余额"
        prop="balance" filter-kind="number"
        width="160"
        align="right"
        ><template #default="{ row }"
          >¥ {{ money(row.balance) }}</template
        ></ElTableColumn
      >
      <ElTableColumn
        v-if="section === 'budgets'"
        :filter-keys="['committed','executed','available']" filter-kind="number" label="占用 / 已执行 / 可用"
        min-width="260"
        ><template #default="{ row }"
          >{{ money(row.committed) }} / {{ money(row.executed) }} /
          {{ money(row.available) }}</template
        ></ElTableColumn
      >
      <ElTableColumn label="操作" fixed="right" width="320" min-width="320"
        ><template #default="{ row }"
          ><div class="finance-row-actions">
            <ElButton :icon="actionIcons.view" link type="primary" @click="inspect(row)">查看详情</ElButton>
            <ElButton :icon="actionIcons.edit" v-if="row.canEdit" link type="primary" @click="edit(row)"
              >编辑</ElButton
            ><ElButton
              v-for="key in row.actions.slice(0, 1)"
              :key="key"
              link
              :type="
                ['cancel', 'reverse', 'disable'].includes(key)
                  ? 'danger'
                  : 'primary'
              "
              @click="action(row, key)"
              >{{ labels[key] }}</ElButton
            ><ElDropdown
              v-if="row.actions.length > 1"
              trigger="click"
              @command="(key: string) => action(row, key)"
            >
              <ElButton link type="primary" aria-label="更多单据操作"
                >更多</ElButton
              >
              <template #dropdown
                ><ElDropdownMenu
                  ><ElDropdownItem
                    v-for="key in row.actions.slice(1)"
                    :key="key"
                    :command="key"
                    :class="{
                      'finance-danger-action': [
                        'cancel',
                        'reverse',
                        'disable',
                      ].includes(key),
                    }"
                    >{{ labels[key] }}</ElDropdownItem
                  ></ElDropdownMenu
                ></template
              > </ElDropdown
            >
          </div></template
        ></ElTableColumn
      >
      <template #empty
        ><ElEmpty description="暂无符合条件的财务记录" :image-size="70"
      /></template>
      <template #footer
        ><span class="finance-hint">金额单位：人民币元</span></template
      >
    </ListTable>
    <template #dialogs>
      <ElDialog
        v-model="billPicker"
        class="finance-dialog"
        title="选择待核销单据"
        width="960px"
        append-to-body
      >
        <ElInput
          v-model="billQuery"
          clearable
          placeholder="搜索摘要、凭证号、日期"
          class="mb-4"
        />
        <ElTable
          :data="filteredBills"
          table-key="finance-bill-picker"
          max-height="400"
        >
          <ElTableColumn
            prop="name"
            label="单据摘要"
            min-width="220"
            show-overflow-tooltip
          />
          <ElTableColumn prop="date" label="业务日期" width="120" />
          <ElTableColumn
            prop="amount"
            label="单据金额"
            width="130"
            align="right"
            ><template #default="{ row }">{{
              money(row.amount)
            }}</template></ElTableColumn
          >
          <ElTableColumn
            prop="remaining"
            label="未结余额"
            width="130"
            align="right"
            ><template #default="{ row }">{{
              money(row.remaining)
            }}</template></ElTableColumn
          >
          <ElTableColumn label="操作" width="100"
            ><template #default="{ row }"
              ><ElButton
                link
                type="primary"
                :disabled="
                  values.allocations?.some((x: any) => x.billId === row.id)
                "
                @click="chooseBill(row)"
                >{{
                  values.allocations?.some((x: any) => x.billId === row.id)
                    ? '已添加'
                    : '添加'
                }}</ElButton
              ></template
            ></ElTableColumn
          >
          <template #empty
            ><ElEmpty
              :image-size="50"
              description="当前往来对象和收支方向下暂无待核销单据"
          /></template>
        </ElTable>
        <template #footer
          ><span class="finance-hint"
            >已选 {{ values.allocations?.length || 0 }} 张，核销合计 ¥
            {{ money(allocationTotal) }}</span
          ><ElButton type="primary" @click="billPicker = false"
            >完成选择</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog
        class="finance-dialog"
        read-only v-model="historyOpen"
        title="历史业务台账"
        width="min(1100px,96vw)"
        ><ElAlert
          title="保留原有业务记录，仅供查询。历史已结算款项不会重复生成新收付款；入账请结合期初余额和历史凭证核对。"
          type="info"
          :closable="false"
          class="mb-4" /><ElTable
          table-key="finance-history"
          :data="historyRows"
          border
          max-height="480"
          ><ElTableColumn
            prop="name"
            label="原单据"
            min-width="220" /><ElTableColumn
            prop="date"
            label="日期"
            width="120" /><ElTableColumn label="金额" width="130" align="right"
            ><template #default="{ row }">{{
              money(row.amount)
            }}</template></ElTableColumn
          ><ElTableColumn label="状态" width="120"
            ><template #default="{ row }"
              >{{
                row.status === 'completed'
                  ? '已完成'
                  : ctx?.statuses[row.status] || row.status
              }}{{ row.migrated ? ' / 已衔接' : '' }}</template
            ></ElTableColumn
          ><ElTableColumn
            prop="reference"
            label="原凭证号"
            min-width="130" /><ElTableColumn
            prop="notes"
            label="说明"
            min-width="200" /><ElTableColumn label="附件" min-width="140"
            ><template #default="{ row }"
              ><div v-for="file in row.files" :key="file.id">
                {{ file.name
                }}<FilePreviewButton
                  :name="file.name"
                  :load="() => historyFile(row, file)"
                /></div></template></ElTableColumn></ElTable
      ></ElDialog>
      <ElDialog
        class="finance-dialog"
        v-model="payrollOpen"
        title="薪资核算衔接"
        width="900px"
        :close-on-click-modal="false"
        ><ElAlert
          v-if="formError"
          :title="formError"
          type="error"
          :closable="false"
          class="mb-4"
        /><ElAlert
          title="先生成并记账薪资计提凭证，再从人事已成功发放的记录生成支付凭证。相同来源只能生成一次；企业承担的社保等成本另行据实计提。"
          type="info"
          :closable="false"
          class="mb-4"
        />
        <ElForm label-position="top" class="finance-form">
          <ElFormItem label="凭证日期" required
            ><ElDatePicker
              v-model="payrollDate"
              value-format="YYYY-MM-DD"
              placeholder="凭证日期" /></ElFormItem
          ><ElFormItem label="发放凭证的资金账户"
            ><FinanceSelect
              v-model="importAccount"
              kind="account"
              :options="
                ctx?.accounts.filter((a) => a.status === 'active') || []
              "
              placeholder="选择发放使用的账户"
          /></ElFormItem>
        </ElForm>
        <ElTable
          table-key="finance-payroll"
          :data="payrollSources"
          max-height="430"
          border
          ><ElTableColumn
            prop="name"
            label="薪资业务来源"
            min-width="280"
          /><ElTableColumn
            prop="amount"
            label="金额"
            width="130"
          /><ElTableColumn label="操作" width="120"
            ><template #default="{ row }"
              ><ElButton
                type="primary"
                link
                :loading="saving"
                @click="importPayroll(row)"
                >生成凭证</ElButton
              ></template
            ></ElTableColumn
          ></ElTable
        ></ElDialog
      >
      <ElDialog
        v-model="editor"
        class="finance-dialog finance-editor-dialog"
        top="4vh"
        :title="`${editing ? '编辑' : '新增'}${ctx?.definition.title}`"
        :width="editorWidth"
        :close-on-click-modal="false"
        destroy-on-close
      >
        <ElAlert
          v-if="formError"
          :title="formError"
          type="error"
          :closable="false"
          show-icon
          class="mb-4"
        />
        <ElForm label-position="top" class="finance-editor-form">
          <section
            v-for="group in groups"
            :key="group.title"
            class="finance-form-section"
          >
            <h3>{{ group.title }}</h3>
            <div
              class="finance-form"
              :class="{ 'finance-form-single': section === 'periods' }"
            >
              <ElFormItem
                v-for="f in group.fields"
                :key="f.key"
                :label="f.key === 'notes' ? '补充说明' : f.label"
                :required="f.required"
                :class="{
                  wide: ['textarea', 'files', 'items'].includes(f.kind),
                }"
              >
                <div v-if="f.kind === 'files'" class="finance-attachments">
                  <FinanceAttachments
                    :files="values.files || []"
                    editable
                    :busy="saving"
                    :load="(file) => attachmentBlob(file, editing)"
                    @add="fileInput?.click()"
                    @remove="values.files.splice($event, 1)"
                  />
                  <input
                    :ref="
                      (el) => {
                        fileInput = el as HTMLInputElement;
                      }
                    "
                    type="file"
                    multiple
                    hidden
                    accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.txt"
                    @change="uploadFiles"
                  />
                </div>
                <div v-else-if="f.kind === 'items'" style="width: 100%">
                  <ElButton :icon="actionIcons.add"
                    @click="
                      values.items ||= [];
                      values.items.push({
                        name: '',
                        date: values.date,
                        amount: 0,
                      });
                    "
                    >新增费用明细</ElButton
                  >
                  <div
                    v-for="(item, index) in values.items || []"
                    :key="index"
                    class="allocation-row"
                  >
                    <ElInput
                      v-model="item.name"
                      aria-label="费用事由"
                      placeholder="费用事由 / 明细"
                    /><ElDatePicker
                      v-model="item.date"
                      aria-label="费用发生日期"
                      value-format="YYYY-MM-DD"
                      placeholder="发生日期"
                    /><ElInputNumber
                      v-model="item.amount"
                      aria-label="费用金额"
                      :min="0"
                      :precision="2"
                      :controls="false"
                    /><ElButton
                      type="danger"
                      link
                      @click="values.items.splice(index, 1)"
                      >移除</ElButton
                    >
                  </div>
                  <ElButton
                    v-if="values.items?.length"
                    link
                    type="primary"
                    @click="
                      values.amount =
                        values.items.reduce(
                          (n: number, x: any) =>
                            n + Math.round((x.amount || 0) * 100),
                          0,
                        ) / 100
                    "
                    >按明细合计填入报销金额</ElButton
                  >
                </div>
                <FinanceSelect
                  v-else-if="
                    [
                      'select',
                      'department',
                      'partner',
                      'account',
                      'subject',
                      'bill',
                      'budget',
                    ].includes(f.kind)
                  "
                  v-model="values[f.key]"
                  :kind="f.kind"
                  :label="f.label"
                  :options="options(f)"
                  :disabled="selectorDisabled(f)"
                  :empty-text="selectorEmpty(f)"
                  :placeholder="selectorPlaceholder(f)"
                  @change="fieldChanged(f.key)"
                />
                <ElDatePicker
                  v-else-if="['date', 'month'].includes(f.kind)"
                  v-model="values[f.key]"
                  :type="f.kind === 'month' ? 'month' : 'date'"
                  :value-format="f.kind === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD'"
                />
                <ElInputNumber
                  v-else-if="['money', 'rate'].includes(f.kind)"
                  v-model="values[f.key]"
                  :min="0"
                  :precision="2"
                  :controls="false"
                />
                <ElInput
                  v-else
                  v-model="values[f.key]"
                  :type="f.kind === 'textarea' ? 'textarea' : 'text'"
                  :rows="3"
                  :maxlength="f.kind === 'textarea' ? 4000 : 200"
                />
              </ElFormItem>
            </div>
          </section>
        </ElForm>
        <section v-if="section === 'payments'" class="finance-lines">
          <div class="finance-line-heading">
            <h3>核销分配</h3>
            <ElButton
              :disabled="!values.partnerId || !values.direction"
              @click="
                billQuery = '';
                billPicker = true;
              "
              >添加单据</ElButton
            >
          </div>
          <ElAlert
            title="请先选择收支方向和往来单位；每次收付款可核销多张单据，也可以部分核销。"
            type="info"
            :closable="false"
          />
          <div
            v-for="(x, i) in values.allocations"
            :key="i"
            class="allocation-row"
          >
            <div class="finance-allocation-name">
              <strong>{{
                ctx?.bills.find((b) => b.id === x.billId)?.name ||
                '单据不可用，请重新选择'
              }}</strong
              ><span class="finance-hint"
                >未结 ¥
                {{
                  money(ctx?.bills.find((b) => b.id === x.billId)?.remaining)
                }}</span
              >
            </div>
            <ElInputNumber
              v-model="x.amount"
              aria-label="核销金额"
              :min="0"
              :max="ctx?.bills.find((b) => b.id === x.billId)?.remaining"
              :precision="2"
              :controls="false"
            /><ElButton
              type="danger"
              link
              @click="values.allocations.splice(i, 1)"
              >移除</ElButton
            >
          </div>
          <p :class="allocationTotal === values.amount ? '' : 'danger'">
            核销合计 ¥ {{ money(allocationTotal) }} / 实际收付 ¥
            {{ money(values.amount) }}
          </p>
        </section>
        <section v-if="section === 'journals'" class="finance-lines">
          <div class="finance-line-heading">
            <h3>凭证分录</h3>
            <ElButton :icon="actionIcons.add"
              @click="values.lines.push({ subject: '', debit: 0, credit: 0 })"
              >新增分录</ElButton
            >
          </div>
          <ElTable
            table-key="finance-journal-editor"
            :data="values.lines"
            border
            ><ElTableColumn label="会计科目" min-width="200"
              ><template #default="{ row }"
                ><FinanceSelect
                  v-model="row.subject"
                  kind="subject"
                  label="分录科目"
                  placeholder="选择会计科目"
                  :options="
                    ctx?.subjects.filter((s) => s.status === 'active') || []
                  "
                  @change="
                    journalSubjectChanged(row)
                  " /></template></ElTableColumn
            ><ElTableColumn label="借方" width="140"
              ><template #default="{ row }"
                ><ElInputNumber
                  v-model="row.debit"
                  :min="0"
                  :precision="2"
                  :controls="false" /></template></ElTableColumn
            ><ElTableColumn label="贷方" width="140"
              ><template #default="{ row }"
                ><ElInputNumber
                  v-model="row.credit"
                  :min="0"
                  :precision="2"
                  :controls="false" /></template></ElTableColumn
            ><ElTableColumn label="辅助核算" min-width="230"
              ><template #default="{ row }"
                ><div class="finance-auxiliary">
                  <template v-if="['1001', '1002'].includes(row.subject)"
                    ><FinanceSelect
                      v-model="row.accountId"
                      kind="account"
                      label="分录资金账户"
                      placeholder="选择资金账户"
                      :options="
                        ctx?.accounts.filter(
                          (a) =>
                            a.subject === row.subject && a.status === 'active',
                        ) || []
                      " />
                    <ElSelect v-model="row.cashflow" placeholder="现金流分类"
                      ><ElOption
                        v-for="c in ['经营', '投资', '筹资', '期初']"
                        :key="c"
                        :label="c"
                        :value="c" /></ElSelect></template
                  ><FinanceSelect
                    v-else
                    v-model="row.partnerId"
                    kind="partner"
                    :disabled="!row.subject"
                    :options="
                      ctx?.partners.filter((p) => p.status === 'active') || []
                    "
                    placeholder="往来单位（可选）"
                    label="分录往来单位"
                  /></div></template></ElTableColumn
            ><ElTableColumn width="70"
              ><template #default="{ $index }"
                ><ElButton
                  link
                  type="danger"
                  @click="values.lines.splice($index, 1)"
                  >移除</ElButton
                ></template
              ></ElTableColumn
            ></ElTable
          >
          <p
            :class="
              journalTotals.debit === journalTotals.credit ? '' : 'danger'
            "
          >
            借方 ¥ {{ money(journalTotals.debit) }}　贷方 ¥
            {{ money(journalTotals.credit) }}　{{
              journalTotals.debit === journalTotals.credit
                ? '借贷平衡'
                : '借贷不平衡'
            }}
          </p>
        </section>
        <template #footer
          ><ElButton @click="editor = false">取消</ElButton
          ><ElButton :icon="actionIcons.save" type="primary" :loading="saving" @click="save"
            >保存{{
              ctx?.definition.master || section === 'periods' ? '' : '草稿'
            }}</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog
        class="finance-dialog"
        v-model="actionOpen"
        append-to-body
        :title="labels[actionKey]"
        width="560px"
        :close-on-click-modal="false"
        ><ElAlert
          v-if="formError"
          :title="formError"
          type="error"
          :closable="false"
        />
        <div v-if="actionRow" class="finance-action-summary">
          <strong>{{ actionRow.name || actionRow.month }}</strong>
          <ElTag
            :type="statusType(actionRow.settlementStatus || actionRow.status)"
            >{{
              ctx?.statuses[actionRow.settlementStatus || actionRow.status]
            }}</ElTag
          >
          <div v-if="actionRow.partnerId">
            往来对象：{{
              ctx?.partners.find((p) => p.id === actionRow?.partnerId)?.name ||
              '—'
            }}
          </div>
          <div v-if="actionRow.amount != null">
            金额：<strong>¥ {{ money(actionRow.amount) }}</strong>
          </div>
          <div v-if="actionRow.date">业务日期：{{ actionRow.date }}</div>
          <div v-if="actionRow.reference">
            流水 / 凭证号：{{ actionRow.reference }}
          </div>
        </div>
        <ElAlert
          v-if="actionKey === 'post'"
          title="记账后将更新账簿或单据执行状态，后续更正需办理冲销。"
          type="info"
          :closable="false"
          class="mb-4"
        />
        <ElForm label-position="top"
          ><ElFormItem
            v-if="['refund', 'reverse'].includes(actionKey)"
            label="办理日期"
            required
            ><ElDatePicker
              v-model="actionValues.date"
              value-format="YYYY-MM-DD" /></ElFormItem
          ><ElFormItem
            v-if="['refund', 'adjust'].includes(actionKey)"
            :label="actionKey === 'refund' ? '退款金额' : '调整后的预算金额'"
            required
            ><ElInputNumber
              v-model="actionValues.amount"
              :min="0"
              :precision="2" /></ElFormItem
          ><ElFormItem v-if="actionKey === 'refund'" label="退款流水号" required
            ><ElInput v-model="actionValues.reference" /></ElFormItem
          ><ElFormItem v-if="actionKey === 'match'" label="匹配收付款" required
            ><ElSelect
              v-model="actionValues.paymentId"
              filterable
              placeholder="选择同账户、同方向、同金额的收付款"
              no-data-text="暂无满足账户、方向和金额条件的已记账收付款"
              ><ElOption
                v-for="p in matchingPayments"
                :key="p.id"
                :label="`${p.name} · ${p.date} · ${p.reference}`"
                :value="p.id" /></ElSelect></ElFormItem
          ><ElFormItem
            label="办理说明"
            :required="
              [
                'approve',
                'reject',
                'cancel',
                'reverse',
                'refund',
                'adjust',
                'close',
                'reopen',
              ].includes(actionKey)
            "
            ><ElInput
              v-model="actionValues.note"
              type="textarea"
              :rows="3"
              maxlength="2000" /></ElFormItem></ElForm
        ><template #footer
          ><ElButton @click="actionOpen = false">取消</ElButton
          ><ElButton type="primary" :loading="saving" @click="execute"
            >确认{{ labels[actionKey] }}</ElButton
          ></template
        >
      </ElDialog>
      <ElDialog
        class="finance-dialog finance-detail-dialog"
        read-only v-model="detailOpen"
        :title="detail?.name || detail?.month || '单据详情'"
        width="1000px"
        ><template v-if="detail"
          ><div class="finance-detail-actions">
            <ElTag
              :type="
                statusType(
                  detail.settlementStatus || detail.status,
                  detail.overdue,
                )
              "
              >{{
                ctx?.statuses[detail.settlementStatus || detail.status]
              }}</ElTag
            ><ElButton
              v-for="key in detail.actions"
              :key="key"
              size="small"
              @click="action(detail, key)"
              >{{ labels[key] }}</ElButton
            >
          </div>
          <ElTabs v-model="detailTab">
            <ElTabPane label="单据信息" name="info">
              <section
                v-for="group in groups"
                :key="group.title"
                class="finance-form-section"
              >
                <h3>{{ group.title }}</h3>
                <ElDescriptions :column="narrow ? 1 : 2" border
                  ><ElDescriptionsItem
                    v-for="f in group.fields.filter(
                      (f) => !['files', 'items'].includes(f.kind),
                    )"
                    :key="f.key"
                    :label="f.label"
                    :span="f.kind === 'textarea' && !narrow ? 2 : 1"
                    >{{ display(detail, f) }}</ElDescriptionsItem
                  ><ElDescriptionsItem
                    v-if="group.title === '基本信息' && detail.number"
                    label="凭证号"
                    >{{ detail.number }}</ElDescriptionsItem
                  ><ElDescriptionsItem
                    v-if="group.title === '基本信息' && detail.sourceId"
                    label="业务来源"
                    >{{ detail.sourceName }}</ElDescriptionsItem
                  ></ElDescriptions
                >
              </section>
              <ElButton
                v-if="detail.journalId"
                class="mt-4"
                type="primary"
                plain
                @click="goJournal(detail.journalId)"
                >查看关联凭证</ElButton
              ><ElButton
                v-if="detail.reversalJournalId"
                class="mt-4"
                @click="goJournal(detail.reversalJournalId)"
                >查看冲销凭证</ElButton
              >
              <ElAlert
                v-if="billMode"
                :title="`已结算 / 冲抵 ¥${money(detail.settled)}，未结余额 ¥${money(detail.remaining)}${section === 'loans' ? `，待归还 / 冲抵借款 ¥${money(detail.outstanding)}` : ''}`"
                type="info"
                :closable="false"
                class="mt-4"
              />
              <ElTable
                v-if="detail.items?.length"
                table-key="finance-detail-items"
                :data="detail.items"
                border
                class="mt-4"
                ><ElTableColumn prop="name" label="费用明细" /><ElTableColumn
                  prop="date"
                  label="发生日期"
                  width="140"
                /><ElTableColumn label="金额" width="150" align="right"
                  ><template #default="{ row }">{{
                    money(row.amount)
                  }}</template></ElTableColumn
                ></ElTable
              >
              <ElTable
                v-if="detail.allocations"
                table-key="finance-detail-allocations"
                :data="detail.allocations"
                border
                class="mt-4"
                ><ElTableColumn label="核销单据" min-width="240"
                  ><template #default="{ row }">{{
                    ctx?.bills.find((b) => b.id === row.billId)?.name ||
                    row.billId
                  }}</template></ElTableColumn
                ><ElTableColumn label="核销金额"
                  ><template #default="{ row }"
                    >¥ {{ money(row.amount) }}</template
                  ></ElTableColumn
                ></ElTable
              >
              <ElTable
                v-if="detail.lines"
                table-key="finance-detail-lines"
                :data="detail.lines"
                border
                class="mt-4"
                ><ElTableColumn label="科目" min-width="220"
                  ><template #default="{ row }"
                    >{{ row.subject }}
                    {{
                      ctx?.subjects.find((s) => s.code === row.subject)?.name
                    }}</template
                  ></ElTableColumn
                ><ElTableColumn label="借方" align="right"
                  ><template #default="{ row }">{{
                    money(row.debit)
                  }}</template></ElTableColumn
                ><ElTableColumn label="贷方" align="right"
                  ><template #default="{ row }">{{
                    money(row.credit)
                  }}</template></ElTableColumn
                ><ElTableColumn label="资金账户"
                  ><template #default="{ row }">{{
                    ctx?.accounts.find((a) => a.id === row.accountId)?.name ||
                    '—'
                  }}</template></ElTableColumn
                ></ElTable
              >
            </ElTabPane>
            <ElTabPane
              :label="`附件（${detail.files?.length || 0}）`"
              name="files"
            >
              <FinanceAttachments
                :files="detail.files || []"
                :load="attachmentBlob"
              />
            </ElTabPane>
            <ElTabPane label="办理记录" name="history">
              <ElTimeline
                ><ElTimelineItem
                  v-for="(h, i) in detail.history"
                  :key="i"
                  :timestamp="new Date(h.at).toLocaleString('zh-CN')"
                  >{{ h.actor }} ·
                  {{ labels[h.action] || h.action }}</ElTimelineItem
                ></ElTimeline
              >
              <p v-for="(n, i) in detail.notesLog" :key="i" class="finance-log">
                {{ n.actor }} · {{ labels[n.action] }}：{{ n.note }}
              </p>
              <ElEmpty
                v-if="!detail.history?.length && !detail.notesLog?.length"
                description="暂无办理记录"
                :image-size="60"
              /> </ElTabPane
          ></ElTabs> </template
        ><template #footer
          ><ElButton @click="detailOpen = false">关闭</ElButton></template
        ></ElDialog
      >
      <ElDialog
        class="finance-dialog"
        v-model="sourceOpen"
        title="选择业务来源"
        width="760px"
        ><ElAlert
          title="仅列出可导入且未生成财务单据的业务。已结算历史记录不会重复导入。"
          type="info"
          :closable="false"
          class="mb-4"
        /><ElInput
          v-model="sourceQuery"
          clearable
          placeholder="搜索业务名称、日期"
          class="mb-4"
        /><ElTable
          table-key="finance-sources"
          :data="filteredSources"
          max-height="400"
          ><ElTableColumn prop="name" label="业务单据" /><ElTableColumn
            prop="amount"
            label="金额"
          /><ElTableColumn width="110"
            ><template #default="{ row }"
              ><ElButton
                type="primary"
                link
                @click="
                  sourceOpen = false;
                  edit(undefined, row);
                "
                >生成草稿</ElButton
              ></template
            ></ElTableColumn
          ></ElTable
        ></ElDialog
      >
      <ElDialog
        class="finance-dialog"
        v-model="importOpen"
        title="导入银行流水"
        width="860px"
        :close-on-click-modal="false"
        ><ElAlert
          v-if="formError"
          :title="formError"
          type="error"
          :closable="false"
          class="mb-4"
        /><ElAlert
          title="使用 UTF-8 CSV 模板，每批最多1000行；任意一行错误将整批回滚，重复流水不会再次写入。"
          type="info"
          :closable="false"
          class="mb-4"
        />
        <ElForm label-position="top"
          ><ElFormItem label="导入资金账户" required
            ><FinanceSelect
              v-model="importAccount"
              kind="account"
              :options="
                ctx?.accounts.filter((a) => a.status === 'active') || []
              "
              placeholder="选择资金账户" /></ElFormItem
        ></ElForm>
        <div class="finance-toolbar">
          <ElButton @click="csvTemplate">下载模板</ElButton
          ><ElButton @click="csvInput?.click()">选择CSV文件</ElButton
          ><input
            ref="csvInput"
            type="file"
            accept=".csv"
            hidden
            @change="readCsv"
          />
        </div>
        <ElTable
          table-key="finance-import"
          :data="importRows.slice(0, 30)"
          border
          ><ElTableColumn prop="date" label="日期" /><ElTableColumn
            prop="name"
            label="摘要" /><ElTableColumn
            prop="direction"
            label="方向" /><ElTableColumn
            prop="amount"
            label="金额" /><ElTableColumn prop="reference" label="流水号"
        /></ElTable>
        <p class="mt-4">共 {{ importRows.length }} 行，预览前30行。</p>
        <template #footer
          ><ElButton @click="importOpen = false">取消</ElButton
          ><ElButton
            type="primary"
            :disabled="!importAccount || !importRows.length"
            :loading="saving"
            @click="importStatements"
            >确认导入</ElButton
          ></template
        ></ElDialog
      >
    </template>
  </RbacPage>
</template>
