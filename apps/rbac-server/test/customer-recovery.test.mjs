import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthAfter, customerRecovery, applyCustomerPoolRecovery } from '../customer-recovery.mjs';

const claim='2026-01-31T08:30:00.000Z';
const customer={id:'c1',tenantId:'t1',type:'customer',status:'active',customerPool:'专属',ownerId:'u1',customerRevision:2,customerAssignments:[{at:claim,fromName:'公海',toName:'销售甲'}]};
const now=Date.parse('2026-04-01T00:00:00Z');
const state=records=>({hr_records:records});
const activity=(fields={})=>({id:'a1',tenantId:'t1',customerId:'c1',type:'biz_salesactivities',status:'completed',outcome:'客户确认需求',completedAt:'2026-02-20T09:00:00Z',...fields});

test('one calendar month clamps month end in UTC+8, including leap years',()=>{
  assert.equal(monthAfter(claim),'2026-02-28T08:30:00.000Z');
  assert.equal(monthAfter('2024-01-31T15:59:00Z'),'2024-02-29T15:59:00.000Z');
  assert.equal(monthAfter('2026-01-31T16:00:00Z'),'2026-02-28T16:00:00.000Z');
  assert.equal(monthAfter('invalid'),undefined);
});

test('last completed follow-up restarts the deadline, plans and profile edits do not',()=>{
  assert.equal(customerRecovery(state([]),customer,now).recycleAt,monthAfter(claim));
  const records=[activity(),activity({status:'active',completedAt:'2026-03-10T09:00:00Z',nextFollowUpDate:'2030-01-01'}),activity({tenantId:'other',completedAt:'2026-03-15T00:00:00Z'}),activity({completedAt:'2027-01-01T00:00:00Z'})];
  const result=customerRecovery(state(records),{...customer,updatedAt:'2026-03-25T00:00:00Z',nextReviewDate:'2030-01-01'},now);
  assert.equal(result.lastFollowUpAt,'2026-02-20T09:00:00.000Z');
  assert.equal(result.recycleAt,'2026-03-20T09:00:00.000Z');
  records.push({type:'biz_opportunities',customerId:'c1',tenantId:'t1',followups:[{at:'2026-03-05T08:00:00Z',content:'沟通报价'},{at:'2026-03-20T08:00:00Z',content:'  '}]});
  assert.equal(customerRecovery(state(records),customer,now).recycleAt,'2026-04-05T08:00:00.000Z');
});

test('transfers keep the deadline; a new claim begins a fresh cycle; unknown baseline is preserved',()=>{
  const transferred={...customer,customerAssignments:[...customer.customerAssignments,{at:'2026-02-20T00:00:00Z',fromName:'销售甲',toName:'销售乙'}]};
  assert.equal(customerRecovery(state([]),transferred,now).recycleAt,monthAfter(claim));
  const reclaimed={...customer,customerAssignments:[...customer.customerAssignments,{at:'2026-02-28T00:00:00Z',fromName:'销售甲',toName:'公海'},{at:'2026-03-10T00:00:00Z',fromName:'公海',toName:'销售乙'}]};
  assert.equal(customerRecovery(state([activity()]),reclaimed,now).recycleAt,'2026-04-10T00:00:00.000Z');
  assert.equal(customerRecovery(state([]),{...customer,customerAssignments:[]},now),undefined);
  assert.equal(customerRecovery(state([]),{...customer,status:'archived'},now),undefined);
  assert.equal(customerRecovery(state([]),{...customer,customerPool:'公海'},now),undefined);
});

test('signed contracts exempt recovery; drafts and other tenants do not',()=>{
  const contract={type:'biz_contracts',customerId:'c1',tenantId:'t1',status:'draft'};
  assert(customerRecovery(state([contract]),customer,now).recycleAt);
  assert(customerRecovery(state([{...contract,status:'signed',tenantId:'other'}]),customer,now).recycleAt);
  for(const status of ['signed','effective','completed','terminated'])assert.equal(customerRecovery(state([{...contract,status}]),customer,now).recycleAt,'');
  assert.equal(customerRecovery(state([{...contract,history:[{action:'确认客户签署'}]}]),customer,now).signed,true);
});

test('recovery rechecks transaction state, records history once and invalidates stale claim revisions',()=>{
  let data={resources:[structuredClone(customer)],hr_records:[],users:[{id:'u1',tenantId:'t1',realName:'销售甲'}]};
  const audits=[];
  const store={load:()=>structuredClone(data),transaction:fn=>fn(),put:(_,row)=>{data.resources=[row];},audit:(...args)=>audits.push(args)};
  assert.equal(applyCustomerPoolRecovery(store,Date.parse(monthAfter(claim))-1),0);
  assert.equal(applyCustomerPoolRecovery(store,Date.parse(monthAfter(claim))),1);
  assert.equal(data.resources[0].customerPool,'公海');
  assert.equal(data.resources[0].customerRevision,3);
  assert.equal(data.resources[0].customerAssignments.at(-1).action,'超期自动回收');
  assert.equal(applyCustomerPoolRecovery(store,now),0);assert.equal(audits.length,1);
  data={...data,resources:[structuredClone(customer)]};
  store.transaction=fn=>{data.hr_records=[{type:'biz_contracts',customerId:'c1',tenantId:'t1',status:'signed'}];return fn();};
  assert.equal(applyCustomerPoolRecovery(store,now),0);
  assert.equal(data.resources[0].customerPool,'专属');
});
