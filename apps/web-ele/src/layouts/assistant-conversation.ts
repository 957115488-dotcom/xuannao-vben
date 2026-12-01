export type CustomerDraft = Record<string, string>;

const labels: Record<string, string> = {
  name: '客户名称',
  industry: '行业',
  region: '地区',
  customerSource: '来源',
  phone: '企业电话',
  email: '企业邮箱',
  address: '公司地址',
  website: '企业网站',
  taxNo: '统一社会信用代码',
  customerCode: '内部客户编号',
  contactName: '联系人',
  contactPhone: '联系人电话',
  contactPosition: '联系人职务',
  contactEmail: '联系人邮箱',
  contactRole: '联系人业务角色',
  notes: '需求与备注',
};

export function conversationCommand(message: string) {
  const text = message.trim().replace(/[。！!，,\s]+$/u, '');
  if (/^(确认|确认保存|确认录入|录入|保存|可以保存|可以录入)$/u.test(text))
    return 'save';
  if (/^(重试|重新保存|核对并重试)$/u.test(text)) return 'retry';
  if (/^(取消|取消录入|不要保存|放弃录入)$/u.test(text)) return 'cancel';
  return 'message';
}

export function describeCustomer(
  draft: CustomerDraft,
  saving = false,
  question?: string,
) {
  const lines = Object.entries(labels)
    .filter(([key]) => draft[key]?.trim())
    .map(([key, label]) => `${label}：${draft[key]}`);
  let destination =
    draft.destination === 'mine' ? '我的客户（由你负责）' : '公海';
  if (draft.existingId) destination = '原客户档案';
  lines.push(
    draft.existingId
      ? '操作：补全现有客户资料，保留原归属'
      : `归属：${destination}`,
  );
  let missing = saving
    ? `正在录入${destination}…`
    : `确认录入${destination}吗？回复“确认保存”即可，也可以继续补充或修改。`;
  const questions: string[] = [];
  if (!draft.name?.trim()) questions.push('还缺客户名称，叫什么名字？');
  if (
    !draft.contactName?.trim() &&
    (draft.contactPhone ||
      draft.contactPosition ||
      draft.contactEmail ||
      draft.contactRole)
  )
    questions.push('联系人怎么称呼？');
  if (questions.length > 0) missing = questions.join('\n');
  return `${lines.length > 0 ? `我整理好了：\n${lines.join('\n')}\n\n` : ''}${question || missing}`;
}
