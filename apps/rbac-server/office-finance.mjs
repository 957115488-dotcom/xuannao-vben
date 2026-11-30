import { nextId } from './snowflake.mjs';

const fail = (message) => { throw Object.assign(new Error(message), { status: 409 }); };
const cents = (n) => Math.round((n || 0) * 100);
const active = (r) => !['cancelled', 'reversed'].includes(r.status);
export const isOfficeSource = (r) => ['biz_purchases', 'biz_officecontracts'].includes(r?.type);
export function officeFinanceSummary(state, source) {
  const rows = state.hr_records.filter(r => r.tenantId === source.tenantId);
  const bills = rows.filter(r => r.type === 'fin_bill' && r.sourceId === source.id && active(r));
  const legacy = rows.filter(r => r.type === 'biz_payments' && r.purchaseId === source.id && active(r));
  const accepted = source.type === 'biz_purchases'
    ? rows.filter(r => r.type === 'office_event' && r.purchaseId === source.id).reduce((n,r) => n + (r.kind === 'receive' ? 1 : r.kind === 'returnPurchase' ? -1 : 0) * (r.quantity || 0) * cents(r.unitPrice), 0)
    : cents(source.amount);
  const paid = (billId) => rows.filter(r => r.type === 'fin_payment' && r.status === 'posted').reduce((n,p) => n + (p.refundOf ? -1 : 1) * (p.allocations || []).filter(x => x.billId === billId).reduce((v,x) => v + cents(x.amount),0),0);
  const committed = bills.reduce((n,b) => n+cents(b.amount),0) + legacy.reduce((n,b) => n+cents(b.amount),0);
  return { accepted: accepted / 100, committed: committed / 100, available: Math.max(0,accepted-committed)/100,
    paid: (bills.reduce((n,b) => n+paid(b.id),0) + legacy.filter(r => r.status === 'completed').reduce((n,b) => n+cents(b.amount),0))/100,
    bills: bills.map(b => ({ ...b, paid: paid(b.id)/100 })), legacy };
}
export function validateOfficeBill(state, bill) {
  if (bill.type !== 'fin_bill' || !bill.sourceId || !active(bill)) return;
  const source = state.hr_records.find(r => r.id === bill.sourceId && r.tenantId === bill.tenantId);
  if (!isOfficeSource(source)) return;
  if (bill.kind !== 'payable') fail('行政业务只能生成应付单');
  if (!(source.type === 'biz_purchases' ? ['partial','completed'] : ['approved']).includes(source.status)) fail('来源尚未验收或合同未生效');
  const other = { ...state, hr_records: state.hr_records.filter(r => r.id !== bill.id) };
  if (cents(bill.amount) <= 0 || cents(bill.amount) > cents(officeFinanceSummary(other,source).available)) fail('应付金额超过净验收金额或合同可用余额，请先处理退货、作废及已有应付');
  if (source.type === 'biz_officecontracts') {
    const plan = (source.paymentPlans || []).find(p => p.id === bill.officePlanId && p.status === 'accepted');
    if (!plan) fail('请先在合同中确认本期履约验收');
    const used = other.hr_records.filter(r => r.tenantId === bill.tenantId && r.type === 'fin_bill' && r.sourceId === source.id && r.officePlanId === plan.id && active(r)).reduce((n,r) => n+cents(r.amount),0);
    if (used+cents(bill.amount) > cents(plan.amount)) fail('应付金额超过本期付款计划');
  }
}
export function createOfficeBill(store, state, actor, source, body, note) {
  const partner = state.hr_records.find(r => r.id === body.partnerId && r.type === 'fin_partner' && r.tenantId === actor.tenantId && r.status === 'active');
  const subject = state.hr_records.find(r => r.type === 'fin_subject' && r.code === body.subject && r.tenantId === actor.tenantId && r.status === 'active');
  if (!partner || !subject) fail('请选择有效往来单位和业务科目');
  const now = new Date().toISOString();
  const bill = { id: nextId(), tenantId: source.tenantId, type: 'fin_bill', kind: 'payable',
    ownerId: actor.id, deptId: source.deptId, status: 'draft', version: 1,
    name: `${source.type === 'biz_purchases' ? '采购应付' : '合同应付'} · ${source.name}`,
    sourceId: source.id, officePlanId: body.planId || '', date: new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'}), dueDate: body.dueDate,
    amount: body.amount, taxAmount: 0, category: source.type === 'biz_purchases' ? '采购' : '办公', partnerId: partner.id, subject: subject.code,
    notes: note, files: [], createdAt: now, updatedAt: now, history: [{at: now, actor: actor.realName, actorId: actor.id, action: '行政业务生成应付草稿'}] };
  validateOfficeBill(state,bill);
  store.put('hr_records',bill);
  store.audit(actor,'行政生成应付草稿',bill.id,source.id);
  return bill;
}
