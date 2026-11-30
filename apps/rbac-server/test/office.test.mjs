import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { createApp } from '../server.mjs';
import { removeMaterialFile } from '../material-files.mjs';
import { seedFinance } from './fixtures/finance.mjs';
import { deliverOfficeReminders } from '../office-notifications.mjs';
import { migrateOfficeDocuments } from '../office-history.mjs';

async function fixture(t) {
  const { server, store } = createApp({ dbPath: ':memory:' });
  store.put('hr_records',{id:'test-partner',type:'fin_partner',tenantId:'demo-company',ownerId:'u-vben',deptId:'sales-east',name:'测试供应商',category:'供应商',status:'active'});
  const root = store.load().users.find((u) => u.username === 'vben');
  store.put('users', { ...root, id: 'reviewer', username: 'office-reviewer', realName: '复核人' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const uploads = [];
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
    uploads.forEach(removeMaterialFile);
  });
  const tokens = {};
  for (const id of ['u-vben', 'reviewer', 'u-jack', 'u-admin', 'u-finance']) {
    const token = randomBytes(32).toString('hex'),
      hash = (v) => createHash('sha256').update(v).digest('hex');
    tokens[id] = token;
    store.db
      .prepare('INSERT INTO sessions VALUES (?,?,?,?,?)')
      .run(
        hash(token),
        hash(randomBytes(32).toString('hex')),
        id,
        Date.now() + 300000,
        Date.now() + 300000,
      );
  }
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function call(path, method = 'GET', body, actor = 'u-vben') {
    const res = await fetch(base + path, {
      method,
      headers: { Authorization: `Bearer ${tokens[actor]}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, ...(await res.json()) };
  }
  const get = (key, id) =>
    store.load().hr_records.find((r) => r.type === 'biz_' + key && r.id === id);
  async function create(key, values, actor = 'u-vben') {
    const r = await call(
      '/business/' + key,
      'POST',
      { name: '测试' + key, deptId: 'sales-east', notes: '流程测试', ...values },
      actor,
    );
    assert.equal(r.status, 200, `${key}: ${r.message}`);
    return r.data;
  }
  async function action(key, id, action, values = {}, actor = 'u-vben', status = 200) {
    const r = await call(
      `/business/${key}/${id}/office`,
      'POST',
      { version: get(key, id).version, action, note: '已核对业务依据', ...values },
      actor,
    );
    assert.equal(r.status, status, `${key}/${action}: ${r.message}`);
    return r.data;
  }
  async function upload() {
    const r = await fetch(base + '/business/material-uploads', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens['u-vben']}`,
        'Content-Type': 'text/plain',
        'X-File-Name': 'result.txt',
      },
      body: 'test result',
    });
    assert.equal(r.status, 200);
    const file = (await r.json()).data;
    uploads.push(file.uploadId);
    return { uploadId: file.uploadId };
  }
  async function approve(key, id) {
    await action(key, id, 'submit', { reviewerId: 'reviewer' });
    await action(key, id, 'approve', {}, 'reviewer');
  }
  return { store, call, create, action, get, upload, approve };
}

test('office status tabs count all authorized matches independently of selected status and pagination', async (t) => {
  const { store, call } = await fixture(t);
  for (const [id, status, tenantId, name] of [
    ['tab-draft', 'draft', 'demo-company', '页签验收草稿'],
    ['tab-published', 'published', 'demo-company', '页签验收发布'],
    ['tab-archived', 'archived', 'demo-company', '页签验收归档'],
    ['tab-other', 'published', 'other-tenant', '页签验收隔离'],
    ['tab-unmatched', 'published', 'demo-company', '其他文件'],
  ]) store.put('hr_records', { id, status, tenantId, name, type: 'biz_officedocuments', ownerId: 'u-vben', deptId: 'sales-east' });
  const base = '/business/officedocuments?q=' + encodeURIComponent('页签验收');
  for (const status of ['', 'draft', 'published', 'archived']) {
    const result = await call(`${base}&status=${status}&size=1`);
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.statusCounts, { all: 3, draft: 1, published: 1, archived: 1 });
    assert.equal(result.data.total, status ? 1 : 3);
    assert.equal(result.data.items.length, 1);
    if (status) assert.equal(result.data.items[0].status, status);
  }
  const empty = await call(base + '&deptId=finance');
  assert.deepEqual(empty.data.statusCounts, { all: 0 });
});

