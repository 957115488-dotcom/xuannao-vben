import { isAdmin, userRoles } from './engine.mjs';
import officeStatuses from '../web-ele/src/views/business/office-statuses.json' with { type: 'json' };
export const OFFICE_KEYS = new Set([
  'suppliers',
  'supplies',
  'rooms',
  'sealregister',
  'purchases',
  'assets',
  'services',
  'meetings',
  'seals',
  'officecontracts',
  'officedocuments',
  'handovers',
  'requisitions',
]);
export const OFFICE_MASTERS = new Set(['suppliers', 'supplies', 'rooms', 'sealregister']);
export function officeStatusLabels(key, defaults) {
  return officeStatuses[key] || defaults;
}
const fail = (message) => {
  throw Object.assign(new Error(message), { status: 400 });
};
export const officeOperator = (state, actor) => isAdmin(state, actor) || userRoles(state, actor).some(role =>
  [...OFFICE_KEYS].some(key => {
    const p = role.policies?.[`biz_${key}`];
    return p?.scope === 'all' && p.actions?.includes('update');
  }));
export function validateOfficeRecord(state, actor, module, row, previous) {
  if (!OFFICE_KEYS.has(module.key) && module.key !== 'payments') return;
  const operator = officeOperator(state, actor);
  if (OFFICE_MASTERS.has(module.key) && !operator)
    throw Object.assign(new Error('基础资源须由行政办理人员维护'), { status: 403 });
  if (module.key === 'requisitions') {
    if (row.category === '办公用品' && !row.stockId) fail('请选择领用的办公用品');
  }
  if (previous?.status === 'active' && !OFFICE_MASTERS.has(module.key))
    fail('事项已经开始办理，请使用办理操作记录变更');
  if (
    module.key === 'payments' &&
    previous?.purchaseId &&
    (row.purchaseId !== previous.purchaseId || row.counterparty !== previous.counterparty)
  )
    fail('采购付款单不能更换来源采购单或交易对方');
  const ref = (key, type) => {
    if (!row[key]) return;
    const found = state.hr_records.find(
      (r) => r.id === row[key] && r.type === 'biz_' + type && r.tenantId === actor.tenantId,
    );
    if (!found) fail('关联资料不存在或已失效');
    return found;
  };
  if (row.supplierId && ref('supplierId', 'suppliers').status !== 'active')
    fail('请选择启用的供应商');
  if (row.roomId && ref('roomId', 'rooms').status !== 'active') fail('请选择启用的会议室');
  if (row.sealId && ref('sealId', 'sealregister').status !== 'active') fail('请选择启用的印章');
  if (row.purchaseId) ref('purchaseId', 'purchases');
  if (row.assetId) ref('assetId', 'assets');
  if (module.key === 'rooms' && row.openTime >= row.closeTime) fail('会议室开放时间须早于关闭时间');
  if (module.key === 'rooms' && previous?.status === 'active') {
    const bookings = state.hr_records.filter(
      (r) =>
        r.tenantId === actor.tenantId &&
        r.type === 'biz_meetings' &&
        r.roomId === row.id &&
        r.status === 'approved' &&
        Date.parse(r.endAt) > Date.now(),
    );
    if (
      bookings.some(
        (b) =>
          b.attendeeCount > row.capacity ||
          localTime(b.startAt) < row.openTime ||
          localTime(b.endAt) > row.closeTime,
      )
    )
      fail('修改会影响尚未结束的预约，请先处理预约');
  }
  if (module.key === 'officedocuments') {
    if (
      state.hr_records.some(
        (r) =>
          r.id !== row.id &&
          r.tenantId === row.tenantId &&
          r.type === row.type &&
          r.code === row.code &&
          r.edition === row.edition,
      )
    )
      fail('同一文件的版本号不能重复');
  }
}
export function localTime(value) {
  return new Date(value).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
