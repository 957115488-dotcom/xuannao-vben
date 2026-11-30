import type { BusinessField } from '#/api/business';

type Presentation = { noun: string; columns: string[]; order: string[] };
const entry = (noun: string, columns: string, order: string): Presentation => ({ noun, columns: columns.split(' '), order: order.split(' ') });
export const officePresentation: Record<string, Presentation> = {
  requisitions: entry('领用申请', 'category stockId quantity dueDate reviewerId', 'name deptId category stockId quantity dueDate reviewerId notes files'),
  purchases: entry('采购申请', 'supplierId stage dueDate buyerId reviewerId', 'name deptId supplierId buyerId dueDate stage reviewerId comparison items reference notes files'),
  assets: entry('资产', 'category amount location custodianId holderId warrantyDate', 'name deptId code category amount custodianId location serialNumber warrantyDate notes files'),
  seals: entry('用印申请', 'sealId document quantity reviewerId returnDate', 'name deptId sealId category quantity reviewerId document purpose returnDate reference notes files'),
  meetings: entry('会议预约', 'roomId startAt endAt attendeeCount', 'name deptId roomId attendeeCount startAt endAt memberIds notes files'),
  services: entry('办公服务申请', 'category priority dueDate handlerId assetId', 'name deptId category priority dueDate handlerId assetId memberIds notes files'),
  suppliers: entry('供应商', 'code contact phone category paymentTerms', 'name deptId code contact phone category paymentTerms address notes files'),
  supplies: entry('办公物资', 'code specification unit stock minimum location', 'name deptId code specification unit minimum location notes files'),
  rooms: entry('会议室', 'code location capacity equipment openTime closeTime', 'name deptId code location capacity equipment openTime closeTime notes files'),
  sealregister: entry('印章', 'code category custodianId location', 'name deptId code category custodianId location notes files'),
  officecontracts: entry('行政合同', 'supplierId amount endDate daysRemaining handlerId', 'name deptId code category supplierId amount startDate endDate remindDays handlerId notes files'),
  officedocuments: entry('制度文件', 'code category edition startDate endDate', 'name deptId code category edition startDate endDate notes files'),
  handovers: entry('行政交接事项', 'employeeUserId category dueDate handlerId', 'name deptId employeeUserId category dueDate handlerId checklist notes files'),
};
export function officeFieldLabel(moduleKey: string, field: BusinessField) {
  if (field.key === 'name') return ({ meetings: '会议主题', services: '申请事项', purchases: '采购主题', seals: '用印事项', handovers: '交接事项' } as Record<string, string>)[moduleKey] || `${officePresentation[moduleKey]?.noun || ''}名称`;
  if (field.key === 'memberIds') return moduleKey === 'meetings' ? '参会人员' : '协同人员';
  if (field.key === 'notes') return '补充说明';
  if (field.key === 'supplierId') return '供应商';
  if (field.key === 'roomId') return '会议室';
  if (field.key === 'items') return '采购明细';
  return field.label;
}
export { peopleOfficeStatusType as officeStatusType } from '#/components/people-office/status';
