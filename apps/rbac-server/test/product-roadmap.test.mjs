import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {handleBusiness} from '../business.mjs';

test('roadmap map keeps full product branches together and scopes groups after filtering',t=>{
 const {store}=createApp({dbPath:':memory:'});t.after(()=>store.close());
 const state=store.load(),root=state.users.find(u=>u.username==='vben'),staff=state.users.find(u=>u.username==='jack');
 for(let i=0;i<25;i++)state.hr_records.push({id:`map-${String(i).padStart(2,'0')}`,type:'biz_productroadmaps',tenantId:root.tenantId,ownerId:i<23?root.id:staff.id,deptId:i<23?root.deptId:staff.deptId,assigneeId:i<23?root.id:staff.id,memberIds:[],name:`阶段 ${i}`,productId:i<23?'product-a':'product-b',status:i===24?'pending':'draft',startDate:i===0?'2026-12-01':'2026-11-01',dueDate:'2026-12-30',version:1});
 function list(query='',actor=root){let result;const path='/api/business/productroadmaps';assert(handleBusiness({path,method:'GET',url:new URL(`${path}?${query}`,'http://local'),state,actor,store,send:value=>result=value}));return result;}
 const first=list('groupBy=product&page=1&size=20');
 assert.equal(first.total,25);assert.equal(first.items.length,23);assert.deepEqual(first.productGroups,[{id:'product-a',count:23},{id:'product-b',count:2}]);
 assert.equal(first.items.at(-1).id,'map-00');
 const second=list('groupBy=product&page=2');assert.equal(second.items.length,2);assert(second.items.every(r=>r.productId==='product-b'));
 const filtered=list('groupBy=product&status=pending');assert.equal(filtered.total,1);assert.deepEqual(filtered.productGroups,[{id:'product-b',count:1}]);assert.equal(filtered.statusCounts.all,25);
 const scoped=list('groupBy=product',staff);assert.equal(scoped.total,2);assert.deepEqual(scoped.productGroups,[{id:'product-b',count:2}]);
 const empty=list('groupBy=product&q=不存在');assert.deepEqual(empty.items,[]);assert.deepEqual(empty.productGroups,[]);
 assert.equal(list('page=1&size=20').items.length,20,'ordinary table pagination remains unchanged');
});
