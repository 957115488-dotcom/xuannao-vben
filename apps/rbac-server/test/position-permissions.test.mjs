import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPositionPermissions, positionPolicy } from '../position-permissions.mjs';
import { projectOa } from '../oa.mjs';
import { authorizedMenus } from '../menus.mjs';
import { rulesFor, projectResource } from '../engine.mjs';
import { businessRules, fieldModes } from '../business-model.mjs';
import { financeAllowed } from '../finance-model.mjs';
import { officeOperator, validateOfficeRecord } from '../office-rules.mjs';
import { validateProduct } from '../product-rules.mjs';

function fixture() {
  const tenantId = 'company';
  let seq = 0;
  const id = () => String(++seq);
  const codes = ['super','staff','manager',`${tenantId}:oa-hr`,'staffing-recruiter',...['finance-clerk','finance-reviewer','finance-cashier','finance-accountant','business-finance'].map(c=>`${c}-${tenantId}`)];
  const roles = codes.map(code => ({ id:id(), code, name:code, enabled:true, tenantId, system:code==='super', policies:{} }));
  const depts = ['研发中心','前端组','测试组','产品设计组','信息技术部','项目交付中心','销售中心','客户成功部','市场品牌部','运营中心','供应链中心','行政支持部','法务合规部','总经理办公室','人力资源中心','财务中心'].map(name=>({id:id(),name,parentId:null,tenantId}));
  depts.find(d=>d.name==='前端组').parentId = depts[0].id;
  const users = depts.flatMap(d => [true,false].map(head=>({id:id(), username:`${d.name}-${head?'head':'member'}`, realName:d.name, deptId:d.id, tenantId, enabled:true, roleIds:[roles.find(r=>r.code==='staff').id, ...(head?[roles.find(r=>r.code==='manager').id]:[]), ...(d.name==='财务中心'?[roles.find(r=>r.code==='finance-clerk-company').id]:[])]})));
  const employees = users.map(u=>({id:id(),ownerId:u.id,tenantId,position:'业务人员'}));
  const state = {users,roles,depts,employees,resources:[],grants:[],hr_records:[]};
  const plan = buildPositionPermissions(state, tenantId, id);
  state.roles = [...roles.filter(r=>!plan.roles.some(p=>p.id===r.id)),...plan.roles];
  for (const a of plan.assignments) state.users.find(u=>u.id===a.id).roleIds=a.roleIds;
  const user=(dept,head=false)=>users.find(u=>u.username===`${dept}-${head?'head':'member'}`);
  const row=(type,owner)=>({id:'row',type,tenantId,ownerId:owner.id,deptId:owner.deptId});
  return {state,plan,user,row};
}
const flatten = routes => routes.flatMap(r=>[r,...flatten(r.children||[])]);
test('published product overview supplies market/customer-success forms without exposing drafts or files',()=>{
 const {state,user,row}=fixture(),owner=user('产品设计组');
 for(const dept of ['市场品牌部','客户成功部']){
  const actor=user(dept),product={...row('biz_productportfolio',owner),status:'active'};
  const rules=businessRules(state,actor,product,'read');assert(rules.length);
  assert.equal(fieldModes(rules,product.type).files,'hidden');
  assert.equal(businessRules(state,actor,{...product,status:'draft'},'read').length,0);
 }
});
test('project/product collaboration isolates other customers and cannot be acquired by submitting feedback',()=>{
 const {state,user,row}=fixture(),dev=user('前端组'),pm=user('产品设计组'),delivery=user('项目交付中心');
 const product={...row('biz_productportfolio',pm),id:'product',status:'active',memberIds:[dev.id]};
 state.hr_records.push(product,{...row('biz_tasks',pm),id:'task',projectId:'project-a',assigneeId:dev.id});
 state.resources.push({...row('project',delivery),id:'project-a'},{...row('project',delivery),id:'project-b'});
 assert(businessRules(state,dev,{...row('biz_acceptances',delivery),id:'a',projectId:'project-a'},'read').length);
 assert.equal(businessRules(state,dev,{...row('biz_acceptances',delivery),id:'b',projectId:'project-b',productId:'product'},'read').length,0);
 assert(businessRules(state,dev,{...row('biz_productdocs',pm),id:'doc',productId:'product',status:'draft'},'read').length);
 const cs=user('客户成功部');state.hr_records.push({...row('biz_productfeedback',cs),id:'feedback',productId:'product'});
 assert.equal(fieldModes(businessRules(state,cs,product,'read'),product.type).files,'hidden');
 assert.equal(businessRules(state,cs,{...row('biz_productdocs',pm),id:'secret',productId:'product'},'read').length,0);
});
test('assigned reviews work across departments but do not confer broad approvals or self-review',()=>{
 const {state,user,row}=fixture(),dev=user('前端组'),qa=user('测试组'),pm=user('产品设计组');
 const review={...row('biz_productreviews',pm),reviewerId:dev.id,status:'pending'};
 assert(businessRules(state,dev,review,'approve').length);
 assert.equal(businessRules(state,qa,review,'approve').length,0);
 const code={...row('biz_codereviews',qa),memberIds:[dev.id],status:'pending'};
 assert(businessRules(state,dev,code,'approve').length);
 assert.equal(businessRules(state,dev,{...code,ownerId:dev.id},'approve').length,0);
 assert.equal(businessRules(state,dev,{...row('biz_releases',qa),memberIds:[dev.id]},'approve').length,0);
});
test('environment overview is separate from production configuration and operations can see shared inventory',()=>{
 const {state,user,row}=fixture(),ops=user('信息技术部'),qa=user('测试组');
 const environment={...row('biz_environments',user('信息技术部',true)),category:'测试',status:'active'};
 const visible=businessRules(state,qa,environment,'read');assert(visible.length);assert.equal(fieldModes(visible,environment.type).configuration,'hidden');
 assert.equal(businessRules(state,qa,{...environment,category:'生产'},'read').length,0);
 assert(businessRules(state,ops,{...environment,category:'生产'},'read').length);
 assert.equal(businessRules(state,qa,environment,'update').length,0);
});

