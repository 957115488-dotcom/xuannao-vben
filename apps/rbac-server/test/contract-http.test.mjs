import { MATERIAL_DIRECTORY } from '../material-directory.mjs';
import { join as materialJoin } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';
import { removeMaterialFile } from '../material-files.mjs';

test('HTTP certificate save accepts attachmentId and splits additional files atomically', async (t) => {
  const { server, store } = createApp({ dbPath: ':memory:' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'vben', password: 'Vben#2026!' }),
  });
  assert.equal(login.status, 200);
  const { data } = await login.json();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${data.accessToken}` };
  const request = async (method, path, body) => {
    const response = await fetch(base + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, payload: await response.json() };
  };
  const root = store.load().users.find((user) => user.username === 'vben');
  const employee = store.load().employees.find((item) => item.tenantId === root.tenantId);
  const file = (name) => ({ name, category: 'certificate', mimeType: 'application/pdf', size: 9,
    data: Buffer.from('%PDF-1.4\n').toString('base64') });
  const created = await request('POST', '/oa/hr/contract', { records: [
    { name: '补充数据.pdf', employeeId: employee.id, attachments: [file('补充数据.pdf')] },
  ] });
  assert.equal(created.status, 200, created.payload.message);
  const id = created.payload.data.ids[0];
  const attachment = store.load().attachments.find((item) => item.contractId === id);
  const body = { name: '补充数据.pdf', employeeId: employee.id, attachmentId: attachment.id };
  const saved = await request('PUT', `/oa/hr/contract/${id}`, body);
  assert.equal(saved.status, 200, saved.payload.message);
  const invalid = await request('PUT', `/oa/hr/contract/${id}`, { ...body, unexpectedField: 'test' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.payload.message, '包含不允许写入的字段：unexpectedField');
  const probe = await request('PUT', `/oa/hr/contract/${id}`, { attachmentId: 'diagnostic-nonexistent-attachment' });
  assert.equal(probe.status, 404);
  assert.equal(probe.payload.message, '当前资料不存在');
  const replaced = await request('PUT', `/oa/hr/contract/${id}`, { ...body, attachments: [file('replacement.pdf')] });
  assert.equal(replaced.status, 200, replaced.payload.message);
  const split = await request('PUT', `/oa/hr/contract/${id}`, {
    ...body, attachments: [file('first.pdf')], records: [
      { name: 'second.pdf', employeeId: employee.id, attachments: [file('second.pdf')] },
      { name: 'third.pdf', employeeId: employee.id, attachments: [file('third.pdf')] },
    ],
  });
  assert.equal(split.status, 200, split.payload.message);
  const list = await request('GET', '/oa/hr/contract');
  const rows = list.payload.data.items.filter((row) => split.payload.data.ids.includes(row.id));
  assert.equal(rows.length, 3);
  assert(rows.every((row) => row._attachments.length === 1));

  const uploadIds = [];
  t.after(() => uploadIds.forEach(removeMaterialFile));
  const upload = async (name) => {
    const response = await fetch(`${base}/oa/material-uploads`, {
      method: 'POST',
      headers: { Authorization: headers.Authorization, 'Content-Type': 'application/pdf', 'X-File-Name': encodeURIComponent(name) },
      body: Buffer.from('%PDF-1.4\n'),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    uploadIds.push(result.data.uploadId);
    return result.data.uploadId;
  };
  const filePath = (id) => materialJoin(MATERIAL_DIRECTORY, `${id}.bin`);
  const firstUpload = await upload('stored.pdf');
  const withFile = await request('POST', '/oa/hr/contract', { records: [
    { name: 'stored.pdf', employeeId: employee.id, attachments: [{ category: 'certificate', uploadId: firstUpload }] },
  ] });
  assert.equal(withFile.status, 200, withFile.payload.message);
  const fileRecordId = withFile.payload.data.ids[0];
  const stored = store.load().attachments.find((item) => item.contractId === fileRecordId);
  assert.equal((await request('DELETE', `/oa/material-uploads/${firstUpload}`)).status, 409);
  const secondUpload = await upload('replacement-upload.pdf');
  const replacedUpload = await request('PUT', `/oa/hr/contract/${fileRecordId}`, {
    name: 'replacement-upload.pdf', attachmentId: stored.id,
    attachments: [{ category: 'certificate', uploadId: secondUpload }],
  });
  assert.equal(replacedUpload.status, 200, replacedUpload.payload.message);
  assert.equal(existsSync(filePath(firstUpload)), false);
  assert.equal(existsSync(filePath(secondUpload)), true);
  const unusedUpload = await upload('unused.pdf');
  assert.equal((await request('DELETE', `/oa/material-uploads/${unusedUpload}`)).status, 200);
  assert.equal(existsSync(filePath(unusedUpload)), false);
});
