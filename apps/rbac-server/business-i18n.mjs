import keys from '../web-ele/src/locales/business-source-keys.json' with {type:'json'};

// Keep the original message for older clients. New clients render stable keys with parameters.
const templates = [
  '{field}不能为空且长度不能超过 {max}', '{field}必须是有效非负数，最多两位小数',
  '{field}包含无效或不可访问的关联项', '{field}必须为正整数', '{field}必须为非负整数',
  '{field}不在可选人员范围内', '{field}选项无效', '{field}日期无效', '{field}必须含时区',
  '{field}不存在或无权访问', '{field}不能为空', '{field}格式错误', '{field}无效',
  '{field}必须属于当前产品', '请补全{field}', '请填写{field}', '{field}必须属于同一项目',
].map(template => {
  const params=[];
  const escaped=template.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\\\{(\w+)\\\}/g,(_,name)=>{params.push(name);return '(.+)';});
  return {template,params,pattern:new RegExp('^'+escaped+'$')};
});

export function businessErrorMessage(message) {
  if(keys[message])return {messageKey:'business.'+keys[message],messageParams:{}};
  for(const {template,params,pattern} of templates){
    const match=String(message).match(pattern);
    if(match&&keys[template])return {messageKey:'business.'+keys[template],messageParams:Object.fromEntries(params.map((name,i)=>[name,match[i+1]]))};
  }
  return {};
}
