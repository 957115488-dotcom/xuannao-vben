<script setup lang="ts">
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import QueryActions from '#/components/people-office/QueryActions.vue';
import { actionIcons } from '#/components/people-office/icons';

import { computed, onMounted, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElEmpty,
  ElTabs,
  ElTabPane,
} from 'element-plus';
import { financeApi } from '#/api/finance';
import RbacPage from '../rbac/RbacPage.vue';
import { downloadXlsx } from '../oa/xlsx';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import ListTable from '#/components/dense-table/ListTable';
import FinanceSelect from './FinanceSelect.vue';
import './finance-ui.css';
const now = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
}).format(new Date());
const dates = ref<[string, string]>([`${now.slice(0, 7)}-01`, now]),
  loading = ref(false),
  error = ref(''),
  report = ref<any>(),
  tab = ref('trial'),
  subject = ref('');
const appliedDates = ref<[string, string]>([...dates.value]);
const reportNames: Record<string, string> = {
  trial: '总账 / 试算平衡',
  ledger: '明细账',
  balance: '资产负债表',
  profit: '利润表',
  cashflow: '现金流量表',
};
watch(tab, () => {
  subject.value = '';
});
const subjectOptions = computed(() =>
  (report.value?.trial || []).map((s: any) => ({ ...s, id: s.code })),
);
const categoryOptions = computed(() => [...new Set<string>((tab.value === 'cashflow' ? report.value?.cashflows || [] : report.value?.trial || []).map((row: any) => String(row.category)))]);
const reportSummary = ({ columns, data }: any) =>
  columns.map((c: any, i: number) =>
    i === 0
      ? '全部合计'
      : [
            'opening',
            'debit',
            'credit',
            'closing',
            'inflow',
            'outflow',
            'net',
          ].includes(c.property)
        ? money(
            (tab.value === 'trial' ? report.value?.trial || [] : data).reduce(
              (n: number, r: any) =>
                n + Math.round(Number(r[c.property] || 0) * 100),
              0,
            ) / 100,
          )
        : '',
  );
