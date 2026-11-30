const fail=message=>{throw Object.assign(new Error(message),{status:400});};
export function comparisonRows(value){
 if(!Array.isArray(value)||value.length>30)fail('逐项对比最多 30 项');
 const names=new Set();
 return value.map(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).some(k=>!['dimension','ours','theirs','ourEvidence','theirEvidence'].includes(k)))fail('对比项目格式无效');
  const row={};
  for(const key of ['dimension','ours','theirs','ourEvidence','theirEvidence']){
   const text=item[key]??'';
   if(typeof text!=='string'||text.length>(key==='dimension'?80:2000))fail('对比内容超长或格式无效');
   row[key]=text.trim();
  }
  if(!row.dimension||names.has(row.dimension.toLocaleLowerCase()))fail('对比维度不能为空或重复');
  names.add(row.dimension.toLocaleLowerCase());return row;
 });
}
export function requireComparison(row){
 if(!row.ourVersion?.trim()||!row.competitorVersion?.trim())fail('请填写我们的产品版本和竞品版本');
 const items=comparisonRows(row.comparisonRows);
 if(!items.length||items.some(item=>!item.ours||!item.theirs))fail('请至少完成一项双方对比，每项均需填写我们的产品及竞品表现；未知内容请填写待核实');
}
export function migrateComparisonFields(store){
 const key='competitor-comparison-fields-v1';
 if(store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get(key))return;
 store.transaction(()=>{
  for(const role of store.load().roles){
   if(!['staff','manager'].includes(role.code||role.id))continue;
   const policy=role.policies?.biz_competitoranalyses;if(!policy)continue;
   const policies=structuredClone(role.policies),fields=policies.biz_competitoranalyses.fields;
   for(const name of ['ourVersion','competitorVersion','comparisonRows'])if(!fields[name])fields[name]={...(fields.scope||{read:'hidden',write:false})};
   store.put('roles',{...role,policies});
  }
  store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run(key);
 });
}
