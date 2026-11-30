import {BUSINESS_MODULES,BUSINESS_FIELDS,businessRules} from './business-model.mjs';
import {requireComparison,migrateComparisonFields} from './competitor-comparison.mjs';
const fail=(message,status=409)=>{throw Object.assign(new Error(message),{status});};
const required=(row,keys)=>{for(const [key,label] of keys)if(typeof row[key]!=='string'||!row[key].trim())fail(`请先填写${label}`);};
const lookup=(state,row,type,id)=>state.hr_records.find(r=>r.type===type&&r.id===id&&r.tenantId===row.tenantId);
const productModule=row=>BUSINESS_MODULES.find(m=>m.type===row.type&&m.area==='product');
const reviewMaterials=(state,row)=>{
 const prd=lookup(state,row,'biz_productdocs',row.prdId),prototype=lookup(state,row,'biz_productprototypes',row.prototypeId);
 if(!prd||!prototype||prd.status!=='approved'||prototype.status!=='approved')fail('请先完成需求文档与原型方案的评审');
 return {prd,prototype};
};
export function validateProduct(state,actor,row,existing) {
 const module=productModule(row);
 if(!module&&row.type!=='biz_requirements')return;
 if(row.productId){
  const product=lookup(state,row,'biz_productportfolio',row.productId);
  if(!product)fail('所属产品不存在',400);
  if(!['draft','active','review'].includes(product.status)&&(!existing||existing.productId!==row.productId))fail('已暂停、已归档或已作废的产品不能新增关联业务');
 }
 if(module?.key==='productportfolio'&&state.hr_records.some(r=>r.type===row.type&&r.tenantId===row.tenantId&&r.id!==row.id&&r.code===row.code))fail('产品编码已存在');
 // Product identity cannot drift after downstream records have been created.
 if(existing&&existing.productId!==row.productId&&state.hr_records.some(r=>r.tenantId===row.tenantId&&BUSINESS_MODULES.find(m=>m.type===r.type)?.fields.some(f=>f.kind==='relation'&&f.target===(module?.key||'requirements')&&r[f.key]===row.id)))fail('已有下游记录，不能更换所属产品');
 if(module){
  for(const field of module.fields.filter(f=>f.kind==='relation'&&f.key!=='productId')){
   if(!row[field.key])continue;
   const target=BUSINESS_MODULES.find(m=>m.key===field.target),linked=lookup(state,row,target?.type,row[field.key]);
   if(!linked)fail(`${field.label}不存在`,400);
   if(linked.productId!==row.productId)fail(`${field.label}必须属于同一产品`);
   if(row.requirementId&&linked.requirementId&&linked.requirementId!==row.requirementId)fail(`${field.label}必须属于同一需求`);
  }
  for(const key of ['sourceUrl','prototypeUrl'])if(row[key]){if(key==='prototypeUrl'&&/^\/prototypes\/[a-zA-Z0-9_-]+\.html$/.test(row[key]))continue;let url;try{url=new URL(row[key]);}catch{fail('资料链接须为完整的 HTTP 或 HTTPS 地址',400);}if(!['http:','https:'].includes(url.protocol))fail('资料链接只支持 HTTP 或 HTTPS',400);}
 }
 if(row.type==='biz_productreviews'){
  if([row.ownerId,row.assigneeId].includes(row.reviewerId))fail('评审负责人与提交负责人不能相同');
  const reviewer=state.users.find(u=>u.id===row.reviewerId&&u.tenantId===row.tenantId&&u.enabled);
  if(!reviewer||!businessRules(state,reviewer,row,'approve').length)fail('指定评审负责人需要具有方案评审权限',403);
  const related=[lookup(state,row,'biz_productportfolio',row.productId),lookup(state,row,'biz_requirements',row.requirementId),lookup(state,row,'biz_productdocs',row.prdId),lookup(state,row,'biz_productprototypes',row.prototypeId)];
  // Validate against the proposed assignment, including a newly created review.
  // Its explicit material links grant collaboration reads after this save.
  const assignedState={...state,hr_records:[...state.hr_records.filter(record=>record.id!==row.id),row]};
  if(related.some(record=>!record||!businessRules(assignedState,reviewer,record,'read').length))fail('评审负责人需要具有产品、需求、文档与原型的查看权限',403);
 }
 if(row.type==='biz_producthandoffs'){
  if([row.ownerId,row.assigneeId].includes(row.receiverId))fail('交接人与研发接收人不能相同');
  const receiver=state.users.find(u=>u.id===row.receiverId&&u.tenantId===row.tenantId&&u.enabled);
  const related=[lookup(state,row,'biz_productportfolio',row.productId),lookup(state,row,'biz_requirements',row.requirementId),lookup(state,row,'biz_productreviews',row.reviewId)];
  if(!receiver||!businessRules(state,receiver,row,'update').length||related.some(record=>!record||!businessRules(state,receiver,record,'read').length))fail('研发接收人需要具有交接办理权限及产品、需求、评审的查看权限，可在相关记录中加入协作成员',403);
 }
 if(row.type==='biz_productretrospectives'&&row.followUpDate<row.dueDate)fail('改进跟进日期不能早于复盘日期');
}
function approvedReview(state,row){
 const review=lookup(state,row,'biz_productreviews',row.reviewId);
 if(!review||review.status!=='approved')fail('研发交接需关联已通过的方案评审');
 const {prd,prototype}=reviewMaterials(state,review);
 if(prd.version!==review.prdVersion||prototype.version!==review.prototypeVersion)fail('评审后的方案已变化，请重新评审后交接');
 const req=lookup(state,row,'biz_requirements',row.requirementId);
 if(!req||!['approved','completed'].includes(req.status))fail('产品需求尚未通过评审');
 return review;
}
export function checkProductTransition(state,actor,row,step){
 const key=productModule(row)?.key;if(!key)return;
 if(['withdraw','reject','cancel','return','revise','disable'].includes(step.key))return;
 if(key==='productportfolio'&&step.key==='start')required(row,[['positioning','产品定位'],['metrics','核心衡量指标']]);
 if(['userresearch','competitoranalyses'].includes(key)&&['submit','approve'].includes(step.key)){
  required(row,[['findings','研究发现'],['evidence','事实依据'],['recommendations','产品建议']]);
  if(key==='userresearch'&&!(row.sampleSize>0))fail('请填写有效样本数');
  if(key==='competitoranalyses')requireComparison(row);
 }
 if(key==='productfeedback'&&step.key==='complete'){
  required(row,[['decision','处理结论'],['reason','处理依据']]);
  if(row.decision==='进入需求'&&!row.requirementId)fail('采纳反馈需关联产品需求');
 }
 if(key==='productprototypes'&&['submit','approve'].includes(step.key)&&!row.prototypeUrl&&!row.files?.length)fail('请提供原型链接或原型附件');
 if(key==='productreviews'&&['start','submit','approve'].includes(step.key)){
  const {prd,prototype}=reviewMaterials(state,row);
  if(step.key==='submit'){
   required(row,[['conclusion','评审结论'],['actionItems','遗留事项与处理意见']]);
   row.prdVersion=prd.version;row.prototypeVersion=prototype.version;
  }
  if(step.key==='approve'){
   if(actor.id!==row.reviewerId)fail('只能由指定评审负责人确认',403);
   if(row.prdVersion!==prd.version||row.prototypeVersion!==prototype.version)fail('待评审期间方案已变化，请退回重新评审');
  }
 }
 if(key==='producthandoffs'&&['submit','accept'].includes(step.key)){
  approvedReview(state,row);
  if(step.key==='accept'&&actor.id!==row.receiverId)fail('只能由指定研发接收人确认',403);
 }
 if(key==='productexperiments'&&['submit','approve'].includes(step.key)){
  required(row,[['result','验证结论'],['findings','分析与后续建议']]);
  if(row.result!=='样本不足'){
   if(!(row.sampleSize>0)||typeof row.actualValue!=='number')fail('请填写有效样本数与观测值');
   const reached=row.direction==='越高越好'?row.actualValue>=row.targetValue:row.actualValue<=row.targetValue;
   if((row.result==='达成目标')!==reached)fail('验证结论与观测值、目标值不一致');
  }
 }
 if(key==='productretrospectives'&&['submit','approve'].includes(step.key)){
  if(lookup(state,row,'biz_productexperiments',row.experimentId)?.status!=='completed')fail('请先确认效果验证结论，再办理复盘');
 }
}
export function migrateProduct(store){
 migrateComparisonFields(store);
 if(store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('product-design-v1'))return;
 store.transaction(()=>{
  for(const role of store.load().roles){
   if(!['staff','manager'].includes(role.code||role.id))continue;
   const source=role.policies.biz_requirements;if(!source)continue;
   const policies=structuredClone(role.policies);
   for(const module of BUSINESS_MODULES.filter(m=>m.area==='product'))if(!policies[module.type])policies[module.type]={...source,fields:Object.fromEntries(Object.keys(BUSINESS_FIELDS[module.type]).map(k=>[k,{read:source.fields?.name?.read||'hidden',write:source.fields?.name?.write===true&&module.fields.some(f=>f.key===k&&!f.readonly)}]))};
   if(!policies.biz_requirements.fields.productId)policies.biz_requirements.fields.productId={read:source.fields?.name?.read||'hidden',write:source.fields?.name?.write===true};
   store.put('roles',{...role,policies});
  }
  store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('product-design-v1');
 });
}
