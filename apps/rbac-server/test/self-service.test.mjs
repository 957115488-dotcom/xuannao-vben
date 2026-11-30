import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../server.mjs';
import { removeMaterialFile } from '../material-files.mjs';

test('self-service roles, transitions, notifications, attachments and tenant boundaries', async t => {
  const { server, store } = createApp({ dbPath: ':memory:' });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`, uploads = [];
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close(); uploads.forEach(removeMaterialFile); });
  const root = store.load().users.find(u => u.username === 'vben'), staff = store.load().users.find(u => u.username === 'jack');
  function auth(user) { const token = randomBytes(32).toString('hex'), hash = v => createHash('sha256').update(v).digest('hex'); store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(hash(token), hash(randomBytes(32).toString('hex')), user.id, Date.now()+60_000, Date.now()+60_000); return { Authorization: `Bearer ${token}` }; }
  const rootHeaders = auth(root), staffHeaders = auth(staff);
  async function call(path, method = 'GET', body, headers = staffHeaders) { const res = await fetch(base+path, { method, headers: { ...headers, 'Content-Type':'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: res.status, data: (await res.json()).data }; }
  async function upload(name, headers) { const res = await fetch(base+'/oa/self-service-uploads', {method:'POST',headers:{...headers,'Content-Type':'application/pdf','X-File-Name':encodeURIComponent(name)},body:Buffer.from('%PDF-1.4\nself service test')}); assert.equal(res.status,200); const id=(await res.json()).data.uploadId;uploads.push(id); return {uploadId:id}; }
  const options = await call('/oa/hr/self-service/options'); assert(options.data.handlers.some(h=>h.id===root.id)); assert(!options.data.handlers.some(h=>h.id===staff.id));
  const initial = { name:'开具在职证明',requestType:'在职证明',content:'用于申请签证',handlerId:root.id };
  const api = '/oa/hr/self-service';
  for (const field of ['ownerId','submittedAt','status','result','resultMaterials','handler']) assert.equal((await call(api,'POST',{...initial,[field]:'forged'})).status,400,field);
  assert.equal((await call(api,'POST',{...initial,handlerId:staff.id})).status,400);
  const applicationFile = await upload('申请附件.pdf',staffHeaders);
  const created = await call(api,'POST',{...initial,materials:[applicationFile]}); assert.equal(created.status,200);
  const path = api+'/'+created.data.id;
  let row = (await call(path)).data;
  assert.equal(row.status,'pending'); assert.equal(row.applicant,staff.realName); assert(Number.isFinite(Date.parse(row.submittedAt))); assert(row._workflow.canEdit); assert(!row._workflow.canAccept);
  assert.equal((await call(path+'/accept','POST',{revision:row._revision,handlerId:root.id})).status,403);
  assert.equal((await call(path,'PUT',{...initial,revision:row._revision,status:'completed'})).status,400);
  const file=JSON.parse(row.materials)[0]; assert.equal((await call(path+'/materials/'+file.id)).status,200);
  assert.equal((await call(api,'POST',{...initial,materials:[{id:file.id}]})).status,404);
  const notifications=(await call('/notifications','GET',undefined,rootHeaders)).data.items;
  assert(notifications.some(n=>n.query?.serviceId===row.id));
  assert.equal((await call(path,'PUT',{...initial,content:'更新用途',revision:row._revision})).status,200);
  assert.equal((await call(path+'/accept','POST',{revision:row._revision,handlerId:root.id},rootHeaders)).status,409);
  row=(await call(path)).data;
  assert.equal((await call(path+'/accept','POST',{revision:row._revision,handlerId:root.id},rootHeaders)).status,200);
  row=(await call(path)).data; assert.equal(row.status,'processing'); assert(!row._workflow.canEdit); assert(!row._workflow.canCancel);
  assert.equal((await call(path,'PUT',{...initial,revision:row._revision})).status,403);
  assert.equal((await call(path+'/cancel','POST',{revision:row._revision})).status,403);
  assert.equal((await call(path+'/complete','POST',{revision:row._revision,result:''},rootHeaders)).status,400);
  const resultFile=await upload('在职证明.pdf',rootHeaders);
  assert.equal((await call(path+'/complete','POST',{revision:row._revision,result:'已开具，请下载证明',resultMaterials:[resultFile]},rootHeaders)).status,200);
  row=(await call(path)).data;assert.equal(row.status,'completed');assert.equal(row.result,'已开具，请下载证明');assert.equal(JSON.parse(row.history).length,4);
  assert.equal((await call(path+'/resultMaterials/'+JSON.parse(row.resultMaterials)[0].id)).status,200);
  assert.equal((await call(path+'/complete','POST',{revision:row._revision,result:'重复'},rootHeaders)).status,403);
  assert((await call('/notifications')).data.items.some(n=>n.query?.serviceId===row.id && n.message.includes('完成办理')));
  const reject=await call(api,'POST',initial), rejectPath=api+'/'+reject.data.id;
  assert.equal((await call(rejectPath+'/reject','POST',{revision:1,result:'请补充证明用途'},rootHeaders)).status,200);
  assert.equal((await call(rejectPath)).data.status,'rejected');
  const cancel=await call(api,'POST',initial), cancelPath=api+'/'+cancel.data.id;
  assert.equal((await call(cancelPath+'/cancel','POST',{revision:1})).status,200);
  assert.equal((await call(cancelPath)).data.status,'cancelled');
  assert.equal((await call(api,'GET')).data.items.every(r=>r.ownerId===staff.id),true);
  // A read-only processor cannot gain workflow rights through row visibility.
  const role={id:'service-reader',tenantId:staff.tenantId,enabled:true,policies:{oa_self_service:{scope:'all',actions:['read'],fields:{name:{read:'full'},status:{read:'full'}}}}};store.put('roles',role);store.put('users',{...staff,roleIds:[role.id]});
  assert.equal((await call(path+'/materials/'+file.id)).status,404);
  assert.equal((await call(api,'POST',initial)).status,403);
  store.put('roles', { ...role, policies: { oa_self_service: { ...role.policies.oa_self_service, actions: ['read', 'export'], fields: { name: { read: 'full' }, history: { read: 'full' }, result: { read: 'hidden' } } } } });
  const restricted = (await call(path)).data;
  assert.equal(restricted.result, undefined);
  assert(JSON.parse(restricted.history).every(event => !Object.hasOwn(event, 'note')));
  assert((await call(api+'/export')).data.every(record => !String(record.history).includes('已开具，请下载证明')));
  store.put('users',{...staff,tenantId:'foreign'});assert.equal((await call(path)).status,404);
});
