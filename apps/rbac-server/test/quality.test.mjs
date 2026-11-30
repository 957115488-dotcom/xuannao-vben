import { test } from 'node:test';
import {approvedDeliveryFixture} from './helpers/delivery.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.mjs';

async function setup(t) {
  const { server, store } = createApp({dbPath:':memory:'});
  const admin = store.load().users.find(u=>u.username==='vben');
  store.put('users',{...admin,id:'quality-reviewer',username:'quality-reviewer'});
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));store.close();});
  const call=async(path,token,method='GET',body)=>{
    const response=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:response.status,...await response.json()};
  };
  const ok=r=>{assert.equal(r.status,200,r.message);return r.data;};
  const root=ok(await call('/auth/login',null,'POST',{username:'vben',password:'Vben#2026!'})).accessToken;
  const reviewer=ok(await call('/auth/login',null,'POST',{username:'quality-reviewer',password:'Vben#2026!'})).accessToken;
  const create=async(key,body)=>ok(await call(`/business/${key}`,root,'POST',{deptId:'company',...body}));
  const step=async(key,row,action,token=root)=>ok(await call(`/business/${key}/${row.id}/transition`,token,'POST',{version:row.version,action,note:'验证办理依据'}));
  const edit=async(key,row,body,token=root)=>ok(await call(`/business/${key}/${row.id}`,token,'PUT',{version:row.version,...body}));
  const denied=async(key,row,action,token=root)=>{const result=await call(`/business/${key}/${row.id}/transition`,token,'POST',{version:row.version,action,note:'不得跳过检查'});assert.equal(result.status,409,result.message);};
  const file={name:'客户确认.txt',data:Buffer.from('客户书面确认依据').toString('base64')};
  return {call,store,root,reviewer,ok,create,step,edit,denied,file};
}

