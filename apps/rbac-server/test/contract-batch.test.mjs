import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../store.mjs';
import { migrateOa } from '../oa-model.mjs';
import { handleOa } from '../oa.mjs';

const file = (name, category = 'contract') => ({
  name, category, mimeType: 'application/pdf', size: 9,
  data: Buffer.from('%PDF-1.4\n').toString('base64'),
});

function setup(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  migrateOa(store);
  const state = store.load();
  const root = state.users.find((user) => user.username === 'vben');
  const employee = state.employees.find((item) => item.tenantId === root.tenantId);
  const invoke = (method, path, body, actor = root) => {
    let payload;
    try {
      const url = new URL(`http://localhost${path}`);
      const handled = handleOa({ method, path: url.pathname, body, actor, state: store.load(), store,
        url, send: (data) => { payload = data; } });
      return { handled, payload };
    } catch (error) { return { error }; }
  };
  const record = (number, startDate = '2026-01-01', endDate = '2026-12-31') => ({
    employeeId: employee.id, name: number, contractNo: number, contractType: '劳动合同',
    startDate, endDate, remindAt: endDate, status: 'active', attachments: [file(`${number}.pdf`)],
  });
  return { store, root, employee, invoke, record };
}

test('an optional reminder accepts blank values on create and edit', (t) => {
  const { store, invoke, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [{ ...record('BLANK-REMINDER'), remindAt: '' }] });
  assert.ok(created.handled, String(created.error));
  const id = created.payload.ids[0];
  const attachment = store.load().attachments.find((item) => item.contractId === id);
  const updated = invoke('PUT', `/api/oa/hr/contract/${id}`, { attachmentId: attachment.id, remindAt: null });
  assert.ok(updated.handled, String(updated.error));
  assert.equal(store.load().hr_records.find((item) => item.id === id).remindAt, '');
  assert.equal(invoke('PUT', `/api/oa/hr/contract/${id}`, { attachmentId: attachment.id, remindAt: 'not-a-date' }).error?.status, 400);
});

test('list and export share keyword and status filters without hiding materials', (t) => {
  const { invoke, employee, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [
    record('FILTER-ACTIVE', '2026-01-01', '2099-12-31'),
    record('FILTER-EXPIRED', '2020-01-01', '2020-12-31'),
    { employeeId: employee.id, name: 'NEEDLE-CERT.pdf', attachments: [file('NEEDLE-CERT.pdf', 'certificate')] },
  ] });
  assert.ok(created.handled, String(created.error));
  const [activeId, expiredId, certificateId] = created.payload.ids;
  const activeRows = invoke('GET', '/api/oa/hr/contract?status=active').payload.items;
  assert(activeRows.some((row) => row.id === activeId));
  assert(activeRows.some((row) => row.id === certificateId));
  assert(!activeRows.some((row) => row.id === expiredId));
  const keywordRows = invoke('GET', '/api/oa/hr/contract/export?q=NEEDLE-CERT').payload;
  assert.equal(keywordRows.length, 1);
  assert.equal(keywordRows[0].id, certificateId);
  const statusRows = invoke('GET', '/api/oa/hr/contract/export?status=expired').payload;
  assert(statusRows.some((row) => row.id === expiredId));
  assert(statusRows.some((row) => row.id === certificateId));
  assert(!statusRows.some((row) => row.id === activeId));
});

test('contract read permission is sufficient for downloading its materials', (t) => {
  const { store, employee, invoke, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [record('CONTRACT-DOWNLOAD')] });
  assert.ok(created.handled, String(created.error));
  const attachment = store.load().attachments.find((item) => item.contractId === created.payload.ids[0]);
  const staff = store.load().users.find((user) => user.username === 'jack');
  const role = {
    id: 'contract-read-only', tenantId: staff.tenantId, name: 'Contract reader', enabled: true, system: false,
    policies: { oa_contract: { scope: 'all', actions: ['read'], fields: {
      name: { read: 'full', write: false }, employeeId: { read: 'full', write: false },
    } } },
  };
  store.put('roles', role);
  store.put('users', { ...staff, roleIds: [role.id] });
  const actor = store.load().users.find((user) => user.id === staff.id);
  const downloaded = invoke('GET', `/api/oa/employees/${employee.id}/attachments/${attachment.id}`, undefined, actor);
  assert.ok(downloaded.handled, String(downloaded.error));
  assert.equal(downloaded.payload.id, attachment.id);
  assert.equal(downloaded.payload.data, file('unused').data);
});

