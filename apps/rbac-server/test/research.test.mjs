import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {handleBusiness} from '../business.mjs';
function setup(t){const {store}=createApp({dbPath:':memory:'});t.after(()=>store.close());const state=store.load(),root=state.users.find(u=>u.username==='vben'),staff=state.users.find(u=>u.username==='jack');const reviewer={...root,id:'reviewer',username:'reviewer'};store.put('users',reviewer);const base={tenantId:root.tenantId,ownerId:root.id,deptId:root.deptId,assigneeId:root.id,memberIds:[],version:1,status:'draft',files:[]};for(const r of [{id:'product',type:'biz_productportfolio',name:'研发产品',status:'active'},{id:'requirement',type:'biz_requirements',name:'研发需求',status:'approved',productId:'product'},{id:'release',type:'biz_releases',name:'研发版本',code:'R1',scope:'范围',rollback:'恢复旧版',dueDate:'2031-12-31',requirementIds:['requirement']}])store.put('hr_records',{...base,...r});
 const call=(key,id='',method='GET',body={},actor=root)=>{let result;const path='/api/business/'+key+(id?'/'+id:'');assert(handleBusiness({path,method,body,url:new URL(path,'http://test'),state:store.load(),actor,store,send:v=>result=v}));return result;};const create=(key,values)=>call(key,'','POST',{name:'验收-'+key,deptId:root.deptId,...values});const edit=(key,row,values)=>call(key,row.id,'PUT',{version:row.version,...values});const step=(key,row,action,actor=root)=>call(key,row.id+'/transition','POST',{version:row.version,action,note:'核验业务流程'},actor);return {store,root,staff,reviewer,call,create,edit,step};}
const deny=(fn,status=409)=>assert.throws(fn,e=>e.status===status);
test('iteration planning enforces capacity, dependencies, dates and frozen completion',t=>{const {create,edit,step,call,reviewer}=setup(t);let i=create('iterations',{productId:'product',releaseId:'release',startDate:'2031-01-01',dueDate:'2031-01-15',capacityHours:16,objective:'迭代目标'});deny(()=>step('iterations',i,'start'));const payload={requirementId:'requirement',releaseId:'release',iterationId:i.id,startDate:'2031-01-02',dueDate:'2031-01-10',estimatedHours:8};let task=create('tasks',payload);deny(()=>create('tasks',{...payload,estimatedHours:9}));deny(()=>edit('iterations',i,{capacityHours:7}));deny(()=>create('tasks',{...payload,startDate:'2030-12-31'}));deny(()=>step('tasks',task,'start'));i=step('iterations',i,'start');task=step('tasks',task,'start');deny(()=>edit('tasks',task,{dependsOnId:task.id}));deny(()=>step('iterations',i,'submit'));task=step('tasks',task,'submit');task=step('tasks',task,'approve',reviewer);i=edit('iterations',i,{retrospective:'达成目标，继续优化'});i=step('iterations',i,'submit');i=step('iterations',i,'approve',reviewer);assert.equal(i.status,'completed');deny(()=>create('tasks',payload));assert.equal(call('tasks',task.id).iterationId,i.id);});
test('engineering evidence connects design, code, build, deployment, rollback and permissions',t=>{const {create,edit,step,call,reviewer,staff}=setup(t);let design=create('techdesigns',{requirementId:'requirement',revision:'1',architecture:'模块',interfaces:'接口',security:'鉴权',testing:'测试',risks:'风险',decision:'可实施'});design=step('techdesigns',design,'submit');deny(()=>step('techdesigns',design,'approve'),403);design=step('techdesigns',design,'approve',reviewer);const task=create('tasks',{requirementId:'requirement',releaseId:'release',designId:design.id,dueDate:'2031-01-10'});let review=create('codereviews',{taskId:task.id,designId:design.id,repositoryUrl:'https://git.example/repo',branch:'main',commit:'abc123',findings:'已人工检查',decision:'通过'});deny(()=>edit('codereviews',review,{repositoryUrl:'javascript:alert(1)'}));let build=create('buildruns',{releaseId:'release',reviewId:review.id,runNumber:'B1',commit:'abc123',result:'成功',securityResult:'通过',artifact:'内网制品/B1',checksum:'sha256:test',evidence:'人工构建与扫描报告'});deny(()=>step('buildruns',build,'record'));review=step('codereviews',review,'submit');review=step('codereviews',review,'approve',reviewer);build=step('buildruns',build,'record');let env=create('environments',{category:'生产',address:'https://app.example',configuration:'无密钥',recovery:'备份恢复'});let deploy=create('deployments',{releaseId:'release',buildId:build.id,environmentId:env.id,dueDate:'2031-01-10',procedure:'发布步骤',rollback:'恢复旧制品'});deny(()=>step('deployments',deploy,'submit'));env=step('environments',env,'enable');deploy=step('deployments',deploy,'submit');deploy=step('deployments',deploy,'approve',reviewer);deny(()=>step('deployments',deploy,'deploy'));deploy=edit('deployments',deploy,{execution:'已部署B1'});deploy=step('deployments',deploy,'deploy');deploy=edit('deployments',deploy,{verification:'冒烟通过'});deploy=step('deployments',deploy,'verify',reviewer);assert.equal(deploy.status,'completed');deny(()=>step('deployments',deploy,'rollbackCompleted',reviewer));deploy=edit('deployments',deploy,{rollbackResult:'已恢复旧版并验证'});deploy=step('deployments',deploy,'rollbackCompleted',reviewer);assert.equal(deploy.status,'draft');deny(()=>call('deployments',deploy.id,'PUT',{version:1,execution:'旧版本'}));deny(()=>call('deployments',deploy.id,'GET',{},staff),404);deny(()=>call('deployments',deploy.id,'GET',{}, {...reviewer,tenantId:'other'}),404);});
test('major incidents require recovery, root cause and follow-up; improvement needs evidence',t=>{const {create,edit,step,reviewer}=setup(t);let env=create('environments',{category:'生产',address:'https://app.example',configuration:'无密钥',recovery:'备份'});let incident=create('incidents',{releaseId:'release',environmentId:env.id,severity:'P1',occurredAt:'2031-01-01T00:00:00Z',impact:'登录中断'});incident=step('incidents',incident,'start');deny(()=>step('incidents',incident,'submit'));let improvement=create('improvements',{source:'线上故障',problem:'未覆盖超时场景',target:'补足检查',dueDate:'2031-01-10'});incident=edit('incidents',incident,{recovery:'恢复服务',rootCause:'连接池耗尽',resolution:'冒烟通过，扩容并增加压测',improvementId:improvement.id});incident=step('incidents',incident,'submit');incident=step('incidents',incident,'approve',reviewer);assert.equal(incident.status,'completed');improvement=step('improvements',improvement,'start');deny(()=>step('improvements',improvement,'submit'));improvement=edit('improvements',improvement,{result:'压测已通过'});improvement=step('improvements',improvement,'submit');improvement=step('improvements',improvement,'approve',reviewer);assert.equal(improvement.status,'completed');});