test('office procurement: partial receipt, stock movements, assets, payment ceilings and immutable retries', async (t) => {
  const { store, call, create, action, get, approve } = await fixture(t);
  const supplier = await create('suppliers', {
    code: 'SUP1',
    contact: '联系人',
    phone: '13800000000',
  });
  await action('suppliers', supplier.id, 'activate');
  const stock = await create('supplies', {
    code: 'PAPER',
    unit: '包',
    location: '仓库',
    minimum: 2,
  });
  await action('supplies', stock.id, 'activate');
  const purchase = await create('purchases', {
    supplierId: supplier.id,
    buyerId: 'u-vben',
    stage: '确认下单',
    comparison: '三家比价',
    dueDate: '2030-01-01',
    items: [
      { name: '打印纸', quantity: 10, price: 20 },
      { name: '笔记本电脑', quantity: 2, price: 5000 },
    ],
  });
  await action('purchases', purchase.id, 'submit', { reviewerId: 'reviewer' });
  await action('purchases', purchase.id, 'approve', {}, 'u-vben', 403);
  await action('purchases', purchase.id, 'approve', {}, 'reviewer');
  const v = get('purchases', purchase.id).version;
  assert.equal(
    (
      await call(`/business/purchases/${purchase.id}/transition`, 'POST', {
        version: v,
        action: 'receive',
        note: '绕过新版验收',
        reference: 'x',
      })
    ).status,
    403,
  );
  const first = await action('purchases', purchase.id, 'receive', {
    lineIndex: '0',
    quantity: 6,
    disposition: 'supply',
    stockId: stock.id,
    location: '仓库',
    reference: 'RCPT1',
  });
  assert.equal(get('purchases', purchase.id).status, 'partial');
  assert.equal(first.items[0].received, 6);
  assert.equal(
    (
      await call(`/business/purchases/${purchase.id}/office`, 'POST', {
        version: v,
        action: 'receive',
        note: '重复',
        lineIndex: '0',
        quantity: 6,
        disposition: 'supply',
        stockId: stock.id,
        location: '仓库',
        reference: 'RCPT1',
      })
    ).status,
    409,
  );
  await action(
    'purchases',
    purchase.id,
    'receive',
    {
      lineIndex: '0',
      quantity: 5,
      disposition: 'supply',
      stockId: stock.id,
      location: '仓库',
      reference: 'OVER',
    },
    'u-vben',
    409,
  );
  await action('supplies', stock.id, 'issue', { userId: 'u-jack', quantity: 7 }, 'u-vben', 409);
  const issued = await action('supplies', stock.id, 'issue', { userId: 'u-jack', quantity: 2 });
  assert.equal(issued.stock, 4);
  const issue = issued.records.find((e) => e.kind === 'issue');
  await action(
    'supplies',
    stock.id,
    'returnStock',
    { issueId: issue.id, quantity: 3 },
    'u-vben',
    409,
  );
  await action('supplies', stock.id, 'returnStock', { issueId: issue.id, quantity: 1 });
  const counted = await action('supplies', stock.id, 'count', { quantity: 4 });
  assert.equal(counted.stock, 4);
  assert.equal((await call(`/business/supplies/${stock.id}`)).data.stock, 4);
  await action(
    'supplies',
    stock.id,
    'opening',
    { quantity: 100, reference: 'fake' },
    'u-jack',
    403,
  );
  await action('purchases', purchase.id, 'receive', {
    lineIndex: '0',
    quantity: 4,
    disposition: 'supply',
    stockId: stock.id,
    location: '仓库',
    reference: 'RCPT2',
  });
  await action('purchases', purchase.id, 'receive', {
    lineIndex: '1',
    quantity: 2,
    disposition: 'asset',
    location: '设备库',
    reference: 'RCPT3',
  });
  assert.equal(get('purchases', purchase.id).status, 'completed');
  const assets = store
    .load()
    .hr_records.filter((r) => r.type === 'biz_assets' && r.purchaseId === purchase.id);
  assert.equal(assets.length, 2);
  assert.equal(new Set(assets.map((a) => a.code)).size, 2);
  await action('assets', assets[0].id, 'checkout', { userId: 'u-jack', location: '工位A' });
  await action('assets', assets[0].id, 'transfer', { userId: 'u-finance', location: '工位B' });
  await action('assets', assets[0].id, 'repair');
  await action('assets', assets[0].id, 'repairDone', { amount: 99.5, reference: 'FIX1' });
  assert.equal(get('assets', assets[0].id).status, 'in_use');
  await action('assets', assets[0].id, 'returnAsset', { location: '设备库' });
  assert.equal(get('assets', assets[0].id).holderId, '');
  await action(
    'purchases',
    purchase.id,
    'requestPayment',
    { amount: 10201, dueDate: '2030-01-01',partnerId:'test-partner',subject:'6602' },
    'u-vben',
    409,
  );
  const payment = await action('purchases', purchase.id, 'requestPayment', {
    amount: 1000,partnerId:'test-partner',subject:'6602',
    dueDate: '2030-01-01',
  });
  assert.equal(payment.links.length, 1);
  const p = store
    .load()
    .hr_records.find((r) => r.type === 'fin_bill' && r.sourceId === purchase.id);
  assert.equal(
    (await call(`/finance/payables/${p.id}`, 'PUT', { version: p.version, amount: 20000 })).status,
    409,
  );
  const receipt = eventsOf(store).find(
    (e) => e.purchaseId === purchase.id && e.reference === 'RCPT3',
  );
  await action('purchases', purchase.id, 'returnPurchase', {
    receiptId: receipt.id,
    quantity: 1,
    reference: 'RET1',
  });
  assert.equal(get('purchases', purchase.id).status, 'partial');
  assert.equal(
    store
      .load()
      .hr_records.filter(
        (r) => r.type === 'biz_assets' && r.purchaseId === purchase.id && r.status === 'cancelled',
      ).length,
    1,
  );
  assert.equal(
    (await call(`/business/purchases/${purchase.id}/office`, 'GET', undefined, 'u-jack')).status,
    403,
  );
});
const eventsOf = (store) => store.load().hr_records.filter((r) => r.type === 'office_event');

