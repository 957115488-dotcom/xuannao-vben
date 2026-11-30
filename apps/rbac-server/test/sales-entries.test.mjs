import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createApp} from '../server.mjs';
import {nextId} from '../snowflake.mjs';
import {hashPassword} from '../store.mjs';
import {BUSINESS_MODULES} from '../business-model.mjs';
import {filterSalesWorklist} from '../sales-rules.mjs';

test('sales worklists filter before paging without leaking hidden balances',()=>{
  const records=[{status:'approved',dueDate:'2020-01-01',amount:100,settlementSummary:{paid:20}},{status:'approved',dueDate:'2020-01-01',amount:100,settlementSummary:{paid:100}},{status:'approved',dueDate:'2020-01-01',amount:100,settlementSummary:'***'},{status:'cancelled',dueDate:'2020-01-01',amount:100,settlementSummary:{paid:0}}];
  assert.deepEqual(filterSalesWorklist(records,{key:'collections'},'overdue'),[records[0]]);
  assert.deepEqual(filterSalesWorklist([{status:'draft'},{status:'pending'},{status:'approved'}],{key:'quotes'},'approval'),[{status:'pending'}]);
  assert.throws(()=>filterSalesWorklist(records,{key:'contracts'},'overdue'),/不匹配/);
});
test('sales entries: catalogue, prices, quote versions, discounts, handoff and invoices',async t=>{
  const database=process.env.RBAC_TEST_SALES_DATABASE;
  if(database){assert.match(database,/^vben_admin_relational_stage\d+$/);process.env.MYSQL_DATABASE=database;process.env.RBAC_SCHEMA='relational';}
  const {server,store}=createApp(database?{}:{dbPath:':memory:'});const initial=store.load();
  const suffix=randomUUID().slice(0,8),baseUser=initial.users.find(u=>u.username==='vben');
  assert(baseUser,'Use a populated isolated stage database for sales acceptance');
  const users=['sales_creator','sales_reviewer','sales_receiver'].map(name=>({...((name==='sales_receiver'&&initial.users.find(u=>u.username==='jack'))||baseUser),id:nextId(),username:name+suffix,realName:name,passwordHash:hashPassword('Sales#2026!')}));
  users.forEach(u=>store.put('users',u));const [owner,reviewer,receiver]=users;
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));if(database){for(const row of store.load().hr_records.filter(r=>!initial.hr_records.some(x=>x.id===r.id)).reverse())store.remove('hr_records',row.id);for(const row of store.load().resources.filter(r=>!initial.resources.some(x=>x.id===r.id)).reverse())store.remove('resources',row.id);users.forEach(u=>store.remove('users',u.id));}store.close();});
  const call=async(path,token,method='GET',body)=>{const response=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,...await response.json()};};
  const tokens=[];for(const user of users){const result=await call('/auth/login',null,'POST',{username:user.username,password:'Sales#2026!'});assert.equal(result.status,200,result.message);tokens.push(result.data.accessToken);}
  const ok=async(path,method='GET',body,token=tokens[0])=>{const result=await call(path,token,method,body);assert.equal(result.status,200,`${path}: ${result.message}`);return result.data;};
  const create=(key,values)=>ok('/business/'+key,'POST',{name:'销售验收 '+key,deptId:owner.deptId,...(BUSINESS_MODULES.find(m=>m.key===key).fields.some(f=>f.key==='assigneeId')?{assigneeId:owner.id}:{}),...values});
  const step=(key,row,action,token=tokens[0],extra={})=>ok(`/business/${key}/${row.id}/transition`,'POST',{version:row.version,action,note:'验收办理',...extra},token);
  let product=await create('salesproducts',{code:'TEST-'+suffix,category:'软件产品',unit:'套',specification:'企业管理软件授权'});
  const priceBody={productId:product.id,amount:1000,taxRate:6,startDate:'2026-01-01',endDate:'2031-12-31',scope:'标准客户'};
  assert.equal((await call('/business/priceplans',tokens[0],'POST',{name:'未启用产品价格',deptId:owner.deptId,...priceBody})).status,409);
  product=await step('salesproducts',product,'enable');
  let price=await create('priceplans',priceBody);price=await step('priceplans',price,'enable');
  assert.equal((await ok('/business/priceplans?status=active')).items.some(r=>r.id===price.id),true);
  const customer={id:nextId(),type:'customer',tenantId:owner.tenantId,ownerId:owner.id,deptId:owner.deptId,name:'销售测试客户',status:'active'};store.put('resources',customer);
  let quote=await create('quotes',{customerId:customer.id,dueDate:'2031-12-31',items:[{name:'授权',quantity:2,price:1000}]});
  assert.equal(quote.revisionNo,1);const revision=await create('quotes',{customerId:customer.id,previousQuoteId:quote.id,dueDate:'2031-12-31',items:[{name:'授权',quantity:2,price:900}]});
  assert.equal(revision.seriesId,quote.seriesId);assert.equal(revision.revisionNo,2);assert.equal((await ok('/business/quotes/'+quote.id)).amount,2000);
  quote=await step('quotes',quote,'submit');assert.equal((await call(`/business/quotes/${quote.id}/transition`,tokens[0],'POST',{version:quote.version,action:'approve'})).status,403);
  const pending=await ok('/business/quotes?salesView=approval');assert(pending.items.every(r=>r.status==='pending'));assert(pending.items.some(r=>r.id===quote.id));
  quote=await step('quotes',quote,'approve',tokens[1]);
  let discount=await create('discountrequests',{quoteId:quote.id,requestedAmount:1800,reason:'批量购买优惠',dueDate:'2031-12-31'});
  discount=await step('discountrequests',discount,'submit');discount=await step('discountrequests',discount,'approve',tokens[1]);assert.equal(discount.status,'approved');
  const contract={id:nextId(),type:'biz_contracts',tenantId:owner.tenantId,ownerId:owner.id,deptId:owner.deptId,assigneeId:owner.id,name:'测试生效合同',customerId:customer.id,amount:2000,status:'effective',version:1,files:[],memberIds:[receiver.id]};store.put('hr_records',contract);
  const project={id:nextId(),type:'project',tenantId:owner.tenantId,ownerId:owner.id,deptId:owner.deptId,name:'测试合同项目',projectManagerId:receiver.id,contractId:contract.id,customerId:customer.id,status:'active'};store.put('resources',project);
  let handoff=await create('saleshandoffs',{contractId:contract.id,projectId:project.id,receiverId:receiver.id,dueDate:'2031-01-01',scope:'授权与部署',commitments:'按合同验收',risks:'部署前备份'});
  handoff=await step('saleshandoffs',handoff,'submit');assert.equal((await call(`/business/saleshandoffs/${handoff.id}/transition`,tokens[1],'POST',{version:handoff.version,action:'accept'})).status,403);
  handoff=await step('saleshandoffs',handoff,'accept',tokens[2]);assert.equal(handoff.status,'completed');
  let invoice=await create('invoices',{contractId:contract.id,counterparty:'测试客户',taxId:'TEST-TAX',amount:1000,category:'增值税普通发票'});
  invoice=await step('invoices',invoice,'submit');assert((await ok('/business/invoices?salesView=approval')).items.some(r=>r.id===invoice.id));
  invoice=await step('invoices',invoice,'approve',tokens[1]);invoice=await step('invoices',invoice,'issue',tokens[1],{reference:'TEST-INVOICE-'+suffix});assert.equal(invoice.status,'completed');
  assert.equal((await ok('/business/invoices?salesView=invoicing')).items.some(r=>r.id===invoice.id),false);
  for(const [key,id] of [['salesproducts',product.id],['priceplans',price.id],['discountrequests',discount.id],['saleshandoffs',handoff.id]])assert.equal((await ok(`/business/${key}/${id}`)).id,id);
});
