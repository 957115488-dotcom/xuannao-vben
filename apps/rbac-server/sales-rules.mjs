import { BUSINESS_MODULES, BUSINESS_FIELDS, businessRules, fieldModes } from './business-model.mjs';
import {projectResource} from './engine.mjs';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const get=(state,row,type,id)=>state.hr_records.find(r=>r.type===type&&r.id===id&&r.tenantId===row.tenantId);
export function prepareSalesRecord(state,actor,row,existing) {
  if(row.type==='biz_quotes') {
    if(existing && (row.previousQuoteId||'')!==(existing.previousQuoteId||''))fail(409,'保存后不能更换报价版本来源');
    if(existing && state.hr_records.some(r=>r.type==='biz_quotes'&&r.tenantId===row.tenantId&&r.id!==row.id&&(r.seriesId||r.id)===(row.seriesId||row.id)&&r.customerId!==row.customerId))fail(409,'同一报价系列不能更换客户');
    if(!existing) {
      const previous=row.previousQuoteId&&get(state,row,'biz_quotes',row.previousQuoteId);
      if(row.previousQuoteId&&!previous)fail(400,'上一版报价不存在');
      if(previous) {
        const modes=fieldModes(businessRules(state,actor,previous,'read'),previous.type);
        if(!['customerId','items'].every(k=>modes[k]==='full'))fail(403,'无权读取上一版的客户及报价明细');
        if(previous.customerId!==row.customerId)fail(400,'同一报价系列不能更换客户');
      }
      row.seriesId=previous?.seriesId||previous?.id||row.id;
      row.revisionNo=1+Math.max(0,...state.hr_records.filter(r=>r.type==='biz_quotes'&&r.tenantId===row.tenantId&&(r.seriesId||r.id)===row.seriesId).map(r=>r.revisionNo||1));
    }
  }
  if(row.type==='biz_salesproducts'&&state.hr_records.some(r=>r.type===row.type&&r.tenantId===row.tenantId&&r.id!==row.id&&r.code===row.code))fail(409,'产品编码已存在');
  if(row.type==='biz_priceplans') {
    if(row.startDate>row.endDate)fail(400,'失效日期不能早于生效日期');
    const product=get(state,row,'biz_salesproducts',row.productId);
    if(!product||product.status!=='active')fail(409,'请选择已启用的产品或服务');
  }
  if(row.type==='biz_discountrequests') {
    const quote=get(state,row,'biz_quotes',row.quoteId);
    if(!quote||['cancelled','completed'].includes(quote.status))fail(409,'请选择未取消、未成交的报价');
    if(fieldModes(businessRules(state,actor,quote,'read'),quote.type).amount!=='full')fail(403,'无权读取原报价金额');
    if(!(row.requestedAmount>0&&row.requestedAmount<quote.amount))fail(400,'申请总价应大于零且低于原报价');
  }
  if(row.type==='biz_saleshandoffs') {
    const contract=get(state,row,'biz_contracts',row.contractId);
    if(!contract||!['effective','completed'].includes(contract.status))fail(409,'交接必须关联已生效的销售合同');
    const project=state.resources.find(p=>p.id===row.projectId&&p.type==='project'&&p.tenantId===row.tenantId);
    if(!project||project.contractId!==contract.id)fail(400,'交付项目必须属于所选合同');
    if(row.receiverId===row.ownerId||row.receiverId===row.assigneeId)fail(400,'交接人与接收人不能相同');
    const receiver=state.users.find(user=>user.id===row.receiverId&&user.tenantId===row.tenantId&&user.enabled);
    if(!receiver||!businessRules(state,receiver,contract,'read').length||!projectResource(state,receiver,project))fail(403,'接收人需具有关联合同及项目的查看权限，请先授权或指派项目负责人');
  }
}
export function checkSalesTransition(state,actor,row,step) {
  if(row.type==='biz_saleshandoffs'&&['accept','return'].includes(step.key)&&row.receiverId!==actor.id)fail(403,'只能由指定接收人确认交接');
  if(['biz_priceplans','biz_discountrequests','biz_saleshandoffs'].includes(row.type)&&!['cancel','withdraw','reject','return','disable','revise'].includes(step.key))prepareSalesRecord(state,actor,row,row);
}
// Operates on permission-projected rows, before pagination and export.
export function filterSalesWorklist(rows,module,view) {
  if(!view)return rows;
  const allowed={approval:['quotes','contracts','invoices','discountrequests'],signing:['contracts'],fulfilment:['contracts'],invoicing:['invoices'],invoiceprogress:['invoices'],ledger:['collections'],overdue:['collections'],versions:['quotes']};
  if(!allowed[view]?.includes(module.key))fail(400,'业务入口与单据类型不匹配');
  const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  return rows.filter(row=>{
    if(view==='approval')return row.status==='pending';
    if(view==='signing')return ['approved','signed'].includes(row.status);
    if(view==='fulfilment')return ['effective','completed','terminated'].includes(row.status);
    if(view==='invoicing')return row.status==='approved';
    if(view==='invoiceprogress')return row.status!=='draft'&&row.status!=='cancelled';
    if(view==='ledger')return row.status!=='cancelled'&&typeof row.settlementSummary?.paid==='number';
    if(view==='overdue')return row.status!=='cancelled'&&row.dueDate&&row.dueDate!=='***'&&row.dueDate<today&&typeof row.amount==='number'&&typeof row.settlementSummary?.paid==='number'&&row.amount>row.settlementSummary.paid;
    return true;
  });
}
export function migrateSales(store) {
  if(store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('sales-entries-v1'))return;
  store.transaction(()=>{
    for(const role of store.load().roles) {
      if(!['staff','manager'].includes(role.code||role.id))continue;
      const policies={...role.policies};
      for(const key of ['salesproducts','priceplans','discountrequests','saleshandoffs']) {
        const module=BUSINESS_MODULES.find(m=>m.key===key);
        if(policies[module.type])continue;
        const source=policies.biz_quotes;if(!source)continue;
        policies[module.type]={...source,fields:Object.fromEntries(Object.keys(BUSINESS_FIELDS[module.type]).map(k=>[k,{read:source.fields?.name?.read||'hidden',write:source.fields?.name?.write===true&&module.fields.some(f=>f.key===k&&!f.readonly)}]))};
      }
      if(policies.biz_quotes) {
        const p=policies.biz_quotes;policies.biz_quotes={...p,fields:{...p.fields}};
        for(const key of ['previousQuoteId','seriesId','revisionNo'])if(!policies.biz_quotes.fields[key])policies.biz_quotes.fields[key]={read:p.fields?.name?.read||'hidden',write:key==='previousQuoteId'&&p.fields?.name?.write===true};
      }
      store.put('roles',{...role,policies});
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('sales-entries-v1');
  });
}