test('office documents: explicit targeted push, immutable version files and recipient-only acknowledgement',async t=>{
  const {store,call,create,action}=await fixture(t);
  const doc=await create('officedocuments',{code:'ACK-DOC',category:'规章制度',edition:'v1',startDate:'2026-01-01',files:[{name:'policy.txt',data:Buffer.from('v1 policy').toString('base64')}]});
  await action('officedocuments',doc.id,'publishDocument');
  await action('officedocuments',doc.id,'draftNotice',{acknowledgement:'需要签收'});
  await action('officedocuments',doc.id,'draftNotice',{acknowledgement:'需要签收'},'u-vben',409);
  const notice=store.load().hr_records.find(r=>r.type==='oa_notice'&&r.officeDocumentId===doc.id);assert.equal(notice.status,'draft');
  assert.equal(store.load().hr_records.filter(r=>r.noticeId===notice.id&&r.type==='user_notification').length,0);
  assert.equal((await call(`/oa/hr/notice/${notice.id}/push`,'POST',{})).status,400);
  const employee=store.load().employees.find(e=>e.ownerId==='u-jack');
  assert.equal((await call(`/oa/hr/notice/${notice.id}`,'PUT',{audienceType:'employees',audienceIds:JSON.stringify([employee.id])})).status,200);
  assert.equal((await call(`/oa/hr/notice/${notice.id}`,'PUT',{materials:[]})).status,400);
  assert.equal((await call(`/oa/hr/notice/${notice.id}/push`,'POST',{})).status,200);
  const delivery=store.load().hr_records.find(r=>r.noticeId===notice.id&&r.type==='user_notification');
  const url='/notifications/'+encodeURIComponent(delivery.id);
  assert.equal((await call(url+'/acknowledge','POST',{},'reviewer')).status,404);
  assert.equal((await call(url+'/acknowledge','POST',{},'u-jack')).status,409);
  assert.equal((await call('/notifications','PUT',{operation:'remove',id:delivery.id},'u-jack')).status,409);
  await call('/notifications','PUT',{operation:'clear'},'u-jack');
  assert.equal(store.load().hr_records.find(r=>r.id===delivery.id).dismissed,false);
  const detail=await call(url,'GET',undefined,'u-jack');assert.equal(detail.data.documentEdition,'v1');assert.equal(detail.data.attachments.length,1);
  assert.equal((await call('/notifications','PUT',{operation:'read',id:delivery.id},'u-jack')).status,200);
  let receipts=(await call(`/business/officedocuments/${doc.id}/office`)).data.receipts;assert(receipts[0].readAt);assert.equal(receipts[0].acknowledgedAt,'');
  const ack=await call(url+'/acknowledge','POST',{},'u-jack');assert.equal(ack.status,200);
  assert.equal((await call(url+'/acknowledge','POST',{},'u-jack')).data.acknowledgedAt,ack.data.acknowledgedAt);
  await action('officedocuments',doc.id,'archiveDocument');
  const file=await call(url+'/attachments/'+detail.data.attachments[0].id,'GET',undefined,'u-jack');assert.equal(Buffer.from(file.data.data,'base64').toString(),'v1 policy');
  receipts=(await call(`/business/officedocuments/${doc.id}/office`)).data.receipts;assert(receipts[0].acknowledgedAt);
});

