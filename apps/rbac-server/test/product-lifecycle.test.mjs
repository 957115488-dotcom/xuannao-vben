import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {handleBusiness} from '../business.mjs';
import {BUSINESS_MODULES, transitions} from '../business-model.mjs';
import {nextId} from '../snowflake.mjs';

test('product lifecycle reflects planning, development, acceptance, delivery, pauses and termination',t=>{
 const {store}=createApp({dbPath:':memory:'});t.after(()=>store.close());
 const root=store.load().users.find(u=>u.username==='vben'),reviewer={...root,id:nextId(),username:'product-lifecycle-reviewer',realName:'验收负责人'};store.put('users',reviewer);
 function call(key,suffix='',method='GET',body,actor=root){let output;const path=`/api/business/${key}${suffix}`;assert(handleBusiness({path,method,body,url:new URL(path,'http://local'),state:store.load(),actor,store,send:value=>output=value}));return output;}
 function create(key,extra={}){const module=BUSINESS_MODULES.find(m=>m.key===key),body={name:'生命周期验证 '+nextId(),deptId:root.deptId,assigneeId:root.id};for(const f of module.fields.filter(f=>f.required&&!f.readonly&&!body[f.key]))body[f.key]=f.kind==='select'?f.options[0]:f.kind==='date'?'2031-12-01':['hours','quantity'].includes(f.kind)?0:`验证${f.label}`;return call(key,'','POST',{...body,...extra});}
 const step=(row,action,actor=root,extra={})=>call('productportfolio',`/${row.id}/transition`,'POST',{version:row.version,action,note:'模拟流程验证',...extra},actor);
 const deny=(run,status)=>assert.throws(run,error=>error.status===status);
 const context=call('productportfolio','/context');assert.deepEqual(Object.values(context.statuses),['规划中','开发中','待验收','已归档','已暂停','已作废']);
 let product=create('productportfolio',{code:'LIFECYCLE-1'});assert.equal(product.status,'draft');
 assert(product._access.writable.includes('name'));
 product=call('productportfolio',`/${product.id}`,'PUT',{version:product.version,name:'规划阶段可修改的产品'});
 const readOnly=row=>{
  assert.equal(row._access.writable.length,0,`${row.status} must be read only`);
  deny(()=>call('productportfolio',`/${row.id}`,'PUT',{version:row.version,name:'越过状态限制的编辑'}),409);
  assert.equal(store.load().hr_records.find(r=>r.id===row.id).name,row.name);
 };
 const plan=create('productroadmaps',{productId:product.id,startDate:'2031-11-01'});assert.equal(plan.productId,product.id,'planning permits PM work');
 product=step(product,'pause_planning');assert.equal(product.status,'inactive');
 readOnly(product);
 assert(!product._access.transitions.some(s=>s.key==='rework'));
 assert.equal(product._access.transitions.find(s=>s.key==='resume_planning').label,'继续');
 deny(()=>step(product,'rework'),403);
 deny(()=>step(product,'resume_development'),403);
 deny(()=>create('productroadmaps',{productId:product.id,startDate:'2031-11-01'}),409);
 const options=call('productroadmaps','/context').relations.productId;assert.equal(options.find(p=>p.id===product.id).disabled,true);
 product=step(product,'resume_planning');assert.equal(product.status,'draft');
 assert(product._access.writable.includes('name'));
 product=step(product,'start');assert.equal(product.status,'active');
 readOnly(product);
 product=step(product,'pause_development');product=step(product,'resume_development');assert.equal(product.status,'active');
 product=step(product,'submit');assert.equal(product.status,'review');
 readOnly(product);
 product=step(product,'pause_acceptance');deny(()=>step(product,'resume_planning'),403);product=step(product,'resume_acceptance');assert.equal(product.status,'review');
 deny(()=>step(product,'archive',root,{deliveryConfirmed:true}),403);
 deny(()=>step(product,'archive',reviewer),409);
 deny(()=>step(product,'archive',reviewer,{deliveryConfirmed:false}),409);
 product=step(product,'reject',reviewer);assert.equal(product.status,'active');
 product=step(product,'submit');product=step(product,'archive',reviewer,{deliveryConfirmed:true});assert.equal(product.status,'archived');
 readOnly(product);
 assert.match(product.history.at(-1).note,/已确认验收通过并交付客户/);assert.equal(product._access.writable.length,0);assert.deepEqual(product._access.transitions,[]);
 for(const action of ['rework','resume_planning','resume_development','resume_acceptance'])deny(()=>step(product,action),403);
 deny(()=>create('productroadmaps',{productId:product.id,startDate:'2031-11-01'}),409);
 for(const phase of ['draft','active','review','inactive']){
  let row=create('productportfolio',{code:`VOID-${phase}`});
  if(['active','review'].includes(phase))row=step(row,'start');if(phase==='review')row=step(row,'submit');if(phase==='inactive')row=step(row,'pause_planning');
  row=step(row,'cancel');assert.equal(row.status,'cancelled');readOnly(row);assert.deepEqual(row._access.transitions.map(s=>s.key),['rework']);deny(()=>step(row,'start'),403);
 }
 const stored=store.load().hr_records.find(r=>r.id===product.id);assert.equal(stored.status,'archived');
 // Rework is explicit for development, acceptance and voided products; paused products must continue first.
 for(const phase of ['active','review','cancelled']){
  let row=create('productportfolio',{code:`REWORK-${phase}`});
  if(['active','review'].includes(phase))row=step(row,'start');
  if(phase==='review')row=step(row,'submit');
  if(phase==='cancelled')row=step(row,'cancel');
  assert.equal(row.status,phase);readOnly(row);
  assert(row._access.transitions.some(s=>s.key==='rework'));
  const deniedActor={...root,id:nextId(),roleIds:[]};
  const persisted=store.load().hr_records.find(r=>r.id===row.id);
  assert(!transitions(store.load(),deniedActor,persisted,BUSINESS_MODULES.find(m=>m.key==='productportfolio')).some(s=>s.key==='rework'),'返工必须具有产品更新权限');
  deny(()=>step(row,'rework',root,{note:''}),400);
  const previous=structuredClone(row.history),version=row.version;
  row=step(row,'rework',root,{note:`从${phase}返工，补充产品规划`});
  assert.equal(row.status,'draft');assert(row._access.writable.includes('name'));
  assert.deepEqual(row.history.slice(0,-1),previous);
  assert.equal(row.history.at(-1).action,'返工');assert.match(row.history.at(-1).note,/补充产品规划/);
  assert(!row._access.transitions.some(s=>s.key==='rework'));
  deny(()=>step(row,'rework'),403);
  deny(()=>call('productportfolio',`/${row.id}`,'PUT',{version,name:'旧版本编辑'}),409);
  row=call('productportfolio',`/${row.id}`,'PUT',{version:row.version,name:'返工后已修改 '+phase});
  assert.equal(row.name,'返工后已修改 '+phase);
 }
 for(const [pause,resume,phase] of [['pause_development','resume_development','active'],['pause_acceptance','resume_acceptance','review']]){
  let row=step(create('productportfolio',{code:`CONTINUE-${phase}`}), 'start');
  if(phase==='review')row=step(row,'submit');
  row=step(row,pause);deny(()=>step(row,'rework'),403);readOnly(row);
  assert.deepEqual(row._access.transitions.filter(s=>s.key.startsWith('resume_')).map(s=>[s.key,s.label]),[[resume,'继续']]);
  row=step(row,resume);assert.equal(row.status,phase);readOnly(row);
  row=step(row,'rework');assert.equal(row.status,'draft');assert(row._access.writable.includes('name'));
 }
 assert.equal(call('productroadmaps',`/${plan.id}`).productId,product.id);
});
