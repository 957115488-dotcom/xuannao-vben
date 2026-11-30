import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.mjs';

test('business hubs connect authorized workflow records, create contexts and exact filters across pages and export', async t => {
  const {server,store}=createApp({dbPath:':memory:'});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));store.close();});
  let token;
  const call=async(path,method='GET',body)=>{const response=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,...await response.json()};};
  const ok=r=>{assert.equal(r.status,200,r.message);return r.data;};
  const login=async name=>{token=ok(await call('/auth/login','POST',{username:name,password:'Vben#2026!'})).accessToken;};
  await login('vben');
  const actor=store.load().users.find(u=>u.username==='vben');
  const base={tenantId:actor.tenantId,deptId:actor.deptId,ownerId:actor.id,assigneeId:actor.id,createdBy:actor.id,version:1,status:'draft',files:[],history:[]};
  const resource=(id,type,extra={})=>store.put('resources',{...base,id,type,name:id,status:'active',...extra});
  const record=(id,key,extra={})=>store.put('hr_records',{...base,id,type:`biz_${key}`,name:id,...extra});
  resource('hub-customer','customer');resource('hub-other','customer');
  resource('hub-project','project',{customerId:'hub-customer',contractId:'hub-contract',projectManagerId:actor.id});
  record('hub-opportunity','opportunities',{customerId:'hub-customer'});
  record('hub-quote','quotes',{customerId:'hub-customer',opportunityId:'hub-opportunity',amount:100});
  record('hub-contract','contracts',{customerId:'hub-customer',opportunityId:'hub-opportunity',quoteId:'hub-quote'});
  record('hub-payment','collections',{contractId:'hub-contract',amount:100});
  record('hub-requirement','requirements',{projectId:'hub-project',requirementType:'客户项目需求'});
  record('hub-release','releases',{projectId:'hub-project',requirementIds:['hub-requirement'],defectIds:[]});
  record('hub-milestone','milestones',{projectId:'hub-project'});
  record('hub-task','tasks',{projectId:'hub-project',requirementId:'hub-requirement',releaseId:'hub-release',blockedReason:'等待接口'});
  record('hub-case','testcases',{projectId:'hub-project',requirementId:'hub-requirement'});
  record('hub-run','testruns',{projectId:'hub-project',testcaseId:'hub-case',releaseId:'hub-release',result:'失败'});
  record('hub-defect','defects',{projectId:'hub-project',testRunId:'hub-run',foundReleaseId:'hub-release',severity:'阻塞'});
  record('hub-unrelated','opportunities',{customerId:'hub-other'});
  const hub=async key=>ok(await call(`/business-hub/${key[0]}/${key[1]}`));
  const customer=await hub(['customer','hub-customer']);
  assert.deepEqual(customer.sections.find(s=>s.key==='opportunities').records.map(r=>r.id),['hub-opportunity']);
  assert.ok(customer.sections.find(s=>s.key==='payments').records.some(r=>r.id==='hub-payment'));
  const start=customer.sections.find(s=>s.key==='opportunities').actions[0];
  const startUrl=new URL(start.path,'http://local');
  assert.equal(startUrl.searchParams.get('customerId'),'hub-customer');
  const created=ok(await call('/business/opportunities','POST',{name:'从客户入口创建',customerId:startUrl.searchParams.get('customerId'),deptId:actor.deptId,priority:'普通',dueDate:'2030-01-01',amount:100}));
  const opportunity=await hub(['opportunities','hub-opportunity']);
  assert.ok(opportunity.sections.find(s=>s.key==='quotes').actions[0].path.includes('opportunityId=hub-opportunity'));
  const quote=await hub(['quotes','hub-quote']);
  assert.ok(quote.sections.find(s=>s.key==='contracts').actions[0].path.includes('quoteId=hub-quote'));
  const project=await hub(['project','hub-project']);
  assert.ok(project.sections.find(s=>s.key==='requirements').actions[0].path.includes('requirementType='));
  assert.ok(project.parents.some(p=>p.path.includes('hub-contract')));
  const requirement=await hub(['requirements','hub-requirement']);
  assert.deepEqual(requirement.sections.find(s=>s.key==='testing').records.map(r=>r.id),['hub-case','hub-run']);
  assert.equal(requirement.sections.find(s=>s.key==='defects').records[0].id,'hub-defect');
  const release=await hub(['releases','hub-release']);
  assert.equal(release.gate.passed,false);
  assert.match(release.gate.message,/未完成研发任务/);
  assert.equal(store.load().hr_records.find(r=>r.id==='hub-release').status,'draft','readiness checks cannot advance a release');
  assert.ok(release.sections.find(s=>s.key==='testing').actions[0].path.includes('releaseId=hub-release'));
  const milestone=await hub(['milestones','hub-milestone']);
  assert.ok(milestone.sections.find(s=>s.key==='acceptances').actions[0].path.includes('milestoneId=hub-milestone'));
  const filter=encodeURIComponent(JSON.stringify({customerId:'hub-customer'}));
  const list=ok(await call(`/business/opportunities?businessFilters=${filter}&size=1`));
  assert.equal(list.total,2);assert.equal(list.items.length,1);assert.equal(list.summary.total,2);
  assert.deepEqual(new Set(ok(await call(`/business/opportunities/export?businessFilters=${filter}`)).map(r=>r.id)),new Set(['hub-opportunity',created.id]));
  assert.equal(ok(await call(`/rbac/resources?type=project&businessFilters=${filter}`)).items[0].id,'hub-project');
  assert.equal((await call('/business/opportunities?businessFilters=%7B%22tenantId%22%3A%22x%22%7D')).status,400);
  const shortcuts=ok(await call('/business-workbench')).shortcuts;
  assert.ok(shortcuts.some(s=>s.path==='/business/research/testruns'&&s.area==='research'));
  assert.ok(shortcuts.some(s=>s.path==='/business/research/requirements'&&s.area==='product'));
  for(const [index,category] of ['业务咨询','客户投诉','满意度回访','续约维护','其他'].entries()) {
    record(`hub-care-${index}`,'customercare',{customerId:'hub-customer',category});
  }
  for(const category of ['业务咨询','客户投诉','满意度回访','续约维护']) {
    const categoryFilter=encodeURIComponent(JSON.stringify({category}));
    const result=ok(await call(`/business/customercare?businessFilters=${categoryFilter}&size=1`));
    assert.equal(result.total,1);assert.equal(result.summary.total,1);assert.equal(result.items[0].category,category);
    const exported=ok(await call(`/business/customercare/export?businessFilters=${categoryFilter}`));
    assert.equal(exported.length,1);assert.equal(exported[0].category,category);
  }
  record('hub-care-active','customercare',{customerId:'hub-customer',category:'业务咨询',status:'active'});
  const serviceFilter=encodeURIComponent(JSON.stringify({category:'业务咨询'}));
  for(const status of ['','draft','active','completed']) {
    const result=ok(await call(`/business/customercare?businessFilters=${serviceFilter}&status=${status}&size=1`));
    assert.deepEqual(result.statusCounts,{all:2,draft:1,active:1});
    assert.equal(result.total,status==='completed'?0:status?1:2);
    assert(result.items.every(row=>!status||row.status===status));
  }
  record('hub-task-active','tasks',{projectId:'hub-project',status:'active'});
  for (const status of ['', 'draft', 'active', 'completed']) {
    const result=ok(await call(`/business/tasks?q=hub-task&status=${status}&size=1`));
    assert.deepEqual(result.statusCounts,{all:2,draft:1,active:1});
    assert.equal(result.total,status==='completed'?0:status?1:2);
    assert(result.items.every(row=>!status||row.status===status));
  }
  // Association fields are projected before joining: hiding the customer must
  // remove the association and exact-filter matches, even with record read access.
  const role=structuredClone(store.load().roles.find(r=>r.id==='staff'));role.id='hub-reader';
  for(const policy of Object.values(role.policies)){policy.scope='all';policy.actions=['read','export'];}
  role.policies.biz_opportunities.fields.customerId={read:'hidden',write:false};
  role.policies.biz_customercare.fields.category={read:'hidden',write:false};
  store.put('roles',role);
  const jack=store.load().users.find(u=>u.username==='jack');store.put('users',{...jack,roleIds:[role.id]});
  await login('jack');
  const restricted=await hub(['customer','hub-customer']);
  assert.equal(restricted.sections.find(s=>s.key==='opportunities').records.length,0);
  assert.ok(restricted.sections.every(s=>s.actions.length===0));
  assert.equal((await hub(['releases','hub-release'])).gate,undefined,'quality checks follow release operation permissions');
  assert.equal(ok(await call(`/business/opportunities?businessFilters=${filter}`)).total,0);
  assert.equal(ok(await call('/business/customercare?businessFilters='+encodeURIComponent(JSON.stringify({category:'客户投诉'})))).total,0);
  resource('hub-foreign','customer',{tenantId:'other-tenant'});
  assert.equal((await call('/business-hub/customer/hub-foreign')).status,404);
});