test('quality lifecycle requires current tests, resolved blockers, published versions and customer evidence', async t=>{
  const {call,store,root,reviewer,ok,create,step,edit,denied,file}=await setup(t);
  const project=ok(await call('/rbac/resources',root,'POST',{type:'project',name:'质量交付项目',scope:'交付登录系统',startDate:'2030-01-01',endDate:'2030-12-31',budget:1000}));
  approvedDeliveryFixture(store,project.id);
  // This regression fixture exercises legacy projects; initiation is tested in delivery.test.mjs.
  store.put('resources', {...store.load().resources.find(r=>r.id===project.id), deliveryManaged:false});
  let requirement=await create('requirements',{name:'登录',source:'客户',criteria:'正确登录',priority:'普通',dueDate:'2030-06-01',requirementType:'客户项目需求',projectId:project.id});
  let milestone=await create('milestones',{name:'登录交付',projectId:project.id,dueDate:'2030-06-01',deliverables:'登录系统'});
  let release=await create('releases',{name:'登录1.0',code:'Q-1.0',projectId:project.id,dueDate:'2030-06-01',scope:'登录功能',rollback:'恢复上一版本',requirementIds:[requirement.id]});
  let task=await create('tasks',{name:'实现登录',requirementId:requirement.id,projectId:project.id,milestoneId:milestone.id,releaseId:release.id,dueDate:'2030-06-01'});
  task=await step('tasks',task,'start');task=await step('tasks',task,'submit');task=await step('tasks',task,'approve',reviewer);
  let testcase=await create('testcases',{name:'有效凭据登录',projectId:project.id,requirementId:requirement.id,steps:'输入有效账号密码',expected:'进入工作台'});
  testcase=await step('testcases',testcase,'submit');testcase=await step('testcases',testcase,'approve',reviewer);
  release=await step('releases',release,'submit');release=await step('releases',release,'approve',reviewer);
  release=await edit('releases',release,{deploymentRecord:'部署构建Q1至生产环境'});
  await denied('releases',release,'deploy');
  let failedRun=await create('testruns',{name:'首次测试',projectId:project.id,testcaseId:testcase.id,releaseId:release.id,result:'失败',environment:'预发布环境',actualResult:'登录500错误'});
  await denied('testruns',failedRun,'record');
  let defect=await create('defects',{name:'登录500',projectId:project.id,taskId:task.id,testRunId:failedRun.id,foundReleaseId:release.id,fixReleaseId:release.id,severity:'阻塞',steps:'正确账号登录',expected:'正常进入',environment:'预发布环境',actualResult:'500错误',regressionResult:'待回归'});
  failedRun=await edit('testruns',failedRun,{defectId:defect.id});failedRun=await step('testruns',failedRun,'record');
  assert.equal(failedRun.caseSnapshot.version,testcase.version);
  assert.equal((await call(`/business/testruns/${failedRun.id}`,root,'PUT',{version:failedRun.version,result:'通过'})).status,409);
  await denied('releases',release,'deploy');
  defect=await step('defects',defect,'start');defect=await step('defects',defect,'submit');
  await denied('defects',defect,'approve',reviewer);
  // Discovery provenance is required even when the repair and regression fields are present.
  const defectSource=store.load().hr_records.find(r=>r.id===defect.id);
  store.put('hr_records',{...defectSource,foundReleaseId:'',regressionResult:'通过'});
  await denied('defects',defect,'approve',reviewer);
  store.put('hr_records',defectSource);
  defect=await edit('defects',defect,{regressionResult:'通过'},reviewer);defect=await step('defects',defect,'approve',reviewer);
  await denied('releases',release,'deploy'); // Latest executed case still failed.
  const runPass=async()=>{let r=await create('testruns',{name:'回归测试',projectId:project.id,testcaseId:testcase.id,releaseId:release.id,result:'通过',environment:'预发布环境',actualResult:'正常进入工作台'});return step('testruns',r,'record');};
  await runPass();
  testcase=await step('testcases',testcase,'revise');testcase=await edit('testcases',testcase,{expected:'正常进入且显示用户名'});testcase=await step('testcases',testcase,'submit');testcase=await step('testcases',testcase,'approve',reviewer);
  await denied('releases',release,'deploy'); // Passing result for previous case version is stale.
  await runPass();release=await step('releases',release,'deploy');assert.equal(release.status,'deployed');
  defect=await step('defects',defect,'reopen');assert.equal(defect.regressionResult,'待回归');
  release=await edit('releases',release,{verification:'生产环境登录正常'});
  await denied('releases',release,'verify',reviewer);
  defect=await edit('defects',defect,{regressionResult:'通过'});defect=await step('defects',defect,'submit');defect=await step('defects',defect,'approve',reviewer);
  release=await step('releases',release,'verify',reviewer);assert.equal(release.status,'published');assert.ok(release.publishedAt);
  let acceptance=await create('acceptances',{name:'登录验收',projectId:project.id,milestoneId:milestone.id,customerContact:'客户负责人',deliverables:'登录系统',criteria:'按逐项清单验收',dueDate:'2030-06-01',acceptanceItems:[{name:'登录',criteria:'正确进入工作台',result:'不通过',rectification:'补充用户培训'}]});
  await denied('acceptances',acceptance,'submit');
  milestone=await step('milestones',milestone,'start');milestone=await step('milestones',milestone,'submit');milestone=await step('milestones',milestone,'approve',reviewer);
  acceptance=await step('acceptances',acceptance,'submit');await denied('acceptances',acceptance,'approve',reviewer);
  acceptance=await edit('acceptances',acceptance,{files:[{...file,name:'首次验收说明.txt'}]});
  const historicalFileId=acceptance.files[0].id;
  acceptance=await step('acceptances',acceptance,'reject',reviewer);
  assert.equal(acceptance.acceptanceRounds[0].items[0].result,'不通过');
  acceptance=await edit('acceptances',acceptance,{acceptanceItems:[{name:'登录',criteria:'正确进入工作台',result:'通过',rectification:'已完成培训'}]});
  acceptance=await step('acceptances',acceptance,'resubmit');await denied('acceptances',acceptance,'approve',reviewer);
  acceptance=await edit('acceptances',acceptance,{confirmedDate:'2030-06-01',files:[file]});
  acceptance=await step('acceptances',acceptance,'approve',reviewer);
  assert.equal(acceptance.status,'completed');assert.equal(acceptance.acceptanceRounds.length,2);
  assert.equal(acceptance.acceptanceRounds[0].items[0].rectification,'补充用户培训');
  assert.ok(!JSON.stringify(acceptance.acceptanceRounds).includes('"data":'));
  const oldFile=ok(await call(`/business/acceptances/${acceptance.id}/files/${historicalFileId}`,root));
  assert.equal(Buffer.from(oldFile.data,'base64').toString(),'客户书面确认依据');
  assert.equal(store.load().hr_records.find(r=>r.id===failedRun.id).result,'失败');
  const role=structuredClone(store.load().roles.find(r=>r.id==='staff'));role.id='quality-restricted';
  for(const type of ['biz_acceptances','biz_testruns','biz_testcases']){role.policies[type].scope='all';role.policies[type].actions=['read'];}
  for(const key of ['acceptanceItems','customerContact','confirmedDate','files'])role.policies.biz_acceptances.fields[key]={read:'hidden',write:false};
  for(const key of ['steps','expected'])role.policies.biz_testcases.fields[key]={read:'hidden',write:false};
  store.put('roles',role);
  const user=store.load().users.find(u=>u.username==='jack');store.put('users',{...user,roleIds:[role.id]});
  const limited=ok(await call('/auth/login',null,'POST',{username:'jack',password:'Vben#2026!'})).accessToken;
  const restricted=ok(await call(`/business/acceptances/${acceptance.id}`,limited));
  assert.equal(restricted.acceptanceRounds[0].items,undefined);assert.equal(restricted.acceptanceRounds[0].files,undefined);
  assert.equal((await call(`/business/acceptances/${acceptance.id}/files/${historicalFileId}`,limited)).status,403);
  const runView=ok(await call(`/business/testruns/${failedRun.id}`,limited));
  assert.equal(runView.caseSnapshot.steps,undefined);assert.equal(runView.caseSnapshot.expected,undefined);
  role.policies.biz_testcases.actions=[];store.put('roles',role);
  assert.deepEqual(ok(await call(`/business/testruns/${failedRun.id}`,limited)).caseSnapshot,{});
});

