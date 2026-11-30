export type CustomerDraft = Record<string, string>;

const labels: Record<string, string> = {
  name: '客户名称',
  industry: '行业',
  region: '地区',
  customerSource: '来源',
  phone: '企业电话',
  email: '企业邮箱',
  contactName: '联系人',
  contactPhone: '联系人电话',
  contactPosition: '联系人职务',
  notes: '需求与备注',
};

export function conversationCommand(message: string) {
  const text = message.trim().replace(/[。！!，,\s]+$/u, '');
  if (
    /^(确认|确认保存|确认录入|保存|保存到公海|可以保存|可以录入)$/u.test(text)
  )
    return 'save';
  if (/^(重试|重新保存|核对并重试)$/u.test(text)) return 'retry';
  if (/^(取消|取消录入|不要保存|放弃录入)$/u.test(text)) return 'cancel';
  return 'message';
}

export function describeCustomer(draft: CustomerDraft) {
  const lines = Object.entries(labels)
    .filter(([key]) => draft[key]?.trim())
    .map(([key, label]) => `${label}：${draft[key]}`);
  let missing =
    '确认录入公海吗？回复“确认保存”即可，也可以继续告诉我要补充或修改什么。';
  if (!draft.name?.trim()) missing = '还缺客户名称，叫什么名字？';
  else if (
    !draft.contactName?.trim() &&
    (draft.contactPhone || draft.contactPosition)
  )
    missing = '联系人怎么称呼？';
  return `${lines.length > 0 ? `我整理好了：\n${lines.join('\n')}\n\n` : ''}${missing}`;
}
