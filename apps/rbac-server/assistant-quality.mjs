const labels = {
  name: '客户名称',
  industry: '行业',
  region: '所在地区',
  customerSource: '客户来源',
  phone: '企业电话',
  email: '企业邮箱',
  address: '公司地址',
  website: '企业网站',
  taxNo: '统一社会信用代码',
  customerCode: '内部客户编号',
  contactName: '联系人姓名',
  contactPhone: '联系人电话',
  contactPosition: '联系人职务',
  contactEmail: '联系人邮箱',
  contactRole: '联系人业务角色',
  notes: '具体需求或背景',
};

export function isPlaceholder(value) {
  return (
    typeof value === 'string' &&
    /^(?:待补充|待完善|待填写|待确认|待核实|未知|未提供|暂无|不详|不清楚|待定|TBD|N\/A|null|undefined|[-—]+)[。.!！]?$/iu.test(
      value.trim(),
    )
  );
}

export function customerMissingQuestion(customer, writable) {
  const missing = Object.entries(labels)
    .filter(([key]) =>
      writable.includes(key.startsWith('contact') ? 'contacts' : key),
    )
    .filter(([key]) => !customer[key]?.trim() || isPlaceholder(customer[key]))
    .map(([, label]) => label);
  return missing.length > 0
    ? `还需要向你了解：${missing.join('、')}。请补充你掌握的信息；可选资料确实不知道时，可以说“暂不补充，按现有资料保存”，这些字段会保留为空。客户名称必填，提供联系人电话或职务时也需要姓名。`
    : '';
}