test('office meetings: calendar exposes occupancy without private titles, invitations and reminders deduplicate',async t=>{
  const {store,call,create,action}=await fixture(t);
  const room=await create('rooms',{code:'CALENDAR',capacity:10,location:'总部',openTime:'00:00',closeTime:'23:59'});await action('rooms',room.id,'activate');
  const day='2030-04-01',meeting=await create('meetings',{roomId:room.id,attendeeCount:2,startAt:day+'T09:00:00+08:00',endAt:day+'T10:00:00+08:00',memberIds:['u-jack'],name:'邀请会议'});
  await action('meetings',meeting.id,'reserve');
  const privateMeeting=await create('meetings',{roomId:room.id,attendeeCount:2,startAt:day+'T10:00:00+08:00',endAt:day+'T11:00:00+08:00',name:'不能泄露的会议',memberIds:[]});await action('meetings',privateMeeting.id,'reserve');
  const calendar=await call(`/business/meetings/calendar?from=${day}&to=${day}`,'GET',undefined,'u-jack');assert.equal(calendar.status,200,calendar.message);
  assert(calendar.data.events.some(e=>e.id===meeting.id&&e.name==='邀请会议'));
  assert(calendar.data.events.some(e=>e.name==='已占用'&&!e.id));assert(!JSON.stringify(calendar.data).includes('不能泄露'));
  const now=Date.parse(day+'T08:45:00+08:00');deliverOfficeReminders(store,now);
  const before=store.load().hr_records.filter(r=>r.type==='user_notification').length;assert(before>0);
  assert.equal(deliverOfficeReminders(store,now),0);assert.equal(store.load().hr_records.filter(r=>r.type==='user_notification').length,before);
  assert(store.load().hr_records.some(r=>r.type==='user_notification'&&r.ownerId==='u-jack'&&r.title==='会议即将开始'));
  await action('meetings',meeting.id,'cancel');assert(store.load().hr_records.some(r=>r.type==='user_notification'&&r.ownerId==='u-jack'&&r.title==='会议预约已取消'));
});

test('office historical documents: migration retains originals and follows legacy field permissions',async t=>{
  const {store,call}=await fixture(t);
  const old=store.load().resources.find(r=>r.id==='document-3');assert(old);
  const before=store.load().hr_records.filter(r=>r.legacyResourceId).length;migrateOfficeDocuments(store);assert.equal(store.load().hr_records.filter(r=>r.legacyResourceId).length,before);
  const archived=store.load().hr_records.find(r=>r.legacyResourceId===old.id);assert.equal(archived.category,'历史档案');assert.equal(archived.status,'archived');assert.deepEqual(store.load().resources.find(r=>r.id===old.id),old);
  const detail=await call('/business/officedocuments/'+encodeURIComponent(archived.id),'GET',undefined,'u-jack');assert.equal(detail.status,200);assert.equal(detail.data.name,old.name);assert(!Object.hasOwn(detail.data,'deptId'));
  assert.equal((await call(`/business/officedocuments/${encodeURIComponent(archived.id)}/office`,'GET',undefined,'u-jack')).status,403);
});

