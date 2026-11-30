import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateCrm,checkCrmTransition} from '../crm-rules.mjs';

const base={id:'service',type:'biz_customercare',tenantId:'tenant',customerId:'customer'};
const state={resources:[{id:'customer',type:'customer',tenantId:'tenant',status:'active'}],hr_records:[{id:'contract',type:'biz_contracts',tenantId:'tenant',customerId:'customer'},{id:'other-contract',type:'biz_contracts',tenantId:'tenant',customerId:'other'}]};
test('renewal service requires the matching customer contract; other service types do not',()=>{
  for(const category of ['业务咨询','客户投诉','满意度回访'])assert.doesNotThrow(()=>validateCrm(state,{...base,category}));
  assert.throws(()=>validateCrm(state,{...base,category:'续约维护'}),/待续约合同/);
  assert.throws(()=>validateCrm(state,{...base,category:'续约维护',contractId:'other-contract'}),/不一致/);
  assert.doesNotThrow(()=>validateCrm(state,{...base,category:'续约维护',contractId:'contract'}));
});
test('service completion requires results; satisfaction reviews require actual feedback',()=>{
  for(const key of ['submit','approve']) {
    for(const category of ['业务咨询','客户投诉','满意度回访','续约维护'])assert.throws(()=>checkCrmTransition({...base,category},{key}),/处理结果/);
    for(const satisfaction of [undefined,'待反馈',''])assert.throws(()=>checkCrmTransition({...base,category:'满意度回访',resolution:'已电话回访',satisfaction},{key}),/客户满意度/);
    for(const satisfaction of ['满意','一般','不满意'])assert.doesNotThrow(()=>checkCrmTransition({...base,category:'满意度回访',resolution:'已回访',satisfaction},{key}));
    assert.throws(()=>checkCrmTransition({...base,category:'续约维护',resolution:'协商下一轮方案'},{key}),/待续约合同/);
    assert.doesNotThrow(()=>checkCrmTransition({...base,category:'续约维护',resolution:'协商下一轮方案',contractId:'contract'},{key}));
  }
});