test('research product isolation and draft deletion enforce permissions, references and versions',t=>{
 const {store,root,staff,create,edit,call}=setup(t);
 const base=store.load().hr_records.find(r=>r.id==='product');
 store.put('hr_records',{...base,id:'other-product',name:'其他产品'});
 store.put('hr_records',{...store.load().hr_records.find(r=>r.id==='requirement'),id:'other-requirement',productId:'other-product'});
 let task=create('tasks',{productId:'product',requirementId:'requirement',dueDate:'2031-01-10'});
 assert.equal(task.productId,'product');
 deny(()=>edit('tasks',task,{requirementId:'other-requirement'}),400);
 deny(()=>call('tasks',task.id,'DELETE',{version:task.version},staff),404);
 deny(()=>call('tasks',task.id,'DELETE',{version:0}),409);
 task=edit('tasks',task,{name:'修改后的任务'});
 assert.equal(call('tasks',task.id).name,'修改后的任务');
 const review=create('codereviews',{productId:'product',taskId:task.id,repositoryUrl:'https://git.example/repo',branch:'main',commit:'test',findings:'检查事务与回归',decision:'通过'});
 deny(()=>edit('tasks',task,{productId:'other-product',requirementId:'other-requirement'}),409);
 assert.equal(call('tasks',task.id)._access.deletable,false);
 deny(()=>call('tasks',task.id,'DELETE',{version:task.version}),409);
 assert.equal(call('codereviews',review.id,'DELETE',{version:review.version}).deleted,true);
 assert.equal(call('tasks',task.id)._access.deletable,true);
 assert.equal(call('tasks',task.id,'DELETE',{version:task.version}).deleted,true);
 deny(()=>call('tasks',task.id),404);
 const other=create('tasks',{productId:'product',requirementId:'requirement',dueDate:'2031-01-10'});
 store.put('hr_records',{...store.load().hr_records.find(r=>r.id===other.id),status:'active'});
 deny(()=>call('tasks',other.id,'DELETE',{version:other.version}),409);
});

test('HTTP draft deletion consumes JSON version and removes only the authorized draft',async t=>{
 const {server,store}=createApp({dbPath:':memory:'});
 server.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));store.close();});
 const base='http://127.0.0.1:'+server.address().port+'/api';
 const login=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'vben',password:'Vben#2026!'})});
 const token=(await login.json()).data.accessToken;
 const root=store.load().users.find(u=>u.username==='vben');
 const record={id:'delete-http-draft',type:'biz_techdebts',name:'删除传输校验',tenantId:root.tenantId,ownerId:root.id,deptId:root.deptId,status:'draft',version:2};store.put('hr_records',record);
 const remove=version=>fetch(base+'/business/techdebts/'+record.id,{method:'DELETE',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({version})});
 assert.equal((await remove(1)).status,409);
 const result=await remove(2);assert.equal(result.status,200);assert.equal((await result.json()).data.deleted,true);
 assert(!store.load().hr_records.some(r=>r.id===record.id));
});

test('product filters isolate research rows and shared environments remain visible',t=>{
 const {store,root,create}=setup(t);
 const task=create('tasks',{productId:'product',requirementId:'requirement',dueDate:'2031-01-10'});
 const env=create('environments',{category:'生产',address:'https://app.example',configuration:'共享配置',recovery:'备份'});
 const list=(key,productId)=>{let result;const path='/api/business/'+key;handleBusiness({path,method:'GET',body:{},url:new URL(path+'?businessFilters='+encodeURIComponent(JSON.stringify({productId})),'http://test'),state:store.load(),actor:root,store,send:r=>result=r});return result;};
 assert(list('tasks','product').items.some(r=>r.id===task.id));assert(!list('tasks','another').items.some(r=>r.id===task.id));
 assert(list('environments','product').items.some(r=>r.id===env.id));assert(list('environments','__unassigned__').items.some(r=>r.id===env.id));
});