test('office requisitions: employee scope, partial issue, acknowledgement and no duplicate fulfilment', async t => {
  const {store,call,create,action,get}=await fixture(t);
  const stock=await create('supplies',{code:'REQ-PAPER',unit:'包',location:'库房',minimum:2});
  await action('supplies',stock.id,'activate');await action('supplies',stock.id,'opening',{quantity:10,reference:'OPEN'});
  const req=await create('requisitions',{category:'办公用品',stockId:stock.id,quantity:5,dueDate:'2030-01-01'},'u-jack');
  await action('requisitions',req.id,'submit',{reviewerId:'reviewer'},'u-jack');
  await action('requisitions',req.id,'approve',{},'reviewer');
  await action('requisitions',req.id,'fulfillRequest',{quantity:2},'u-jack',403);
  await action('requisitions',req.id,'fulfillRequest',{quantity:2});
  assert.equal(get('requisitions',req.id).status,'partial');
  await action('requisitions',req.id,'confirmReceipt',{confirmed:true},'u-jack');
  assert.equal(get('requisitions',req.id).confirmedQuantity,2);
  await action('requisitions',req.id,'fulfillRequest',{quantity:4},'u-vben',409);
  await action('requisitions',req.id,'fulfillRequest',{quantity:3});
  await action('requisitions',req.id,'confirmReceipt',{confirmed:true},'reviewer',403);
  await action('requisitions',req.id,'confirmReceipt',{confirmed:true},'u-jack');
  await action('requisitions',req.id,'fulfillRequest',{quantity:1},'u-vben',403);
  assert.equal(get('requisitions',req.id).status,'completed');
  assert.equal((await call(`/business/supplies/${stock.id}/office`)).data.stock,5);
  const asset=await create('assets',{code:'REQ-PC',category:'电脑',amount:100,location:'库房'});
  await action('assets',asset.id,'activateAsset',{custodianId:'u-vben',location:'库房'});
  const ar=await create('requisitions',{category:'资产',quantity:1,dueDate:'2030-01-01'},'u-jack');
  await action('requisitions',ar.id,'submit',{reviewerId:'reviewer'},'u-jack');await action('requisitions',ar.id,'approve',{},'reviewer');
  await action('requisitions',ar.id,'fulfillRequest',{assetId:asset.id,location:'员工工位'});
  assert.equal(get('assets',asset.id).holderId,'u-jack');
  await action('requisitions',ar.id,'confirmReceipt',{confirmed:true},'u-jack');
});

