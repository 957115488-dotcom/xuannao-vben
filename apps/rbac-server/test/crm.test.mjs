import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createApp} from '../server.mjs';
import {nextId} from '../snowflake.mjs';
import {hashPassword} from '../store.mjs';
import {openMysqlStore} from '../mysql/store.mjs';
import {databaseConfig} from '../database-config.mjs';
import {applyCustomerPoolRecovery, monthAfter} from '../customer-recovery.mjs';

test('CRM: ownership, lead conversion, activity results, customer care and approved monthly targets',async t=>{
 const database=process.env.RBAC_TEST_CRM_DATABASE;
 if(database){assert.match(database,/^vben_admin_relational_stage\d+$/);process.env.MYSQL_DATABASE=database;process.env.RBAC_SCHEMA='relational';}
 const {server,store}=createApp(database?{}:{dbPath:':memory:'});
 const initial=store.load();
 assert(initial.users.some(u=>u.username==='vben')&&initial.users.some(u=>u.username==='jack'),'CRM acceptance requires a populated, isolated stage database');
 const suffix=randomUUID().slice(0,8);
 const rootUser={...initial.users.find(u=>u.username==='vben'),id:nextId(),username:'crm_root_'+suffix,passwordHash:hashPassword('Vben#2026!')};
 const staff={...initial.users.find(u=>u.username==='jack'),id:nextId(),username:'crm_staff_'+suffix,passwordHash:hashPassword('Vben#2026!')};
 store.put('users',rootUser);store.put('users',staff);
 const reviewer={...rootUser,id:nextId(),username:'crm_'+randomUUID().slice(0,8),realName:'CRM 验收复核人',passwordHash:hashPassword('Review#2026!')};
 store.put('users',reviewer);
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  if(database){
   const before=new Set(initial.hr_records.map(r=>r.id));
   for(const r of store.load().hr_records.filter(r=>!before.has(r.id)).reverse())store.remove('hr_records',r.id);
   const resourceIds=new Set(initial.resources.map(r=>r.id));
   for(const r of store.load().resources.filter(r=>!resourceIds.has(r.id)))store.remove('resources',r.id);
   for(const u of [reviewer,rootUser,staff])store.remove('users',u.id);
  }
  store.close();
 });
 const base=`http://127.0.0.1:${server.address().port}/api`;
 async function call(path,token,method='GET',body){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,...await r.json()};}
 const login=async(username,password='Vben#2026!')=>{const r=await call('/auth/login',null,'POST',{username,password});assert.equal(r.status,200,r.message);return r.data.accessToken;};
 const root=await login(rootUser.username),jack=await login(staff.username),review=await login(reviewer.username,'Review#2026!');
 const ok=async(path,token=root,method='GET',body)=>{const r=await call(path,token,method,body);assert.equal(r.status,200,`${path}: ${r.message}`);return r.data;};
 const create=async(key,values={},token=root)=>ok('/business/'+key,token,'POST',{name:'CRM 验收 '+key,deptId:rootUser.deptId,assigneeId:rootUser.id,files:[],memberIds:[],requestId:randomUUID(),...values});
 const change=async(key,row,action,token=root)=>ok(`/business/${key}/${row.id}/transition`,token,'POST',{version:row.version,action,note:'CRM 流程验收'});
 let customer=await ok('/rbac/resources',root,'POST',{type:'customer',name:'CRM 客户 '+randomUUID(),ownerId:rootUser.id,deptId:rootUser.deptId,status:'active',customerPhase:'潜在客户',region:'华东',nextReviewDate:'2031-01-01',contacts:[{name:'张经理',position:'采购总监',role:'决策人',phone:'13800138000',email:'crm@example.test'}]});
 customer=await ok('/rbac/resources/'+customer.id);
 await t.test('public pool claim is conflict-safe; contacts and ownership enforce scope',async()=>{
  assert.equal((await call('/rbac/resources/'+customer.id,root,'PUT',{ownerId:staff.id})).status,400);
  await ok(`/crm/customers/${customer.id}/release`,root,'POST',{revision:0,reason:'暂未开发，释放公海'});
  await ok('/rbac/resources/'+customer.id,root,'PUT',{region:'华东地区'});
  const preserved=await ok(`/crm/customers/${customer.id}/ownership`);
  assert.equal(preserved.revision,1);assert.equal(preserved.pool,'公海');assert.equal(preserved.history.length,1);
  const pool=await ok('/crm/customers?view=pool&q='+encodeURIComponent(customer.name),jack);
  assert.equal(pool.total,1);assert.equal(pool.items[0].canClaim,true);assert.equal(pool.items[0].contacts,undefined);
  assert.equal((await call('/business/opportunities',root,'POST',{name:'未领取客户商机',deptId:rootUser.deptId,assigneeId:rootUser.id,customerId:customer.id,amount:100,dueDate:'2031-01-01',priority:'普通',stage:'需求确认'})).status,409);
  assert.equal((await call('/rbac/resources/'+customer.id,jack)).status,404);
  const results=await Promise.all([call(`/crm/customers/${customer.id}/claim`,jack,'POST',{revision:1,reason:'安排客户开发'}),call(`/crm/customers/${customer.id}/claim`,root,'POST',{revision:1,reason:'并发领取'})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const ownership=await ok(`/crm/customers/${customer.id}/ownership`);
  await ok(`/crm/customers/${customer.id}/assign`,root,'POST',{revision:ownership.revision,ownerId:reviewer.id,reason:'交接客户资料'});
  const after=await ok(`/crm/customers/${customer.id}/ownership`);assert.equal(after.history.length,3);assert.equal(after.owner,reviewer.realName);
  assert.equal((await call(`/crm/customers/${customer.id}/assign`,jack,'POST',{revision:after.revision,ownerId:rootUser.id,reason:'越权转交'})).status,404);
  const directory=await ok('/crm/customers?view=contacts&q='+encodeURIComponent(customer.name));assert.equal(directory.items[0].position,'采购总监');
  assert.equal((await ok('/crm/customers?view=contacts&q='+encodeURIComponent(customer.name),jack)).total,0);
 });
 let lead,converted,activity;
 await t.test('pool categories filter before paging; assignment discovery does not expose private customer data',async()=>{
  const prefix='公海分类验收 '+randomUUID();
  for(const [index,phase,level] of [[1,'潜在客户','一般客户'],[2,'合作客户','一般客户'],[3,'潜在客户','重点客户'],[4,'合作客户','战略客户'],[5,'潜在客户','一般客户']]) {
   const record=await ok('/rbac/resources',root,'POST',{type:'customer',name:prefix+index,ownerId:rootUser.id,deptId:rootUser.deptId,status:'active',customerPhase:phase,customerLevel:level,contacts:[{name:'保密联系人'}]});
   if(index!==5) await ok(`/crm/customers/${record.id}/release`,root,'POST',{revision:0,reason:'公海分类验收'});
  }
  const query=encodeURIComponent(prefix);
  for(const [category,total] of [['general',1],['won',2],['quality',2]]) {
   const result=await ok(`/crm/customers?view=pool&poolCategory=${category}&q=${query}&size=1&page=1`);
   assert.equal(result.total,total);assert.equal(result.items.length,1);assert.equal(result.items[0].contacts,undefined);
  }
  const second=await ok(`/crm/customers?view=pool&poolCategory=won&q=${query}&size=1&page=2`);
  assert.equal(second.total,2);assert.equal(second.items.length,1);
  assert.equal((await call('/crm/customers?view=pool&poolCategory=unknown',root)).status,400);
  const claimable=await ok(`/crm/customers?view=assignments&q=${query}`,jack);
  assert.equal(claimable.total,4);
  assert(claimable.items.every(row=>row.canClaim&&!row.canOpen&&!row.contacts&&!row.owner&&!row.targets));
 });
 await t.test('conversion creates one linked opportunity and rolls back invalid attempts',async()=>{
  lead=await create('leads',{companyName:customer.name,contactName:'张经理',source:'网站咨询',need:'企业项目交付系统',amount:200000,dueDate:'2031-02-01',nextFollowUpDate:'2031-01-01',priority:'重要'});
  const before=store.load().hr_records.length;
  assert.equal((await call(`/crm/leads/${lead.id}/convert`,root,'POST',{version:lead.version,customerId:'nonexistent'})).status,403);
  assert.equal(store.load().hr_records.length,before);
  assert.equal((await call(`/crm/leads/${lead.id}/convert`,root,'POST',{version:lead.version,newCustomer:true})).status,409);
  converted=await ok(`/crm/leads/${lead.id}/convert`,root,'POST',{version:lead.version,customerId:customer.id});
  assert.equal(store.load().hr_records.length,before+1);
  assert.deepEqual(await ok(`/crm/leads/${lead.id}/convert`,root,'POST',{version:lead.version,customerId:customer.id}),converted);
  assert.equal((await ok(`/business/leads/${lead.id}`)).status,'converted');
  const opportunity=await ok(`/business/opportunities/${converted.opportunityId}`);assert.equal(opportunity.customerId,customer.id);assert.equal(opportunity.leadId,lead.id);assert.equal(opportunity.amount,200000);
  const ownership=await ok(`/crm/customers/${customer.id}/ownership`);
  assert.equal((await call(`/crm/customers/${customer.id}/release`,root,'POST',{revision:ownership.revision,reason:'不应释放'})).status,409);
 });
 await t.test('activity requires an outcome and updates its opportunity follow-up atomically',async()=>{
  activity=await create('salesactivities',{customerId:customer.id,opportunityId:converted.opportunityId,activityType:'客户拜访',contactName:'张经理',dueDate:'2031-01-02',objective:'确认项目范围'});
  activity=await change('salesactivities',activity,'start');
  assert.equal((await call(`/business/salesactivities/${activity.id}/transition`,root,'POST',{version:activity.version,action:'complete',note:'未填结果'})).status,409);
  activity=await ok(`/business/salesactivities/${activity.id}`,root,'PUT',{version:activity.version,outcome:'明确交付范围与预算',nextAction:'提交实施方案',nextFollowUpDate:'2031-01-05',actualHours:2});
  activity=await change('salesactivities',activity,'complete');assert.equal(activity.status,'completed');assert.ok(activity.completedAt);
  const opportunity=await ok(`/business/opportunities/${converted.opportunityId}`);assert.equal(opportunity.nextFollowUpDate,'2031-01-05');assert.match(opportunity.followups.at(-1).content,/提交实施方案/);
  if(database){const other=openMysqlStore({...databaseConfig().mysql,database,layout:'relational'});try{assert.equal(other.load().hr_records.find(r=>r.id===activity.id).outcome,'明确交付范围与预算');assert.equal(other.load().resources.find(r=>r.id===customer.id).contacts[0].position,'采购总监');}finally{other.close();}}
 });
 await t.test('customer care is resolved and reviewed by another person',async()=>{
  let care=await create('customercare',{customerId:customer.id,category:'满意度回访',priority:'普通',contactName:'张经理',dueDate:'2031-01-10',request:'确认交付服务质量'});
  care=await change('customercare',care,'start');
  assert.equal((await call(`/business/customercare/${care.id}/transition`,root,'POST',{version:care.version,action:'submit',note:'缺少结果'})).status,409);
  care=await ok(`/business/customercare/${care.id}`,root,'PUT',{version:care.version,resolution:'客户确认服务满意',satisfaction:'满意'});
  care=await change('customercare',care,'submit');
  assert.equal((await call(`/business/customercare/${care.id}/transition`,root,'POST',{version:care.version,action:'approve',note:'自己审批'})).status,403);
  care=await change('customercare',care,'approve',review);assert.equal(care.status,'completed');
 });
 await t.test('monthly targets are unique, approved, and included in authorized aggregates',async()=>{
  const period='2039-11';
  let goal=await create('salestargets',{period,targetAmount:500000,visitTarget:12});
  const duplicate=await call('/business/salestargets',root,'POST',{name:'重复目标',deptId:rootUser.deptId,assigneeId:rootUser.id,period,targetAmount:1,visitTarget:1});assert.equal(duplicate.status,409);
  assert.equal((await ok(`/crm/sales-summary?period=${period}&assigneeId=${rootUser.id}`)).summary.target,0);
  goal=await change('salestargets',goal,'submit');goal=await change('salestargets',goal,'approve',review);
  const summary=await ok(`/crm/sales-summary?period=${period}&assigneeId=${rootUser.id}`);assert.equal(summary.summary.target,500000);assert.equal(summary.summary.visitTarget,12);
  assert.equal((await ok(`/crm/sales-summary?period=${period}&assigneeId=${rootUser.id}`,jack)).summary.target,0);
  goal=await change('salestargets',goal,'revise',review);assert.equal(goal.status,'draft');
 });
 await t.test('intake enters public pool, claim exposes customer archive, actual follow-up renews recovery',async()=>{
  const name='公海录入验收 '+randomUUID();
  const body={name,contacts:[{name:'客户采购',phone:'13800138001'}],customerSource:'电销录入'};
  assert.equal((await call('/crm/customers/intake',root,'POST',{...body,ownerId:staff.id})).status,400);
  assert.equal((await call('/crm/customers/intake',jack,'POST',body)).status,403);
  const intake=await ok('/crm/customers/intake',root,'POST',body);
  assert.equal((await call('/crm/customers/intake',root,'POST',body)).status,409);
  const query=encodeURIComponent(name);
  const publicRows=await ok(`/crm/customers?view=pool&poolCategory=general&q=${query}`,jack);
  assert.equal(publicRows.total,1);assert.equal(publicRows.items[0].contacts,undefined);
  const archive=await ok(`/rbac/resources?type=customer&customerScope=assigned&q=${query}`);
  assert(!archive.items.some(row=>row.id===intake.id));
  await ok(`/crm/customers/${intake.id}/claim`,jack,'POST',{revision:0,reason:'开展客户跟进'});
  assert.equal((await ok('/rbac/resources/'+intake.id,jack)).contacts,undefined);
  assert.equal((await ok('/rbac/resources/'+intake.id)).contacts[0].name,'客户采购');
  assert.equal((await ok(`/crm/customers?view=pool&q=${query}`,jack)).total,0);
  const owned=await ok(`/crm/customers/${intake.id}/ownership`);
  assert.equal(owned.recovery.recycleAt,monthAfter(owned.recovery.claimedAt));
  let follow=await create('salesactivities',{customerId:intake.id,activityType:'电话沟通',contactName:'客户采购',dueDate:'2031-01-02',objective:'确认需求'});
  follow=await change('salesactivities',follow,'start');
  follow=await ok(`/business/salesactivities/${follow.id}`,root,'PUT',{version:follow.version,outcome:'已沟通采购计划',nextAction:'准备方案',nextFollowUpDate:'2031-02-01',actualHours:1});
  follow=await change('salesactivities',follow,'complete');
  const updated=await ok(`/crm/customers/${intake.id}/ownership`);
  assert.equal(updated.recovery.lastFollowUpAt,follow.completedAt);
  assert.equal(updated.recovery.recycleAt,monthAfter(follow.completedAt));
  const opportunity=await create('opportunities',{customerId:intake.id,amount:100,dueDate:'2031-01-01',priority:'普通',stage:'需求确认'});
  let unfinished=await create('salesactivities',{customerId:intake.id,activityType:'电话沟通',contactName:'客户采购',dueDate:'2031-01-02',objective:'确认报价'});
  unfinished=await change('salesactivities',unfinished,'start');
  unfinished=await ok(`/business/salesactivities/${unfinished.id}`,root,'PUT',{version:unfinished.version,outcome:'报价沟通',nextAction:'等待答复',nextFollowUpDate:'2031-02-01',actualHours:1});
  // Isolated test store only: advance the scanner, without changing the machine clock.
  const before=store.load().resources.find(row=>row.id===intake.id);
  const scopedStore={...store,load:()=>{const current=store.load();return {...current,resources:current.resources.filter(row=>row.id===intake.id)};}};
  assert.equal(applyCustomerPoolRecovery(scopedStore,Date.parse(updated.recovery.recycleAt)),1);
  const after=store.load().resources.find(row=>row.id===intake.id);
  assert.equal(after.customerPool,'公海');assert.equal(after.customerRevision,before.customerRevision+1);
  assert.equal(after.customerAssignments.at(-1).action,'超期自动回收');
  assert.equal((await ok(`/crm/customers?view=pool&q=${query}`,jack)).total,1);
  const blocked=await call(`/business/salesactivities/${unfinished.id}/transition`,root,'POST',{version:unfinished.version,action:'complete',note:'过期跟进'});
  assert.equal(blocked.status,409);assert.match(blocked.message,/公海/);
  const blockedOpportunity=await call(`/business/opportunities/${opportunity.id}/followups`,root,'POST',{version:opportunity.version,contact:'客户采购',content:'过期跟进',nextFollowUpDate:'2031-02-01'});
  assert.equal(blockedOpportunity.status,409);assert.match(blockedOpportunity.message,/公海/);
  await ok(`/crm/customers/${intake.id}/claim`,root,'POST',{revision:after.customerRevision,reason:'新的销售接手'});
 });

});