test('batch creates independent contracts and certificates atomically', (t) => {
  const { store, employee, invoke, record } = setup(t);
  const before = store.load();
  const duplicate = invoke('POST', '/api/oa/hr/contract', { records: [record('B-1'), record('B-1')] });
  assert.equal(duplicate.error?.status, 409);
  assert.equal(store.load().hr_records.length, before.hr_records.length);
  assert.equal(store.load().attachments.length, before.attachments.length);
  const invalid = invoke('POST', '/api/oa/hr/contract', { records: [record('B-1'), record('B-2', '2027-01-01', '2026-01-01')] });
  assert.equal(invalid.error?.status, 400);
  assert.equal(store.load().hr_records.length, before.hr_records.length);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [
    record('B-1'), record('B-2', '2027-01-01', '2028-01-01'),
    { employeeId: employee.id, name: '证书.pdf', attachments: [file('证书.pdf', 'certificate')] },
  ] });
  assert.ok(created.handled, String(created.error));
  assert.equal(created.payload.ids.length, 3);
  const rows = invoke('GET', '/api/oa/hr/contract').payload.items.filter((row) => created.payload.ids.includes(row.id));
  assert.equal(rows.length, 3);
  assert(rows.every((row) => row._attachments.length === 1));
  assert.equal(rows.find((row) => row.contractNo === 'B-1').startDate, '2026-01-01');
  assert.equal(rows.find((row) => row.contractNo === 'B-2').startDate, '2027-01-01');
  assert.equal(rows.find((row) => row.attachmentCategory === 'certificate').startDate, '');
  const certOnly = invoke('POST', '/api/oa/hr/contract', { records: [
    { employeeId: employee.id, name: '独立证书.pdf', attachments: [file('独立证书.pdf', 'certificate')] },
  ] });
  assert.ok(certOnly.handled, String(certOnly.error));
  const staff = store.load().users.find((user) => user.username === 'jack');
  assert.equal(invoke('POST', '/api/oa/hr/contract', { records: [record('DENIED')] }, staff).error?.status, 403);
});

test('edit replaces exactly the selected file and rejects grouped replacements and foreign targets', (t) => {
  const { store, invoke, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [record('E-1'), record('E-2')] });
  assert.ok(created.handled, String(created.error));
  const [firstId, secondId] = created.payload.ids;
  const before = store.load();
  const firstFile = before.attachments.find((item) => item.contractId === firstId);
  const secondFile = before.attachments.find((item) => item.contractId === secondId);
  const path = `/api/oa/hr/contract/${firstId}`;
  assert.equal(invoke('PUT', path, { attachmentId: secondFile.id, name: 'wrong' }).error?.status, 404);
  assert.equal(invoke('PUT', path, { attachmentId: firstFile.id, attachments: [file('a.pdf'), file('b.pdf')] }).error?.status, 400);
  assert.equal(invoke('PUT', path, { attachments: [file('certificate.pdf', 'certificate')] }).error?.status, 400);
  const updated = invoke('PUT', path, { attachmentId: firstFile.id, name: '更新名称', endDate: '2027-12-31', attachments: [file('replacement.pdf')] });
  assert.ok(updated.handled, String(updated.error));
  const after = store.load();
  assert.equal(after.attachments.length, before.attachments.length);
  assert.equal(after.attachments.find((item) => item.id === firstFile.id).name, 'replacement.pdf');
  assert.deepEqual(after.attachments.find((item) => item.id === secondFile.id), secondFile);
  assert.deepEqual(after.hr_records.find((item) => item.id === secondId), before.hr_records.find((item) => item.id === secondId));
});