test('office contracts: plans, seal result return and finance settlement are one linked flow',async t=>{
  const {store,call,create,action,get,approve,upload}=await fixture(t);seedFinance(store);
  const supplier=await create('suppliers',{code:'PLAN-SUP',contact:'物业',phone:'13800000000'});await action('suppliers',supplier.id,'activate');
  const contract=await create('officecontracts',{code:'PLAN-C',category:'物业',supplierId:supplier.id,startDate:'2026-01-01',endDate:'2030-12-31',amount:100,remindDays:30,handlerId:'u-vben',files:[{name:'contract.txt',data:Buffer.from('contract').toString('base64')}]});await approve('officecontracts',contract.id);
  await action('officecontracts',contract.id,'addPlan',{name:'本期物业验收',amount:100,dueDate:'2030-01-01',handlerId:'u-vben'});
  await action('officecontracts',contract.id,'addPlan',{name:'超额',amount:1,dueDate:'2030-01-01',handlerId:'u-vben'},'u-vben',409);
  const plan=get('officecontracts',contract.id).paymentPlans[0];
  await action('officecontracts',contract.id,'requestPayment',{planId:plan.id,partnerId:'test-partner',subject:'6602',amount:100,dueDate:'2030-01-01'},'u-vben',403);
  await action('officecontracts',contract.id,'acceptPlan',{planId:plan.id,files:[await upload()]});
  await action('officecontracts',contract.id,'requestPayment',{planId:plan.id,partnerId:'test-partner',subject:'6602',amount:100,dueDate:'2030-01-01'});
  await action('officecontracts',contract.id,'closeContract',{},'u-vben',409);
  let bill=store.load().hr_records.find(r=>r.type==='fin_bill'&&r.sourceId===contract.id);
  async function fin(section,id,op,actor='u-vben') {const row=store.load().hr_records.find(r=>r.id===id);const res=await call(`/finance/${section}/${id}/${op}`,'POST',{version:row.version,note:'验收测试'},actor);assert.equal(res.status,200,res.message);return res.data;}
  await fin('payables',bill.id,'submit');await fin('payables',bill.id,'approve','reviewer');await fin('payables',bill.id,'post');
  const account=store.load().hr_records.find(r=>r.type==='fin_account'&&r.status==='active');
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
  const payment=await call('/finance/payments','POST',{requestId:'office-plan-payment',name:'合同实际付款',date:today,direction:'付款',partnerId:'test-partner',accountId:account.id,amount:100,reference:'OFFICE-PLAN-PAY',cashflow:'经营',notes:'核销物业费',allocations:[{billId:bill.id,amount:100}]});assert.equal(payment.status,200,payment.message);
  await fin('payments',payment.data.id,'submit');await fin('payments',payment.data.id,'approve','reviewer');await fin('payments',payment.data.id,'post');
  const detail=await call(`/business/officecontracts/${contract.id}/office`);assert.equal(detail.data.finance.paid,100);assert.equal(detail.data.plans[0].paid,100);
  const seal=await create('sealregister',{code:'PLAN-SEAL',category:'合同章',custodianId:'u-vben',location:'保险柜'});await action('sealregister',seal.id,'activate');
  await action('officecontracts',contract.id,'contractSeal',{sealId:seal.id,quantity:2});
  const use=store.load().hr_records.find(r=>r.type==='biz_seals'&&r.contractId===contract.id);assert.equal(use.files.length,2);
  await approve('seals',use.id);await action('seals',use.id,'stamp',{reference:'STAMP-PLAN',files:[await upload()]});
  assert.equal(get('officecontracts',contract.id).files.length,3);
  await action('officecontracts',contract.id,'closeContract');assert.equal(get('officecontracts',contract.id).status,'completed');
});

test('office handovers: preparation before entry, assigned tasks and HR feedback',async t=>{
  const {store,call,action,get}=await fixture(t);
  const hr={id:'future-onboard',type:'oa_onboarding',tenantId:'demo-company',ownerId:'u-jack',deptId:'sales-east',name:'待入职员工',startDate:'2030-01-01',position:'销售',status:'pending'};store.put('hr_records',hr);
  assert.equal((await call('/business/handovers/sync','POST',{})).status,200);
  const h=store.load().hr_records.find(r=>r.sourceKey==='onboard:'+hr.id);assert(h);
  await action('handovers',h.id,'startHandover');
  await action('handovers',h.id,'assignTask',{taskId:'item-0',handlerId:'u-jack',dueDate:'2030-01-01'});
  assert.equal((await call(`/business/handovers/${h.id}/office`,'GET',undefined,'u-jack')).status,200);
  await action('handovers',h.id,'completeTask',{taskId:'item-1',confirmed:true},'u-jack',400);
  await action('handovers',h.id,'completeTask',{taskId:'item-0',confirmed:true},'u-jack');
  await action('handovers',h.id,'completeHandover',{confirmed:true},'u-vben',409);
  for(const task of get('handovers',h.id).tasks.filter(t=>t.status!=='completed'))await action('handovers',h.id,'completeTask',{taskId:task.id,confirmed:true});
  await action('handovers',h.id,'completeHandover',{confirmed:true});
  assert.equal(store.load().hr_records.find(r=>r.id===hr.id).adminHandoverStatus,'已完成');
  assert.equal((await call('/business/handovers/sync','POST',{})).status,200);
  assert.equal(store.load().hr_records.filter(r=>r.sourceKey==='onboard:'+hr.id).length,1);
  store.put('hr_records',{id:'future-candidate',type:'oa_recruitment',tenantId:'demo-company',ownerId:'u-vben',deptId:'sales-east',name:'尚未建账号候选人',stage:'offered'});
  await call('/business/handovers/sync','POST',{});
  const preparation=store.load().hr_records.find(r=>r.sourceKey==='candidate:future-candidate');assert(preparation);assert.equal(preparation.employeeUserId,'');
  await action('handovers',preparation.id,'startHandover',{},'u-vben',400);
  await action('handovers',preparation.id,'scheduleHandover',{handlerId:'u-vben',dueDate:'2030-01-01'});
  await action('handovers',preparation.id,'startHandover');
  assert.equal(store.load().hr_records.find(r=>r.id==='future-candidate').adminHandoverStatus,'办理中');
});