const money = (n: any) =>
  Number(n || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const ledger = computed(
  () =>
    report.value?.detail.filter(
      (l: any) => !subject.value || l.subject === subject.value,
    ) || [],
);
const sheet = computed(() => {
  const b = report.value?.balanceSheet;
  const detail = (category: string, sign = 1) =>
    (report.value?.trial || [])
      .filter((r: any) => r.category === category && r.closing !== 0)
      .map((r: any) => ({
        name: `${r.code} ${r.name}`,
        detail: true,
        amount: r.closing * sign,
      }));
  return b
    ? [
        { name: '资产合计', amount: b.assets },
        ...detail('资产'),
        { name: '负债合计', amount: b.liabilities },
        ...detail('负债', -1),
        { name: '所有者权益（已结转）', amount: b.equity },
        ...detail('权益', -1),
        { name: '未结转损益', amount: b.unclosedProfit },
        { name: '资产－负债－权益－未结转损益', amount: b.difference },
      ]
    : [];
});
const profits = computed(() => {
  const p = report.value?.profit;
  return p
    ? [
        { name: '收入', amount: p.revenue },
        { name: '成本', amount: p.cost },
        { name: '费用及所得税', amount: p.expenses },
        { name: '本期净利润', amount: p.net },
      ]
    : [];
});
async function load() {
  if (!dates.value?.[0] || !dates.value?.[1]) return;
  loading.value = true;
  error.value = '';
  const requested: [string, string] = [...dates.value];
  try {
    report.value = await financeApi.reports(...requested);
    appliedDates.value = requested;
    if (
      subject.value &&
      !report.value.trial.some((s: any) => s.code === subject.value)
    )
      subject.value = '';
  } catch (e: any) {
    error.value = e.message || '报表加载失败';
    report.value = undefined;
  } finally {
    loading.value = false;
  }
}
function exportData() {
  if (!report.value) return;
  if (tab.value === 'trial')
    downloadXlsx(
      '试算平衡',
      '试算平衡',
      [
        '科目',
        '名称',
        '类别',
        '期初借方净额',
        '本期借方',
        '本期贷方',
        '期末借方净额',
      ],
      report.value.trial.map((r: any) => [
        r.code,
        r.name,
        r.category,
        r.opening,
        r.debit,
        r.credit,
        r.closing,
      ]),
    );
  else if (tab.value === 'ledger')
    downloadXlsx(
      '明细账',
      '明细账',
      ['日期', '凭证号', '摘要', '科目', '借方', '贷方'],
      ledger.value.map((r: any) => [
        r.date,
        r.number,
        r.name,
        r.subject,
        r.debit,
        r.credit,
      ]),
    );
  else if (tab.value === 'cashflow')
    downloadXlsx(
      '现金流量',
      '现金流量',
      ['类别', '流入', '流出', '净流量'],
      report.value.cashflows.map((r: any) => [
        r.category,
        r.inflow,
        r.outflow,
        r.net,
      ]),
    );
  else
    downloadXlsx(
      '财务报表',
      '财务报表',
      ['项目', '金额'],
      (tab.value === 'balance' ? sheet.value : profits.value).map((r: any) => [
        r.name,
        r.amount,
      ]),
    );
}
onMounted(load);
const { draft: filterDraft, apply: applyFilters, reset: resetDraft } = useFilterDraft({ dates });
function searchReports() { applyFilters(); void load(); }
function resetFilters() { dates.value = [`${now.slice(0, 7)}-01`, now]; subject.value = ''; resetDraft(); void load(); }
</script>
<template>
  <RbacPage
    class="finance-page"
    title="账簿与财务报表"
    description="按已记账凭证计算。总账、明细账、试算平衡、资产负债、利润及现金流使用同一账簿口径。"
    :loading="loading"
    :error="error"
    @refresh="load"
    ><template #actions
      ><ElButton :icon="actionIcons.download" :disabled="!report || loading" @click="exportData"
        >导出当前报表</ElButton
      ></template
    >
    <div v-if="!report" class="toolbar people-office-query-bar"><div class="people-office-query-fields">
      <ElDatePicker
        v-model="filterDraft.dates"
        type="daterange"
        value-format="YYYY-MM-DD"
        start-placeholder="开始日期"
        end-placeholder="结束日期"
        aria-label="报表查询日期范围"
      /></div><QueryActions :loading="loading" @search="searchReports" @reset="resetFilters" />
    </div>
    <ElTabs v-model="tab"
      ><ElTabPane label="总账 / 试算平衡" name="trial" /><ElTabPane
        label="明细账"
        name="ledger" /><ElTabPane
        label="资产负债表"
        name="balance" /><ElTabPane label="利润表" name="profit" /><ElTabPane
        label="现金流量"
        name="cashflow"
    /></ElTabs>
    <div v-if="report" class="finance-report-heading">
      <strong>{{ reportNames[tab] }}</strong
      ><span class="finance-hint"
        >{{ appliedDates[0] }} 至 {{ appliedDates[1] }} ·
        金额单位：人民币元</span
      >
    </div>
    <template v-if="report"
      ><template v-if="tab === 'trial'"
        ><ElAlert
          title="期初与期末显示借方净额，负数表示贷方余额。期初凭证计入期初，不计入本期发生额。"
          type="info"
          :closable="false"
          class="mb-4"
        /><ListTable
          table-key="finance-trial"
          :data="report.trial"
          border
          stripe
          show-summary
          :summary-method="reportSummary"
           @filters-apply="searchReports" @filters-reset="resetFilters"><template #filter-prefix>
      <ElDatePicker
        v-model="filterDraft.dates"
        type="daterange"
        value-format="YYYY-MM-DD"
        start-placeholder="开始日期"
        end-placeholder="结束日期"
        aria-label="报表查询日期范围"
      /></template><ElTableColumn
            prop="code"
            label="科目编码"
            width="120"
          /><ElTableColumn
            prop="name" :filter-options="subjectOptions.map((s: any) => s.name)" filter-kind="select"
            label="科目名称"
            min-width="200"
          /><ElTableColumn
            prop="category" :filter-options="categoryOptions" filter-kind="select"
            label="分类"
            width="90"
          /><ElTableColumn
            v-for="(label, key) in {
              opening: '期初净额',
              debit: '本期借方',
              credit: '本期贷方',
              closing: '期末净额',
            }"
            :key="key"
            :prop="key" filter-kind="number"
            :label="label"
            align="right"
            min-width="150"
            ><template #default="{ row }">{{
              money(row[key])
            }}</template></ElTableColumn
          ></ListTable
        ></template
      ><template v-else-if="tab === 'ledger'"
        >
        <ListTable :data="ledger" table-key="finance-ledger" border stripe
           @filters-apply="searchReports" @filters-reset="resetFilters"><template #filter-prefix><FinanceSelect
          data-filter-key="subject" v-model="subject"
          kind="subject"
          :options="subjectOptions"
          label="筛选会计科目"
          placeholder="全部会计科目"
          class="mb-4"
          style="width: min(320px, 100%)"
        />
      <ElDatePicker
        v-model="filterDraft.dates"
        type="daterange"
        value-format="YYYY-MM-DD"
        start-placeholder="开始日期"
        end-placeholder="结束日期"
        aria-label="报表查询日期范围"
      /></template><ElTableColumn prop="date" label="日期" width="120" /><ElTableColumn
            prop="number"
            label="凭证号"
            min-width="200"
          /><ElTableColumn
            prop="name"
            label="摘要"
            min-width="250"
          /><ElTableColumn
            prop="subject"
            label="科目"
            width="110"
          /><ElTableColumn prop="debit" label="借方" width="160" align="right"
            ><template #default="{ row }">{{
              money(row.debit)
            }}</template></ElTableColumn
          ><ElTableColumn prop="credit" label="贷方" width="160" align="right"
            ><template #default="{ row }">{{
              money(row.credit)
            }}</template></ElTableColumn
          ></ListTable
        ></template
      ><template v-else-if="tab === 'balance' || tab === 'profit'"
        ><ElTable
          :data="tab === 'balance' ? sheet : profits"
          :table-key="`finance-report-${tab}`"
          border
          :row-class-name="
            ({ row }: any) => (row.detail ? '' : 'finance-report-total')
          "
          @filters-apply="searchReports" @filters-reset="resetFilters"><template #filter-prefix>
      <ElDatePicker
        v-model="filterDraft.dates"
        type="daterange"
        value-format="YYYY-MM-DD"
        start-placeholder="开始日期"
        end-placeholder="结束日期"
        aria-label="报表查询日期范围"
      /></template><ElTableColumn prop="name" label="报表项目" :sortable="false"
            ><template #default="{ row }"
              ><span :style="{ paddingLeft: row.detail ? '16px' : '0' }">{{
                row.name
              }}</span></template
            ></ElTableColumn
          ><ElTableColumn
            label="金额（元）" prop="amount" filter-kind="number"
            :sortable="false"
            align="right"
            width="260"
            ><template #default="{ row }">{{
              money(row.amount)
            }}</template></ElTableColumn
          ></ElTable
        ><ElAlert
          v-if="tab === 'balance' && report.balanceSheet.difference !== 0"
          title="资产负债不平衡，请检查科目分类及凭证"
          type="error"
          :closable="false"
          class="mt-4" /></template
      ><ElTable
        v-else
        :data="report.cashflows"
        table-key="finance-cashflow"
        border
        show-summary
        :summary-method="reportSummary"
        @filters-apply="searchReports" @filters-reset="resetFilters"><template #filter-prefix>
      <ElDatePicker
        v-model="filterDraft.dates"
        type="daterange"
        value-format="YYYY-MM-DD"
        start-placeholder="开始日期"
        end-placeholder="结束日期"
        aria-label="报表查询日期范围"
      /></template><ElTableColumn prop="category" label="活动类别" /><ElTableColumn
          v-for="(label, key) in {
            inflow: '现金流入',
            outflow: '现金流出',
            net: '现金净流量',
          }"
          :key="key"
          :prop="key" filter-kind="number"
          :label="label"
          align="right"
          ><template #default="{ row }">{{
            money(row[key])
          }}</template></ElTableColumn
        ></ElTable
      ></template
    ><ElEmpty v-else description="选择期间查询财务报表"
  /></RbacPage>
</template>
