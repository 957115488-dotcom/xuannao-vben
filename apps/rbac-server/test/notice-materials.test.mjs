import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../server.mjs';
import { removeMaterialFile, uploadedMaterial } from '../material-files.mjs';

test('notice attachments persist with drafts and are downloadable only by authorized readers and recipients', async t => {
  const { server, store } = createApp({ dbPath: ':memory:' });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const uploads = [];
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close(); for (const id of uploads) removeMaterialFile(id); });
  function auth(user) {
    const token = randomBytes(32).toString('hex'), refresh = randomBytes(32).toString('hex');
    const hash = value => createHash('sha256').update(value).digest('hex');
    store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(hash(token), hash(refresh), user.id, Date.now() + 60_000, Date.now() + 60_000);
    return { Authorization: `Bearer ${token}` };
  }
  const root = store.load().users.find(u => u.username === 'vben');
  const staff = store.load().users.find(u => u.username === 'jack');
  const headers = auth(root), staffHeaders = auth(staff);
  const json = (path, method = 'GET', body, authorization = headers) => fetch(base + path, { method, headers: { ...authorization, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  async function upload(name = '通知附件.pdf', data = Buffer.from('%PDF-1.4\nnotice file\n')) {
    const response = await fetch(base + '/oa/notice-material-uploads', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/pdf', 'X-File-Name': encodeURIComponent(name) }, body: data });
    const payload = await response.json();
    if (payload.data?.uploadId) uploads.push(payload.data.uploadId);
    return { response, uploadId: payload.data?.uploadId };
  }
  const first = await upload(); assert.equal(first.response.status, 200);
  assert.equal((await upload('fake.pdf', Buffer.from('invalid'))).response.status, 400);
  const employee = store.load().employees.find(e => e.ownerId === staff.id);
  const body = { name: '通知附件测试', category: '制度通知', content: '通知正文', audienceType: 'employees', audienceIds: JSON.stringify([employee.id]), materials: [{ uploadId: first.uploadId }] };
  const create = await json('/oa/hr/notice', 'POST', body); assert.equal(create.status, 200, JSON.stringify(await create.clone().json()));
  const id = (await create.json()).data.id;
  const row = () => store.load().hr_records.find(r => r.id === id);
  const file = () => JSON.parse(row().materials)[0];
  assert.equal(file().name, '通知附件.pdf'); assert(!Object.hasOwn(file(), 'fileId'));
  assert.equal(store.load().hr_records.filter(r => r.type === 'user_notification' && r.noticeId === id).length, 0);
  const path = `/oa/notice/${id}/materials/${file().id}`;
  const downloaded = await json(path); assert.equal(downloaded.status, 200);
  assert.equal(Buffer.from((await downloaded.json()).data.data, 'base64').toString(), '%PDF-1.4\nnotice file\n');
  assert.equal((await json(path, 'GET', undefined, staffHeaders)).status, 404);
  assert.equal((await json('/oa/hr/notice', 'POST', { ...body, materials: [{ id: file().id }] })).status, 404);
  assert.equal((await json(`/oa/notice-material-uploads/${first.uploadId}`, 'DELETE')).status, 409);
  const second = await upload('新版.pdf');
  assert.equal((await json(`/oa/hr/notice/${id}`, 'PUT', { materials: [{ uploadId: second.uploadId }] })).status, 200);
  assert.throws(() => uploadedMaterial(first.uploadId, root));
  assert.equal((await json(path)).status, 404);
  assert.equal((await json(`/oa/hr/notice/${id}/push`, 'POST', {})).status, 200);
  const inbox = await (await json('/notifications', 'GET', undefined, staffHeaders)).json();
  const item = inbox.data.items.find(n => n.noticeId === id); assert.ok(item);
  const detailPath = '/notifications/' + encodeURIComponent(item.id);
  const detail = await (await json(detailPath, 'GET', undefined, staffHeaders)).json();
  assert.equal(detail.data.attachments[0].name, '新版.pdf');
  const receivePath = detailPath + '/attachments/' + file().id;
  assert.equal((await json(receivePath, 'GET', undefined, staffHeaders)).status, 200);
  assert.equal((await json(receivePath)).status, 404);
  assert.equal((await json(`/oa/hr/notice/${id}`, 'PUT', { materials: [] })).status, 409);
  store.put('users', { ...staff, tenantId: 'other' });
  assert.equal((await json(receivePath, 'GET', undefined, staffHeaders)).status, 404);
});