test('office handover sync is permission scoped and idempotent', async (t) => {
  const { store, call } = await fixture(t);
  const employee = store.load().employees.find(e => e.ownerId === 'u-jack');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
  store.put('employees', { ...employee, status: 'probation', joinDate: today });
  assert.equal((await call('/business/handovers/sync', 'POST', {}, 'u-jack')).status, 403);
  const first = await call('/business/handovers/sync', 'POST', {});
  assert.equal(first.status, 200);
  assert(first.data.created >= 1);
  const second = await call('/business/handovers/sync', 'POST', {});
  assert.equal(second.status, 200);
  assert.equal(second.data.created, 0);
  assert.equal(store.load().hr_records.filter(r => r.type === 'biz_handovers' && r.sourceKey === `join:${employee.id}:${today}`).length, 1);
});

test('office resources: booking conflicts, room limits, service assignment and employee acceptance', async (t) => {
  const { call, create, action, get } = await fixture(t);
  const room = await create('rooms', {
    code: 'R1',
    location: '一楼',
    capacity: 6,
    openTime: '09:00',
    closeTime: '18:00',
  });
  await action('rooms', room.id, 'activate');
  const make = (values) =>
    create('meetings', {
      roomId: room.id,
      startAt: '2030-01-01T10:00:00+08:00',
      endAt: '2030-01-01T11:00:00+08:00',
      attendeeCount: 4,
      ...values,
    });
  const one = await make({}),
    two = await make({ name: '另一场会议' });
  await action('meetings', one.id, 'reserve');
  await action('meetings', two.id, 'reserve', {}, 'u-vben', 409);
  await action('rooms', room.id, 'deactivate', {}, 'u-vben', 409);
  assert.equal(
    (
      await call(`/business/rooms/${room.id}`, 'PUT', {
        version: get('rooms', room.id).version,
        capacity: 2,
      })
    ).status,
    400,
  );
  await action('meetings', one.id, 'cancel');
  await action('meetings', two.id, 'reserve');
  const large = await make({
    attendeeCount: 10,
    startAt: '2030-01-01T12:00:00+08:00',
    endAt: '2030-01-01T13:00:00+08:00',
  });
  await action('meetings', large.id, 'reserve', {}, 'u-vben', 400);
  const service = await create(
    'services',
    { category: '设备维修', priority: '紧急', dueDate: '2030-01-01' },
    'u-jack',
  );
  await action('services', service.id, 'assign', { handlerId: 'u-finance', dueDate: '2030-01-02' });
  assert.equal(
    (
      await call(
        `/business/services/${service.id}`,
        'PUT',
        { version: get('services', service.id).version, handlerId: 'u-jack' },
        'u-jack',
      )
    ).status,
    400,
  );
  await action('services', service.id, 'resolve', {}, 'u-finance');
  await action('services', service.id, 'confirm', {}, 'u-vben', 403);
  await action('services', service.id, 'reopen', {}, 'u-jack');
  await action('services', service.id, 'resolve', {}, 'u-finance');
  await action('services', service.id, 'confirm', {}, 'u-jack');
  assert.equal(get('services', service.id).status, 'completed');
});