test('new cross-department reviewers can read exactly the assigned review materials',()=>{
 const {state,user,row}=fixture(),pm=user('产品设计组'),dev=user('前端组'),qa=user('测试组');
 const product={...row('biz_productportfolio',pm),id:'product',status:'active'};
 const requirement={...row('biz_requirements',pm),id:'requirement',productId:product.id,status:'approved'};
 const prd={...row('biz_productdocs',pm),id:'prd',productId:product.id,requirementId:requirement.id,status:'approved'};
 const prototype={...row('biz_productprototypes',pm),id:'prototype',productId:product.id,requirementId:requirement.id,status:'approved'};
 state.hr_records.push(product,requirement,prd,prototype);
 const review={...row('biz_productreviews',pm),id:'review',productId:product.id,requirementId:requirement.id,prdId:prd.id,prototypeId:prototype.id,reviewerId:dev.id,status:'pending'};
 assert.doesNotThrow(()=>validateProduct(state,pm,review));
 const saved={...state,hr_records:[...state.hr_records,review]};
 for(const material of [requirement,prd,prototype])assert(businessRules(saved,dev,material,'read').length);
 assert.equal(businessRules(saved,qa,prd,'read').length,0);
 assert.equal(businessRules(saved,dev,{...prd,id:'unlinked-sibling-prd',status:'draft'},'read').length,0);
 assert.equal(businessRules(saved,dev,{...prd,id:'unrelated-prd',requirementId:'other-requirement'},'read').length,0);
 const reassigned={...state,hr_records:[...state.hr_records,{...review,reviewerId:qa.id}]};
 assert.equal(businessRules(reassigned,dev,prd,'read').length,0);
});
test('contract visibility follows the assigned project, not a company-wide customer grant',()=>{
 const {state,user,row}=fixture(),delivery=user('项目交付中心'),sales=user('销售中心');
 state.resources.push({...row('project',sales),id:'project',projectManagerId:delivery.id,contractId:'contract',customerId:'customer'});
 state.resources.push({...row('customer',sales),id:'customer'});
 const contract={...row('biz_contracts',sales),id:'contract',status:'effective',customerId:'customer'};
 state.hr_records.push(contract);
 assert(businessRules(state,delivery,contract,'read').length);
 assert.equal(businessRules(state,delivery,{...contract,id:'other',customerId:'other-customer'},'read').length,0);
 assert.equal(businessRules(state,delivery,{...contract,id:'same-customer-other-contract'},'read').length,0);
 assert.equal(businessRules(state,delivery,contract,'update').length,0);
});
test('financial source evidence is readable, drafts unrelated to a financial source remain hidden',()=>{
 const {state,user,row}=fixture(),finance=user('财务中心'),buyer=user('供应链中心');
 const purchase={...row('biz_purchases',buyer),id:'purchase',status:'approved'};
 assert(businessRules(state,finance,purchase,'read').length);
 assert.equal(businessRules(state,finance,{...purchase,status:'draft'},'read').length,0);
 assert.equal(businessRules(state,finance,purchase,'update').length,0);
});
test('ordinary staff see only effective published documents, office operators retain historical access',()=>{
 const {state,user,row}=fixture(),staff=user('前端组'),office=user('行政支持部');
 const doc={...row('biz_officedocuments',office),status:'published',startDate:'2020-01-01'};
 assert(businessRules(state,staff,doc,'read').length);
 for(const override of [{status:'draft'},{startDate:'2099-01-01'},{endDate:'2020-01-02'}])assert.equal(businessRules(state,staff,{...doc,...override},'read').length,0);
 assert(businessRules(state,office,{...doc,legacyResourceId:'legacy'},'read').length);
});
test('published/source scopes remain read-only even on assigned records or malformed action policies',()=>{
 const {state,user,row}=fixture(),actor=user('测试组');
 state.roles.push({id:'bad-read-policy',tenantId:actor.tenantId,enabled:true,policies:{biz_environments:positionPolicy('biz_environments','published',['read','update'])}});actor.roleIds.push('bad-read-policy');
 assert.equal(businessRules(state,actor,{...row('biz_environments',actor),assigneeId:actor.id,category:'测试',status:'active'},'update').length,0);
});

