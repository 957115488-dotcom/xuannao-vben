import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createApp} from '../server.mjs';
import {nextId} from '../snowflake.mjs';
import {hashPassword} from '../store.mjs';
import {BUSINESS_MODULES} from '../business-model.mjs';
import {receiveMaterial,removeMaterialFile} from '../material-files.mjs';

test('product manager workflow: research, design review, handoff and measurable validation',async t=>{
 const database=process.env.RBAC_TEST_PRODUCT_DATABASE;
 if(database){assert.match(database,/^vben_admin_relational_stage\d+$/);process.env.MYSQL_DATABASE=database;process.env.RBAC_SCHEMA='relational';}
 const {server,store}=createApp(database?{}:{dbPath:':memory:'}),initial=store.load();
 const root=initial.users.find(u=>u.username==='vben'),staff=initial.users.find(u=>u.username==='jack');assert(root&&staff);
 const suffix=randomUUID().slice(0,8);
 const users=[root,root,staff].map((base,i)=>({...base,id:nextId(),username:`product${i}${suffix}`,realName:`产品验收${i}`,passwordHash:hashPassword('Product#2026!')}));
 users.forEach(u=>store.put('users',u));const [owner,reviewer,receiver]=users;
 const created=[];
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));if(database){for(const id of created.reverse())store.remove('hr_records',id);for(const u of users)store.remove('users',u.id);}store.close();});
 const call=async(path,method='GET',body,token)=>{const r=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,...await r.json()};};
 const tokens=[];for(const user of users){const r=await call('/auth/login','POST',{username:user.username,password:'Product#2026!'});assert.equal(r.status,200,r.message);tokens.push(r.data.accessToken);}
 const ok=async(path,method='GET',body,token=tokens[0])=>{const r=await call(path,method,body,token);assert.equal(r.status,200,`${path}: ${r.message}`);return r.data;};
 function values(key,extra={}){const m=BUSINESS_MODULES.find(m=>m.key===key),v={name:`验收 ${key} ${suffix}`,deptId:owner.deptId,assigneeId:owner.id};for(const f of m.fields.filter(f=>f.required&&!f.readonly&&!v[f.key]))if(f.kind==='select')v[f.key]=f.options[0];else if(f.kind==='date')v[f.key]='2031-12-01';else if(['hours','quantity'].includes(f.kind))v[f.key]=0;else if(['text','textarea'].includes(f.kind))v[f.key]='验收内容 '+f.label;return {...v,...extra};}
 const create=async(key,extra)=>{const r=await ok('/business/'+key,'POST',values(key,{memberIds:[receiver.id],...extra}));created.push(r.id);return r;};
 const edit=(key,row,body)=>ok(`/business/${key}/${row.id}`,'PUT',{version:row.version,...body});
 const step=(key,row,action,token=tokens[0])=>ok(`/business/${key}/${row.id}/transition`,'POST',{version:row.version,action,note:'产品流程验收'},token);
 const denied=async(key,row,action,status=409,token=tokens[0])=>assert.equal((await call(`/business/${key}/${row.id}/transition`,'POST',{version:row.version,action,note:'校验拒绝'},token)).status,status);
 const approve=async(key,row)=>step(key,await step(key,row,'submit'),'approve',tokens[1]);
 let product=await create('productportfolio',{code:'PD-'+suffix});product=await step('productportfolio',product,'start');
 let other=await create('productportfolio',{code:'OTHER-'+suffix});other=await step('productportfolio',other,'start');
 let req=await create('requirements',{productId:product.id,memberIds:[receiver.id],requirementType:'通用产品需求'});req=await approve('requirements',req);
 const linked={productId:product.id,requirementId:req.id};
 let plan=await create('productroadmaps',{productId:product.id,startDate:'2031-11-01'});plan=await approve('productroadmaps',plan);
 // The submit dialog saves actual conclusion fields atomically, not just a workflow note.
 for (const key of ['userresearch','competitoranalyses']) {
  let row=await create(key,{productId:product.id});
  row=await edit(key,row,{notes:'验证编辑后保留'});
  row=await step(key,row,'start');await denied(key,row,'submit');
  const conclusion={findings:'用户查找记录困难',evidence:'访谈编码与公开记录',recommendations:'改进筛选',...(key==='userresearch'?{sampleSize:12}:{ourVersion:'1.0',competitorVersion:'2.0',comparisonRows:[{dimension:'核心功能',ours:'支持按状态筛选',theirs:'支持全文检索',ourEvidence:'验收记录',theirEvidence:'公开功能说明'}]})};
  const submit=(record,fields=conclusion)=>call(`/business/${key}/${record.id}/transition`,'POST',{version:record.version,action:'submit',note:'提交研究结论',conclusion:fields},tokens[0]);
  for(const invalid of [{...conclusion,evidence:''},{...conclusion,ownerId:reviewer.id},...(key==='userresearch'?[{...conclusion,sampleSize:0},{...conclusion,sampleSize:1.5}]:[{...conclusion,ourVersion:''},{...conclusion,comparisonRows:[]},{...conclusion,comparisonRows:[{dimension:'功能',ours:'已有',theirs:''}]},{...conclusion,comparisonRows:[{dimension:'功能',ours:'已有',theirs:'已有'},{dimension:' 功能 ',ours:'已有',theirs:'已有'}]},{...conclusion,comparisonRows:[{dimension:'功能',ours:'已有',theirs:'已有',unknown:'禁止'}]}])]) {
   assert([400,409].includes((await submit(row,invalid)).status));
   const unchanged=await ok(`/business/${key}/${row.id}`);assert.equal(unchanged.version,row.version);assert.equal(unchanged.status,'active');assert.equal(unchanged.findings,row.findings);
  }
  // A role can have update permission without permission to write conclusion fields.
  const restricted=structuredClone(initial.roles.find(r=>root.roleIds.includes(r.id)));
  restricted.id=nextId();restricted.code='conclusion-restricted-'+suffix;restricted.system=false;
  restricted.policies[`biz_${key}`]={actions:['read','update'],scope:'all',fields:{name:{read:'full',write:true}}};
  store.put('roles',restricted);store.put('users',{...receiver,roleIds:[restricted.id]});
  const unauthorized=await call(`/business/${key}/${row.id}/transition`,'POST',{version:row.version,action:'submit',note:'越权测试',conclusion},tokens[2]);
  assert.equal(unauthorized.status,403);store.put('users',receiver);store.remove('roles',restricted.id);
  const stale=row;let result=await submit(row);assert.equal(result.status,200,result.message);row=result.data;
  assert.equal(row.status,'pending');assert.equal(row.version,stale.version+1);assert.equal(row.findings,conclusion.findings);assert.equal(row.notes,'验证编辑后保留');
  if(key==='competitoranalyses'){
   const saved=await ok(`/business/${key}/${row.id}`);assert.deepEqual(saved.comparisonRows,conclusion.comparisonRows);
   const filtered=await ok('/business/competitoranalyses?businessFilters='+encodeURIComponent(JSON.stringify({productId:product.id,ourVersion:'1.0'})));assert(filtered.items.some(item=>item.id===row.id));
   assert.equal((await ok('/business/competitoranalyses?businessFilters='+encodeURIComponent(JSON.stringify({productId:product.id,ourVersion:'nonexistent'})))).total,0);
  }
  assert.equal((await submit(stale)).status,409);await denied(key,row,'approve',403);
  assert.equal((await call(`/business/${key}/${row.id}`,'PUT',{version:row.version,findings:'不能修改待评审内容'},tokens[0])).status,409);
  row=await step(key,row,'withdraw');assert.equal(row.findings,conclusion.findings);
  result=await submit(row);assert.equal(result.status,200);row=result.data;
  row=await step(key,row,'reject',tokens[1]);assert.equal(row.status,'active');
  result=await submit(row,{...conclusion,recommendations:'根据评审意见补充建议'});assert.equal(result.status,200);row=result.data;
  row=await step(key,row,'approve',tokens[1]);assert.equal(row.status,'completed');assert.deepEqual(row._access.writable,[]);
  assert.equal(row.recommendations,'根据评审意见补充建议');
  let cancelled=await create(key,{productId:product.id});cancelled=await step(key,cancelled,'cancel');assert.equal(cancelled.status,'cancelled');assert.deepEqual(cancelled._access.writable,[]);
 }
 let feedback=await create('productfeedback',{productId:product.id});feedback=await step('productfeedback',feedback,'start');feedback=await edit('productfeedback',feedback,{decision:'进入需求',reason:'影响关键任务'});await denied('productfeedback',feedback,'complete');feedback=await edit('productfeedback',feedback,{requirementId:req.id});await step('productfeedback',feedback,'complete');
 assert.equal((await call('/business/productdocs','POST',values('productdocs',{...linked,productId:other.id}),tokens[0])).status,409);
 let prd=await create('productdocs',linked);prd=await step('productdocs',prd,'submit');await denied('productdocs',prd,'approve',403);prd=await step('productdocs',prd,'approve',tokens[1]);
 let prototype=await create('productprototypes',linked);await denied('productprototypes',prototype,'submit');assert.equal((await call(`/business/productprototypes/${prototype.id}`,'PUT',{version:prototype.version,prototypeUrl:'javascript:alert(1)'},tokens[0])).status,400);
 const materialText='原型交互说明：列表、详情、权限与空态。',stream=Readable.from(Buffer.from(materialText));stream.headers={'content-type':'text/plain','x-file-name':encodeURIComponent('原型交互说明.txt')};
 const upload=await receiveMaterial(stream,owner,{business:true});t.after(()=>removeMaterialFile(upload.uploadId));
 prototype=await edit('productprototypes',prototype,{files:[upload],prototypeUrl:'/prototypes/alert-subscriptions.html'});
 assert.equal((await call(`/business/productprototypes/${prototype.id}`,'PUT',{version:prototype.version,prototypeUrl:'//evil.example/prototype'},tokens[0])).status,400);
 const downloaded=await ok(`/business/productprototypes/${prototype.id}/files/${prototype.files[0].id}`);
 assert.equal(Buffer.from(downloaded.data,'base64').toString(),materialText);
 prototype=await approve('productprototypes',prototype);
 let review=await create('productreviews',{...linked,prdId:prd.id,prototypeId:prototype.id,reviewerId:reviewer.id});review=await step('productreviews',review,'start');await denied('productreviews',review,'submit');const reviewPath=`/business/productreviews/${review.id}/transition`;
 assert.equal((await call(reviewPath,'POST',{version:review.version,action:'submit',note:'结论验收',conclusion:{conclusion:'范围已确认'}},tokens[0])).status,409);
 const unchanged=await ok(`/business/productreviews/${review.id}`);assert.equal(unchanged.version,review.version);assert.equal(unchanged.status,'active');assert.equal(unchanged.conclusion,review.conclusion);
 assert.equal((await call(reviewPath,'POST',{version:review.version,action:'submit',note:'结论验收',conclusion:{reviewerId:owner.id}},tokens[0])).status,400);
 const submitVersion=review.version;
 review=await ok(reviewPath,'POST',{version:review.version,action:'submit',note:'评审记录',conclusion:{conclusion:'范围及验收口径确认',actionItems:'无阻塞事项'}});
 assert.equal(review.conclusion,'范围及验收口径确认');assert.equal(review.status,'pending');
 assert.equal((await call(reviewPath,'POST',{version:submitVersion,action:'submit',note:'重复提交',conclusion:{conclusion:'重复',actionItems:'无'}},tokens[0])).status,409);
 assert.equal(review.prdVersion,prd.version);await denied('productreviews',review,'approve',403);review=await step('productreviews',review,'approve',tokens[1]);
 let handoff=await create('producthandoffs',{...linked,reviewId:review.id,receiverId:receiver.id});handoff=await step('producthandoffs',handoff,'submit');await denied('producthandoffs',handoff,'accept',403,tokens[1]);assert.equal((await ok(`/business/producthandoffs/${handoff.id}`,'GET',undefined,tokens[2])).id,handoff.id);handoff=await step('producthandoffs',handoff,'accept',tokens[2]);assert.equal(handoff.status,'completed');
 let experiment=await create('productexperiments',{...linked,baselineValue:10,targetValue:20,startDate:'2031-11-01'});experiment=await step('productexperiments',experiment,'start');experiment=await edit('productexperiments',experiment,{actualValue:15,sampleSize:100,result:'达成目标',findings:'口径一致'});await denied('productexperiments',experiment,'submit');const experimentPath=`/business/productexperiments/${experiment.id}/transition`;
 const previousVersion=experiment.version;
 assert.equal((await call(experimentPath,'POST',{version:experiment.version,action:'submit',note:'验证',conclusion:{actualValue:15,sampleSize:100,result:'达成目标',findings:'结果不一致'}},tokens[0])).status,409);
 assert.equal((await ok(`/business/productexperiments/${experiment.id}`)).version,previousVersion);
 assert.equal((await call(experimentPath,'POST',{version:experiment.version,action:'submit',note:'验证',conclusion:{targetValue:1}},tokens[0])).status,400);
 experiment=await ok(experimentPath,'POST',{version:experiment.version,action:'submit',note:'验证',conclusion:{actualValue:25,sampleSize:100,result:'达成目标',findings:'口径一致，达到目标'}});
 assert.equal(experiment.status,'pending');assert.equal(experiment.actualValue,25);
 assert.equal((await call(experimentPath,'POST',{version:previousVersion,action:'submit',note:'重复提交',conclusion:{actualValue:25}},tokens[0])).status,409);
 experiment=await step('productexperiments',experiment,'withdraw');
 let insufficient=await create('productexperiments',{...linked,baselineValue:20,targetValue:10,direction:'越低越好',startDate:'2031-11-01'});insufficient=await step('productexperiments',insufficient,'start');
 insufficient=await ok(`/business/productexperiments/${insufficient.id}/transition`,'POST',{version:insufficient.version,action:'submit',note:'待补样本',conclusion:{sampleSize:0,result:'样本不足',findings:'补充样本后重新验证'}});assert.equal(insufficient.status,'pending');assert.equal(insufficient.sampleSize,0);

 let retro=await create('productretrospectives',{productId:product.id,experimentId:experiment.id,followUpDate:'2031-12-10'});await denied('productretrospectives',retro,'submit');experiment=await approve('productexperiments',experiment);retro=await approve('productretrospectives',retro);assert.equal(retro.status,'completed');
 const hub=await ok(`/business-hub/requirements/${req.id}`);assert(hub.sections.find(s=>s.key==='design').records.some(r=>r.id===prd.id));
 assert((await ok(`/business-hub/productportfolio/${product.id}`)).sections.some(s=>s.records.some(r=>r.id===experiment.id)));
 const filtered=await ok('/business/productportfolio?status=active');assert(filtered.total>=2);assert.equal(filtered.statusCounts.active,filtered.total);
 prd=await step('productdocs',prd,'revise');prd=await approve('productdocs',prd);
 let stale=await create('producthandoffs',{...linked,reviewId:review.id,receiverId:receiver.id});await denied('producthandoffs',stale,'submit');
 for(const module of BUSINESS_MODULES.filter(m=>m.area==='product')){assert((await ok(`/business/${module.key}/context`)).create.allowed);assert((await ok(`/business/${module.key}`)).items.length>0);}
 // Custom roles are not silently granted product permissions; a sales-only actor cannot read product records.
 const salesRole=structuredClone(initial.roles.find(r=>(r.code||r.id)==='staff'));salesRole.id=nextId();salesRole.code='product-negative-'+suffix;salesRole.policies=Object.fromEntries(Object.entries(salesRole.policies).filter(([key])=>key==='biz_quotes'));store.put('roles',salesRole);store.put('users',{...receiver,roleIds:[salesRole.id]});
 assert.equal((await call(`/business/producthandoffs/${handoff.id}`,'GET',undefined,tokens[2])).status,404);
 store.put('users',receiver);store.remove('roles',salesRole.id);
});