test('office records: seal custody, document versions, contract renewal and departure clearance', async (t) => {
  const { store, call, create, action, get, upload, approve } = await fixture(t);
  const seal = await create('sealregister', {
    code: 'S1',
    category: '公章',
    custodianId: 'u-vben',
    location: '保险柜',
  });
  await action('sealregister', seal.id, 'activate');
  const request = await create('seals', {
    sealId: seal.id,
    document: '协议',
    category: '公章',
    quantity: 1,
    purpose: '签约',
    files: [{ name: 'agreement.txt', data: Buffer.from('contract').toString('base64') }],
  });
  await approve('seals', request.id);
  await action('seals', request.id, 'borrowSeal', { userId: 'u-jack', dueDate: '2030-01-01' });
  await action('sealregister', seal.id, 'deactivate', {}, 'u-vben', 409);
  const handover = await create('handovers', {
    employeeUserId: 'u-jack',
    category: '离职交接',
    dueDate: '2030-01-01',
    handlerId: 'u-vben',
    checklist: '电脑归还\n门禁卡回收',
  });
  await action('handovers', handover.id, 'startHandover');
  await action('handovers', handover.id, 'completeHandover', { confirmed: true }, 'u-vben', 409);
  await action('seals', request.id, 'returnSeal', {
    reference: 'RETURN1',
    files: [await upload()],
  });
  for(const task of get('handovers',handover.id).tasks) await action('handovers',handover.id,'completeTask',{taskId:task.id,confirmed:true});
  await action('handovers', handover.id, 'completeHandover', { confirmed: true });
  const doc = await create('officedocuments', {
    code: 'DOC1',
    category: '规章制度',
    edition: '1.0',
    startDate: '2026-01-01',
    files: [{ name: 'policy.txt', data: Buffer.from('v1').toString('base64') }],
  });
  await action('officedocuments', doc.id, 'publishDocument');
  assert.equal(
    (
      await call(`/business/officedocuments/${doc.id}`, 'PUT', {
        version: get('officedocuments', doc.id).version,
        name: '篡改生效版',
      })
    ).status,
    409,
  );
  await action('officedocuments', doc.id, 'reviseDocument', {
    edition: '2.0',
    startDate: '2026-01-01',
  });
  const next = store.load().hr_records.find((r) => r.previousId === doc.id);
  await action('officedocuments', next.id, 'publishDocument', {}, 'u-vben', 400);
  const update = await call(`/business/officedocuments/${next.id}`, 'PUT', {
    version: next.version,
    files: [{ name: 'policy.txt', data: Buffer.from('v2').toString('base64') }],
  });
  assert.equal(update.status, 200);
  await action('officedocuments', next.id, 'publishDocument');
  assert.equal(get('officedocuments', doc.id).status, 'archived');
  assert.equal(get('officedocuments', next.id).status, 'published');
  const supplier = await create('suppliers', {
    code: 'SC',
    contact: '联系人',
    phone: '13800000000',
  });
  await action('suppliers', supplier.id, 'activate');
  const contract = await create('officecontracts', {
    code: 'C1',
    category: '物业',
    supplierId: supplier.id,
    startDate: '2026-01-01',
    endDate: '2026-11-01',
    amount: 10000,
    remindDays: 30,
    handlerId: 'u-vben',
  });
  await approve('officecontracts', contract.id);
  assert((await call(`/business/officecontracts/${contract.id}/office`)).data.messages.length);
  await action('officecontracts', contract.id, 'renewContract', {
    code: 'C2',
    startDate: '2026-11-02',
    endDate: '2027-11-01',
    amount: 11000,
  });
  assert(store.load().hr_records.some((r) => r.renewalOf === contract.id && r.status === 'draft'));
});

test('draft office masters can stop and asset or document drafts can void without stock movement', async (t) => {
 const {store,create,action,get}=await fixture(t);
 const stock=await create('supplies',{code:'VOID-STOCK',unit:'包',location:'库房',minimum:1});
 await action('supplies',stock.id,'deactivate');
 assert.equal(get('supplies',stock.id).status,'inactive');
 const asset=await create('assets',{code:'VOID-PC',category:'电脑',amount:100,location:'库房'});
 await action('assets',asset.id,'cancel');
 assert.equal(get('assets',asset.id).status,'cancelled');
 const doc=await create('officedocuments',{code:'VOID-DOC',category:'规章制度',edition:'v1',startDate:'2026-01-01',files:[{name:'draft.txt',data:Buffer.from('draft').toString('base64')}]});
 await action('officedocuments',doc.id,'cancel');
 assert.equal(get('officedocuments',doc.id).status,'cancelled');
});