test('HR can receive offered candidates without exposing salary bands to ordinary staff',()=>{
 const {state,user,row}=fixture(),hr=user('人力资源中心'),dev=user('前端组');
 const offered={...row('oa_recruitment',user('销售中心')),status:'offered'};
 assert(rulesFor(state,hr,offered,'read').length);
 assert(rulesFor(state,hr,offered,'update').length);
 assert(rulesFor(state,hr,row('oa_employee',hr),'create').length);
 assert(rulesFor(state,hr,row('oa_contract',hr),'create').length);
 assert.equal(rulesFor(state,dev,offered,'update').length,0);
 const policies=rulesFor(state,dev,row('oa_job_grade',hr),'read');
 assert(policies.length);
 assert(policies.every(p=>p.fields.salaryBand?.read==='hidden'));
});
test('every post receives employee self-service plus a job role; repeated planning keeps role IDs',()=>{
  const {state,plan}=fixture();
  assert(plan.assignments.every(a=>a.codes.includes('staff')&&a.codes.some(c=>!['staff','manager'].includes(c))));
  const second=buildPositionPermissions(state,'company',()=>{throw new Error('Existing role should be reused')});
  assert.deepEqual(second.assignments,plan.assignments);
});
test('developer can edit own tasks and assigned handoffs, cannot edit other departments or financial records',()=>{
  const {state,user,row}=fixture(), dev=user('前端组'), other=user('测试组');
  assert(businessRules(state,dev,row('biz_tasks',dev),'create').length);
  assert.equal(businessRules(state,dev,row('biz_tasks',other),'update').length,0);
  assert.equal(businessRules(state,dev,row('biz_contracts',dev),'create').length,0);
  assert.equal(businessRules(state,dev,row('biz_releases',dev),'approve').length,0);
  assert(businessRules(state,dev,{...row('biz_producthandoffs',other),receiverId:dev.id},'update').length);
  assert(financeAllowed(state,dev,{...row('fin_bill',dev),kind:'expense'},'create'));
  assert(!financeAllowed(state,dev,{...row('fin_bill',dev),kind:'receivable'},'create'));
});
test('department leadership does not authorize other departments, payroll or identity details',()=>{
  const {state,user,row}=fixture(), head=user('前端组',true), own=user('前端组'), other=user('测试组');
  assert(rulesFor(state,head,row('oa_leave',own),'approve').length);
  assert.equal(rulesFor(state,head,row('oa_leave',other),'approve').length,0);
  assert.equal(rulesFor(state,head,row('oa_payroll',own),'read').length,0);
  const p=rulesFor(state,head,row('oa_employee',own),'read');
  assert(p.length&&p.every(p=>p.fields.idNumber.read==='hidden'&&p.fields.bankCard.read==='hidden'));
  assert.equal(businessRules(state,head,row('biz_contracts',head),'approve').length,0);
});
test('administrative and purchasing operation works with opaque role IDs and separates approval from execution',()=>{
  const {state,user,row}=fixture(), admin=user('行政支持部'), buyer=user('供应链中心'), staff=user('前端组');
  assert(officeOperator(state,admin)); assert(officeOperator(state,buyer)); assert(!officeOperator(state,staff));
  assert.doesNotThrow(()=>validateOfficeRecord(state,admin,{key:'rooms'}, { ...row('biz_rooms',admin), openTime:'09:00',closeTime:'18:00' }));
  assert.equal(businessRules(state,admin,row('biz_services',staff),'approve').length,0);
  assert(businessRules(state,admin,row('biz_services',staff),'update').length);
  assert.equal(businessRules(state,buyer,row('biz_services',staff),'update').length,0);
  assert.equal(businessRules(state,buyer,row('biz_purchases',staff),'approve').length,0);
});
test('menus follow effective permissions and all redirects resolve',()=>{
  const {state,user}=fixture();
  for(const actor of state.users){
    const routes=flatten(authorizedMenus(state,actor));const paths=new Set(routes.map(r=>r.path));
    assert(paths.has('/workbench'));
    for(const r of routes)if(r.redirect)assert(paths.has(r.redirect),`${actor.username}: ${r.path} => ${r.redirect}`);
    assert(!paths.has('/rbac/access/roles'));
  }
  const paths=flatten(authorizedMenus(state,user('前端组'))).map(r=>r.path);
  assert(paths.includes('/business/research/tasks'));
  assert(!paths.includes('/business/finance/receivables'));
  assert(!paths.includes('/business/sales/quote-approvals'));
  assert(!paths.includes('/oa/payroll-approvals'));
  assert(!paths.includes('/oa/approvals'));
  assert(paths.includes('/oa/leaves'));
  assert.equal(authorizedMenus(state,{...user('前端组'),enabled:false}).length,0);
});
test('instance-only resource sharing remains discoverable but cannot create or cross tenant',()=>{
  const {state,user,row}=fixture(), actor=user('前端组'), owner=user('销售中心');
  const resource={...row('document',owner),name:'共享说明'};state.resources.push(resource);
  state.grants.push({id:'grant',tenantId:actor.tenantId,resourceId:resource.id,subjectType:'user',subjectId:actor.id,enabled:true,actions:['read'],fields:positionPolicy('document','self',['read']).fields});
  assert(projectResource(state,actor,resource));
  assert(flatten(authorizedMenus(state,actor)).some(r=>r.path==='/rbac/resources'));
  assert.equal(rulesFor(state,actor,resource,'create').length,0);
  assert.equal(rulesFor(state,actor,{...resource,tenantId:'other'},'read').length,0);
});

