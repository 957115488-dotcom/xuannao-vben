import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {handleBusiness} from '../business.mjs';
import {positionPolicy} from '../position-permissions.mjs';

function setup(t) {
  const {store}=createApp({dbPath:':memory:'}); t.after(()=>store.close());
  const state=store.load(),root=state.users.find(user=>user.username==='vben');
  const staff={...state.users.find(user=>user.username==='jack'),roleIds:['product-iteration-reader']};
  store.put('roles',{id:staff.roleIds[0],tenantId:root.tenantId,enabled:true,policies:Object.fromEntries(['biz_iterations','biz_productportfolio','biz_releases','biz_requirements'].map(type=>[type,positionPolicy(type,'self',['read'])]))});
  store.put('users',staff);
  const base={tenantId:root.tenantId,deptId:root.deptId,ownerId:root.id,version:1,status:'draft',memberIds:[],files:[]};
  for(const suffix of ['a','b']){
    const ownerId=suffix==='a'?staff.id:root.id;
    store.put('hr_records',{...base,id:`product-${suffix}`,ownerId,type:'biz_productportfolio',name:`产品${suffix}`,status:'draft'});
    store.put('hr_records',{...base,id:`req-${suffix}`,ownerId,type:'biz_requirements',name:`需求${suffix}`,productId:`product-${suffix}`,status:'approved'});
    store.put('hr_records',{...base,id:`release-${suffix}`,ownerId,type:'biz_releases',name:`版本${suffix}`,code:`V-${suffix}`,requirementIds:[`req-${suffix}`],dueDate:'2031-12-31',scope:'范围',rollback:'恢复'});
    store.put('hr_records',{...base,id:`iteration-${suffix}`,ownerId,type:'biz_iterations',name:`迭代${suffix}`,productId:`product-${suffix}`,releaseId:`release-${suffix}`,startDate:'2031-01-01',dueDate:'2031-01-15',capacityHours:40,objective:'交付需求'});
  }
  const call=(key,id='',method='GET',body={},actor=root,query='')=>{
    let result; const path=`/api/business/${key}${id?'/'+id:''}`;
    assert(handleBusiness({path,method,body,url:new URL(path+query,'http://test'),state:store.load(),actor,store,send:value=>result=value}));
    return result;
  };
  return {store,root,staff,call};
}

test('iteration context counts only readable rows and offers versions by their requirement products',t=>{
  const {call,staff}=setup(t);
  const context=call('iterations','context');
  assert.equal(context.iterationProductCounts['product-a'],1);
  assert.equal(context.iterationProductCounts['product-b'],1);
  assert.deepEqual(context.relations.releaseId.find(row=>row.id==='release-a').productIds,['product-a']);
  const limited=call('iterations','context','GET',{},staff);
  assert.equal(limited.iterationProductCounts['product-a'],1);
  assert(!Object.hasOwn(limited.iterationProductCounts,'product-b'));
  assert(!limited.relations.releaseId.some(row=>row.id==='release-b'));
  const list=call('iterations','','GET',{},staff,'?businessFilters='+encodeURIComponent(JSON.stringify({productId:'product-b'})));
  assert.equal(list.total,0);
});

test('saving iterations rejects cross-product versions and preserves existing version product links',t=>{
  const {call,root}=setup(t);
  assert.throws(()=>call('iterations','iteration-a','PUT',{version:1,releaseId:'release-b'}),error=>error.status===409&&/当前产品/.test(error.message));
  const updated=call('iterations','iteration-a','PUT',{version:1,capacityHours:48});
  assert.equal(updated.capacityHours,48);
  assert.throws(()=>call('releases','release-a','PUT',{version:1,requirementIds:['req-b']}),error=>error.status===409&&/已有迭代/.test(error.message));
  const created=call('iterations','','POST',{name:'产品a下一迭代',deptId:root.deptId,productId:'product-a',releaseId:'release-a',startDate:'2031-01-16',dueDate:'2031-01-31',capacityHours:40,objective:'交付下一阶段'});
  assert.equal(created.productId,'product-a');
  assert.equal(call('iterations','context').iterationProductCounts['product-a'],2);
});

test('iteration timeline groups by visible start month, orders dates and paginates within each month',t=>{
  const {store,call,staff}=setup(t);
  const base=store.load().hr_records.find(row=>row.id==='iteration-a');
  for(let day=2;day<=23;day++)store.put('hr_records',{...base,id:`jan-${day}`,name:`时间验证${day}`,status:day%2?'completed':'active',startDate:`2031-01-${String(day).padStart(2,'0')}`,dueDate:'2031-02-15'});
  store.put('hr_records',{...base,id:'previous-year',startDate:'2030-12-31',dueDate:'2031-01-15'});
  store.put('hr_records',{...base,id:'without-date',startDate:''});
  const filter='&businessFilters='+encodeURIComponent(JSON.stringify({productId:'product-a'}));
  const grouped=call('iterations','','GET',{},staff,'?groupBy=month&size=20'+filter);
  assert.deepEqual(grouped.iterationMonths.map(group=>[group.id,group.count]),[['2030-12',1],['2031-01',23],['undated',1]]);
  assert.equal(grouped.total,25);
  const january=grouped.iterationMonths[1];
  assert.equal(january.items.length,20);
  assert.equal(january.items[0].startDate,'2031-01-01');
  assert.equal(january.items.at(-1).startDate,'2031-01-20');
  assert(january.items.some(row=>row.status==='completed'));
  assert(january.items.some(row=>row.status==='active'));
  const more=call('iterations','','GET',{},staff,'?iterationMonth=2031-01&page=2&size=20'+filter);
  assert.equal(more.total,23);
  assert.deepEqual(more.items.map(row=>row.startDate),['2031-01-21','2031-01-22','2031-01-23']);
  const searched=call('iterations','','GET',{},staff,'?groupBy=month&q='+encodeURIComponent('时间验证23')+filter);
  assert.deepEqual(searched.iterationMonths.map(group=>[group.id,group.count]),[['2031-01',1]]);
  assert.throws(()=>call('iterations','','GET',{},staff,'?iterationMonth=2031-99'),error=>error.status===400);
});

test('hidden iteration dates and other owners cannot leak through month groups',t=>{
  const {store,call,staff}=setup(t);
  const role=store.load().roles.find(row=>row.id===staff.roleIds[0]);
  role.policies.biz_iterations=positionPolicy('biz_iterations','self',['read'],['startDate']);
  store.put('roles',role);
  const grouped=call('iterations','','GET',{},staff,'?groupBy=month');
  assert.deepEqual(grouped.iterationMonths.map(group=>[group.id,group.count]),[['undated',1]]);
  assert.equal(grouped.items[0].id,'iteration-a');
  assert.equal(call('iterations','','GET',{},staff,'?iterationMonth=2031-01').total,0);
});
