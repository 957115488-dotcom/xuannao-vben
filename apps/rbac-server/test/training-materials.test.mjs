import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../server.mjs';
import { removeMaterialFile, uploadedMaterial, MAX_MATERIAL_SIZE } from '../material-files.mjs';
import http from 'node:http';

test('training files upload, persist, download, protect scope and revisions, and remove safely', async t=>{
  const {server,store}=createApp({dbPath:':memory:'});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}/api`;
  const uploads=[];
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));store.close();for(const id of uploads)removeMaterialFile(id);});
  function auth(user) {const token=randomBytes(32).toString('hex'),refresh=randomBytes(32).toString('hex'),hash=v=>createHash('sha256').update(v).digest('hex');store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(hash(token),hash(refresh),user.id,Date.now()+60_000,Date.now()+60_000);return {Authorization:`Bearer ${token}`};}
  const root=store.load().users.find(u=>u.username==='vben'),staff=store.load().users.find(u=>u.username==='jack');
  const headers=auth(root),staffHeaders=auth(staff);
  const json=(path,method,body,authorization=headers)=>fetch(base+path,{method,headers:{...authorization,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  async function upload(name,mime,body) {
    const response=await fetch(base+'/oa/training-material-uploads',{method:'POST',headers:{...headers,'Content-Type':mime,'X-File-Name':encodeURIComponent(name)},body});
    const payload=await response.json();if(payload.data?.uploadId)uploads.push(payload.data.uploadId);return {response,payload};
  }
  const bytes=Buffer.from('%PDF-1.4\ntraining sample\n');
  const {response,payload}=await upload('培训课件.pdf','application/pdf',bytes);
  assert.equal(response.status,200);const uploadId=payload.data.uploadId;
  assert.equal((await upload('伪造.pdf','application/pdf',Buffer.from('invalid'))).response.status,400);
  assert.equal((await upload('程序.exe','application/pdf',bytes)).response.status,400);
  const ppt=await upload('课件.pptx','application/vnd.openxmlformats-officedocument.presentationml.presentation',Buffer.from([80,75,3,4,0,0]));
  assert.equal(ppt.response.status,200);
  const oversized=await new Promise((resolve,reject)=>{const req=http.request(base+'/oa/training-material-uploads',{method:'POST',headers:{...headers,'Content-Type':'application/pdf','X-File-Name':'large.pdf','Content-Length':MAX_MATERIAL_SIZE+1}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);req.end();});
  assert.equal(oversized,413);
  const staffUpload=await fetch(base+'/oa/training-material-uploads',{method:'POST',headers:{...staffHeaders,'Content-Type':'application/pdf','X-File-Name':'file.pdf'},body:bytes});
  assert.equal(staffUpload.status,403);
  const plan={name:'资料测试培训',trainer:'讲师',startAt:'2026-12-05T09:00:00+08:00',endAt:'2026-12-05T10:30:00+08:00',materials:[{uploadId}]};
  assert.equal((await json('/oa/hr/training','POST',{...plan,materials:{uploadId}})).status,400);
  assert.equal((await json('/oa/hr/training','POST',{...plan,materials:[{uploadId},{uploadId}]})).status,400);
  const created=await json('/oa/hr/training','POST',plan);assert.equal(created.status,200);
  const id=(await created.json()).data.id;
  const row=()=>store.load().hr_records.find(r=>r.id===id);
  const file=JSON.parse(row().materials)[0];assert.equal(file.name,'培训课件.pdf');assert(!('fileId' in file));
  const downloadPath=`/oa/training/${id}/materials/${file.id}`;
  const downloaded=await json(downloadPath,'GET');assert.equal(downloaded.status,200);assert.deepEqual(Buffer.from((await downloaded.json()).data.data,'base64'),bytes);
  assert.equal((await json(downloadPath,'GET',undefined,staffHeaders)).status,404);
  assert.equal((await json(`/oa/training/wrong-id/materials/${file.id}`,'GET')).status,404);
  assert.equal((await json(`/oa/training-material-uploads/${uploadId}`,'DELETE')).status,409);
  assert.equal((await json('/oa/hr/training','POST',{...plan,materials:[{id:file.id}]})).status,404);
  const stale=await json(`/oa/hr/training/${id}`,'PUT',{revision:0,materials:[]});assert.equal(stale.status,409);
  assert.equal(store.load().attachments.filter(a=>a.trainingId===id).length,1);
  const role={id:'hidden-training-files',tenantId:root.tenantId,enabled:true,policies:{oa_training:{scope:'all',actions:['read'],fields:{name:{read:'full'},materials:{read:'hidden'}}}}};
  store.put('roles',role);store.put('users',{...staff,roleIds:[role.id]});
  const hiddenList=await (await json('/oa/hr/training','GET',undefined,staffHeaders)).json();assert.equal(hiddenList.data.items.some(r=>Object.hasOwn(r,'materials')),false);
  assert.equal((await json(downloadPath,'GET',undefined,staffHeaders)).status,404);
  // Simulate another tenant without granting any training access.
  store.put('users',{...staff,tenantId:'other'});assert.equal((await json(downloadPath,'GET',undefined,staffHeaders)).status,404);
  const removed=await json(`/oa/hr/training/${id}`,'PUT',{revision:row().revision,materials:[]});assert.equal(removed.status,200);
  assert.equal(store.load().attachments.filter(a=>a.trainingId===id).length,0);
  assert.throws(()=>uploadedMaterial(uploadId,root),e=>e.status===404);
  assert.equal((await json(downloadPath,'GET')).status,404);
  assert.equal((await json(`/oa/training-material-uploads/${ppt.payload.data.uploadId}`,'DELETE')).status,200);
  const batch=[];
  for(let i=0;i<22;i++) {
    const item=await upload(`培训资料-${i}.pdf`,'application/pdf',bytes);
    assert.equal(item.response.status,200);
    batch.push({uploadId:item.payload.data.uploadId});
  }
  const many=await json('/oa/hr/training','POST',{...plan,materials:batch.slice(0,21)});
  assert.equal(many.status,200);
  const manyId=(await many.json()).data.id;
  const manyRow=()=>store.load().hr_records.find(r=>r.id===manyId);
  assert.equal(JSON.parse(manyRow().materials).length,21);
  const keep=JSON.parse(manyRow().materials).map(file=>({id:file.id}));
  const expanded=await json(`/oa/hr/training/${manyId}`,'PUT',{revision:manyRow().revision,materials:[...keep,batch[21]]});
  assert.equal(expanded.status,200);
  assert.equal(JSON.parse(manyRow().materials).length,22);
  assert.equal(store.load().attachments.filter(file=>file.trainingId===manyId).length,22);
});
