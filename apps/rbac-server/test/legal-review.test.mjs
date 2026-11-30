import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {handleCommercialOperations} from '../commercial-operations.mjs';
import {positionPolicy} from '../position-permissions.mjs';
import {projectBusiness,BUSINESS_MODULES} from '../business-model.mjs';

test('legal review records opinions, returns pending contracts, rejects stale and unauthorized changes without signing',t=>{
 const {store}=createApp({dbPath:':memory:'});t.after(()=>store.close());
 const state=store.load(),owner=state.users.find(u=>u.username==='vben'),member=state.users.find(u=>u.username==='jack');
 const role={id:'legal-review-role',tenantId:owner.tenantId,enabled:true,name:'法务审查',policies:{biz_contracts:positionPolicy('biz_contracts','all',['read','review']),biz_contractamendments:positionPolicy('biz_contractamendments','all',['read','review'])}};
 store.put('roles',role);const lawyer={...member,id:'legal-review-user',username:'legal-review-user',roleIds:[role.id]};store.put('users',lawyer);
 const contract={id:'legal-contract',type:'biz_contracts',tenantId:owner.tenantId,ownerId:owner.id,deptId:owner.deptId,name:'待审合同',status:'pending',version:1,amount:100,history:[]};store.put('hr_records',contract);
 const call=(body,actor=lawyer)=>{let result;assert(handleCommercialOperations({path:'/api/business/contracts/legal-contract/legal-review',method:'POST',body,actor,store,send:r=>result=r}));return result;};
 assert.equal(projectBusiness(store.load(),lawyer,contract,BUSINESS_MODULES.find(m=>m.key==='contracts'))._access.legalReview,true);
 const pass=call({version:1,decision:'pass',note:'条款和履约责任已核对'});assert.equal(pass.status,'pending');assert.equal(pass.version,2);assert.equal(pass.history.at(-1).action,'法务审查通过');assert.equal(pass._access.transitions.length,0);
 assert.throws(()=>call({version:1,decision:'return',note:'旧版本'}),e=>e.status===409);
 assert.throws(()=>call({version:2,decision:'return',note:'未经授权'},member),e=>e.status===403||e.status===404);
 const returned=call({version:2,decision:'return',note:'请补充验收标准'});assert.equal(returned.status,'draft');assert.equal(returned.history.at(-1).note,'请补充验收标准');
 assert.equal(store.load().hr_records.find(r=>r.id===contract.id).amount,100);
 assert.throws(()=>call({version:3,decision:'pass',note:'修改金额',amount:1}),e=>e.status===400);
 store.put('hr_records',{...contract,ownerId:lawyer.id,version:4});assert.throws(()=>call({version:4,decision:'pass',note:'本人单据'}),e=>e.status===403);
 store.put('hr_records',{...contract,status:'effective',version:5});assert.throws(()=>call({version:5,decision:'return',note:'已生效'}),e=>e.status===409);
});