test('multiple files in an edit replace the current file and create separate records', (t) => {
  const { store, employee, invoke, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [
    { employeeId: employee.id, name: 'original.pdf', attachments: [file('original.pdf', 'certificate')] },
    record('UNCHANGED'),
  ] });
  const [id, unrelatedId] = created.payload.ids;
  const before = store.load();
  const original = before.attachments.find((item) => item.contractId === id);
  const result = invoke('PUT', `/api/oa/hr/contract/${id}`, {
    attachmentId: original.id,
    attachments: [file('replacement.pdf', 'certificate')],
    records: [
      { employeeId: employee.id, name: 'extra.pdf', attachments: [file('extra.pdf', 'certificate')] },
      record('EXTRA-CONTRACT', '2027-01-01', '2028-01-01'),
    ],
  });
  assert.ok(result.handled, String(result.error));
  assert.equal(result.payload.ids.length, 3);
  const after = store.load();
  assert.equal(after.attachments.length, before.attachments.length + 2);
  assert.equal(after.hr_records.length, before.hr_records.length + 2);
  assert.equal(after.attachments.find((item) => item.id === original.id).name, 'replacement.pdf');
  assert.deepEqual(after.hr_records.find((item) => item.id === unrelatedId), before.hr_records.find((item) => item.id === unrelatedId));
  const rows = invoke('GET', '/api/oa/hr/contract').payload.items.filter((row) => result.payload.ids.includes(row.id));
  assert.equal(rows.length, 3);
  assert(rows.every((row) => row._attachments.length === 1));
  assert.equal(rows.find((row) => row.contractNo === 'EXTRA-CONTRACT').startDate, '2027-01-01');
});

test('failed split validation leaves the current file and all records unchanged', (t) => {
  const { store, employee, invoke, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [record('ATOMIC')] });
  const id = created.payload.ids[0];
  const before = store.load();
  const original = before.attachments.find((item) => item.contractId === id);
  const path = `/api/oa/hr/contract/${id}`;
  const body = { attachmentId: original.id, attachments: [file('replacement.pdf')] };
  const duplicate = invoke('PUT', path, { ...body, records: [record('ATOMIC')] });
  assert.equal(duplicate.error?.status, 409);
  const badDate = invoke('PUT', path, { ...body, records: [record('INVALID', '2027-01-01', '2026-01-01')] });
  assert.equal(badDate.error?.status, 400);
  const otherEmployee = before.employees.find((item) => item.tenantId === employee.tenantId && item.id !== employee.id);
  assert.ok(otherEmployee);
  const wrongEmployee = invoke('PUT', path, { ...body, records: [
    { employeeId: otherEmployee.id, name: 'wrong.pdf', attachments: [file('wrong.pdf', 'certificate')] },
  ] });
  assert.equal(wrongEmployee.error?.status, 400);
  assert.deepEqual(store.load().attachments, before.attachments);
  assert.deepEqual(store.load().hr_records, before.hr_records);
});

test('an empty legacy record accepts multiple files as separate records', (t) => {
  const { store, invoke, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [record('EMPTY')] });
  const id = created.payload.ids[0];
  const original = store.load().attachments.find((item) => item.contractId === id);
  store.remove('attachments', original.id);
  const result = invoke('PUT', `/api/oa/hr/contract/${id}`, {
    attachments: [file('first.pdf')], records: [record('SECOND')],
  });
  assert.ok(result.handled, String(result.error));
  assert.equal(result.payload.ids.length, 2);
  assert.equal(store.load().attachments.filter((item) => result.payload.ids.includes(item.contractId)).length, 2);
});