test('project changes preserve baseline, support reductions, reject stale plans and rollback atomically', async t=>{
  const {call,store,root,reviewer,ok,create,step,denied,file}=await setup(t);
  const project=ok(await call('/rbac/resources',root,'POST',{type:'project',name:'变更项目',scope:'A与B功能',startDate:'2030-01-01',endDate:'2030-12-31',budget:1000}));
  approvedDeliveryFixture(store,project.id);
  // This regression fixture exercises legacy projects; initiation is tested in delivery.test.mjs.
  store.put('resources', {...store.load().resources.find(r=>r.id===project.id), deliveryManaged:false});
  const body={name:'范围缩减',projectId:project.id,impact:'取消B，提前交付',amount:-100,dueDate:'2030-10-01',scopeAfter:'仅A功能',customerConfirmation:'客户负责人同意取消B',confirmedDate:'2030-02-01',files:[file]};
  let change=await create('changes',body);change=await step('changes',change,'submit');assert.equal(change.baseline.budget,1000);
  change=await step('changes',change,'approve',reviewer);
  const originalPut=store.put;
  store.put=(table,row)=>{if(table==='hr_records' && row.id===change.id && row.status==='completed')throw new Error('模拟持久化失败');return originalPut(table,row);};
  const failed=await call(`/business/changes/${change.id}/transition`,root,'POST',{version:change.version,action:'apply',note:'原子性验证'});
  assert.equal(failed.status,500);store.put=originalPut;
  assert.equal(store.load().resources.find(r=>r.id===project.id).budget,1000);
  change=await step('changes',change,'apply');
  const saved=store.load().resources.find(r=>r.id===project.id);assert.equal(saved.budget,900);assert.equal(saved.scope,'仅A功能');assert.equal(saved.endDate,'2030-10-01');
  assert.equal(saved.planHistory[0].before.budget,1000);assert.equal(change.appliedPlan.budget,900);
  assert.equal((await call(`/rbac/resources/${project.id}`,root,'PUT',{startDate:'2030-03-01'})).status,400,'execution baseline dates cannot be silently overwritten');
  const second=await create('changes',{...body,name:'再次调整',amount:50});let pending=await step('changes',second,'submit');pending=await step('changes',pending,'approve',reviewer);
  assert.equal((await call(`/rbac/resources/${project.id}`,root,'PUT',{budget:950})).status,400,'direct edits cannot bypass the confirmed change workflow');
  let competing=await create('changes',{...body,name:'另一笔已确认调整',amount:50});competing=await step('changes',competing,'submit');competing=await step('changes',competing,'approve',reviewer);await step('changes',competing,'apply');
  await denied('changes',pending,'apply');assert.equal(store.load().resources.find(r=>r.id===project.id).budget,950);
  assert.equal(store.load().hr_records.find(r=>r.id===pending.id).status,'approved');
});