test('ordinary employees get self-service instead of HR and office management menus',()=>{
 const {state,user}=fixture();
 const menus=authorizedMenus(state,user('前端组')),routes=flatten(menus);
 assert(menus.some(r=>r.name==='EmployeeServices'));
 assert(!menus.some(r=>['Oa','Office'].includes(r.name)));
 for(const path of ['/oa/leaves','/oa/my-payslips','/oa/employees','/business/office/meetings','/business/office/requisitions'])assert(routes.some(r=>r.path===path),path);
 for(const path of ['/oa/recruitment','/oa/probation','/oa/offboarding','/oa/salary-profiles','/business/office/supplies','/business/office/rooms','/business/office/sealregister'])assert(!routes.some(r=>r.path===path),path);
 assert.equal(routes.find(r=>r.path==='/oa/employees').meta.title,'我的档案');
 assert.equal(routes.find(r=>r.path==='/business/office/purchases').meta.title,'采购申请');
 const office=flatten(authorizedMenus(state,user('行政支持部')));assert(office.some(r=>r.path==='/business/office/sealregister'));
 const manager=authorizedMenus(state,user('前端组',true));assert.equal(manager.find(r=>r.name==='Oa').meta.title,'团队事务');
});
test('employee self-service cannot read or modify other employees private records',()=>{
 const {state,user,row}=fixture(),actor=user('前端组'),other=user('测试组');
 for(const type of ['oa_employee','oa_contract','oa_payroll','oa_performance','oa_attendance','oa_leave']){
  const own=row(type,actor),foreign=row(type,other);
  assert(projectOa(state,actor,own),type);
  assert.equal(projectOa(state,actor,foreign),null,type);
  for(const action of ['update','approve','export'])assert.equal(rulesFor(state,actor,foreign,action).length,0,type+action);
 }
});