test('legacy shared records split on a single-file edit without changing sibling dates', (t) => {
  const { store, invoke, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [record('LEGACY')] });
  const id = created.payload.ids[0];
  const original = store.load().attachments.find((item) => item.contractId === id);
  store.put('attachments', { ...original, id: 'legacy-sibling', name: 'sibling.pdf' });
  assert.equal(invoke('PUT', `/api/oa/hr/contract/${id}`, { endDate: '2030-01-01' }).error?.status, 400);
  const updated = invoke('PUT', `/api/oa/hr/contract/${id}`, { attachmentId: original.id, contractNo: 'SPLIT', endDate: '2030-01-01' });
  assert.ok(updated.handled, String(updated.error));
  assert.notEqual(updated.payload.id, id);
  assert.equal(store.load().hr_records.find((item) => item.id === id).endDate, '2026-12-31');
  assert.equal(store.load().attachments.find((item) => item.id === 'legacy-sibling').contractId, id);
});

test('certificate edits are limited to that file and keep the associated contract unchanged', (t) => {
  const { store, employee, invoke, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [record('C-1'),
    { employeeId: employee.id, name: '证书.pdf', attachments: [file('证书.pdf', 'certificate')] },
  ] });
  const [contractId, certificateId] = created.payload.ids;
  const before = store.load();
  const certificate = before.attachments.find((item) => item.contractId === certificateId);
  const path = `/api/oa/hr/contract/${certificateId}`;
  assert.equal(invoke('PUT', path, { attachmentId: certificate.id, endDate: '2030-01-01' }).error?.status, 400);
  assert.equal(invoke('PUT', path, { attachmentId: certificate.id, records: [] }).error?.status, 400);
  assert.equal(invoke('PUT', path, { attachmentId: certificate.id, attachments: [file('wrong.pdf')] }).error?.status, 400);
  const result = invoke('PUT', path, { attachmentId: certificate.id, name: '新证书.pdf',
    attachments: [file('replacement.pdf', 'certificate')] });
  assert.ok(result.handled, String(result.error));
  const after = store.load();
  assert.equal(after.attachments.length, before.attachments.length);
  assert.equal(after.attachments.find((item) => item.id === certificate.id).name, '新证书.pdf');
  assert.deepEqual(after.hr_records.find((item) => item.id === contractId), before.hr_records.find((item) => item.id === contractId));
  assert.equal(invoke('GET', '/api/oa/hr/contract').payload.items.filter((row) => row.id === certificateId).length, 1);
});

test('non-contract materials can change category while contracts stay immutable', (t) => {
  const { store, employee, invoke, record } = setup(t);
  const created = invoke('POST', '/api/oa/hr/contract', { records: [record('KEEP-CONTRACT'),
    { employeeId: employee.id, name: '证书.pdf', attachments: [file('证书.pdf', 'certificate')] },
  ] });
  assert.ok(created.handled, String(created.error));
  const [contractId, materialId] = created.payload.ids;
  const before = store.load();
  const contract = before.attachments.find((item) => item.contractId === contractId);
  const material = before.attachments.find((item) => item.contractId === materialId);
  assert.equal(invoke('PUT', `/api/oa/hr/contract/${contractId}`, {
    attachmentId: contract.id, attachments: [file('contract.pdf', 'certificate')],
  }).error?.status, 400);
  const result = invoke('PUT', `/api/oa/hr/contract/${materialId}`, {
    attachmentId: material.id, attachments: [file('资料.pdf', 'other')],
  });
  assert.ok(result.handled, String(result.error));
  const after = store.load();
  const updated = after.attachments.find((item) => item.id === material.id);
  assert.equal(updated.category, 'other');
  assert.equal(updated.name, '资料.pdf');
  assert.equal(after.attachments.length, before.attachments.length);
  assert.deepEqual(after.hr_records.find((item) => item.id === contractId), before.hr_records.find((item) => item.id === contractId));
  const rows = invoke('GET', '/api/oa/hr/contract').payload.items.filter((row) => row.id === materialId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].attachmentCategory, 'other');
});
