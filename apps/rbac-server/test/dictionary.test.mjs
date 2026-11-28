import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTRACT_TYPE_DICTIONARY, dictionaryItems } from '../dictionary-model.mjs';
import { handleOa } from '../oa.mjs';
import { migrateOa } from '../oa-model.mjs';
import { openStore } from '../store.mjs';

const contract = (number, contractType = '劳动合同') => ({
  contractNo: number,
  contractType,
  contractStartDate: '2026-01-01',
  contractEndDate: '2027-01-01',
  contractRemindAt: '',
});

const pdf = (number) => {
  const data = Buffer.from('%PDF-1.4\nContract dictionary test\n%%EOF');
  return {
    category: 'contract',
    name: `${number}.pdf`,
    mimeType: 'application/pdf',
    size: data.length,
    data: data.toString('base64'),
  };
};

const onboardingPdf = (number, contractType = '劳动合同') => ({
  ...pdf(number),
  contract: contract(number, contractType),
});

function setup(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  migrateOa(store);
  const state = store.load();
  const root = state.users.find((user) => user.username === 'vben');
  const employee = state.employees.find((item) => item.tenantId === root.tenantId);
  const invoke = (method, path, body, actor = root) => {
    let response;
    handleOa({
      method,
      path,
      body,
      actor,
      state: store.load(),
      store,
      url: new URL(`http://localhost${path}`),
      send: (value) => {
        response = value;
      },
    });
    return response;
  };
  return { store, root, employee, invoke };
}

test('contract type dictionary is seeded once and reads from the table', (t) => {
  const { store, root, invoke } = setup(t);
  const expected = ['劳动合同', '劳务合同', '实习协议', '保密协议', '其他合同'];
  assert.deepEqual(
    dictionaryItems(store, root.tenantId, CONTRACT_TYPE_DICTIONARY).map((item) => item.value),
    expected,
  );

  migrateOa(store);
  assert.equal(dictionaryItems(store, root.tenantId, CONTRACT_TYPE_DICTIONARY).length, expected.length);

  const response = invoke('GET', '/api/oa/dictionaries/contract_type');
  assert.deepEqual(response.items.map((item) => item.value), expected);
  const context = invoke('GET', '/api/oa/context');
  assert.deepEqual(context.dictionaries.contract_type.map((item) => item.value), expected);

  store.db
    .prepare('UPDATE data_dictionary_items SET enabled=0 WHERE tenant_id=? AND dict_type=? AND item_value=?')
    .run(root.tenantId, CONTRACT_TYPE_DICTIONARY, '其他合同');
  assert.equal(
    invoke('GET', '/api/oa/dictionaries/contract_type').items.some((item) => item.value === '其他合同'),
    false,
  );
});

test('contract saves reject values outside the dictionary', (t) => {
  const { store, employee, invoke } = setup(t);
  const before = store.load().hr_records.length;
  assert.throws(
    () => invoke('POST', '/api/oa/hr/contract', {
      records: [{
        employeeId: employee.id,
        name: '字典外合同',
        contractNo: 'DICT-BAD-1',
        contractType: '自定义合同',
        startDate: '2026-01-01',
        endDate: '2027-01-01',
        attachments: [pdf('DICT-BAD-1')],
      }],
    }),
    (error) => error.status === 400 && error.message === '合同类型无效，请从数据字典中选择',
  );
  assert.equal(store.load().hr_records.length, before);

  assert.throws(
    () => invoke('POST', '/api/oa/employees', {
      name: '字典测试员工',
      employeeNo: 'EMP-DICT-1',
      deptId: 'sales',
      status: 'active',
      attachments: [onboardingPdf('DICT-BAD-2', '自定义合同')],
    }),
    (error) => error.status === 400 && error.message === '合同类型无效，请从数据字典中选择',
  );

  const created = invoke('POST', '/api/oa/hr/contract', {
    records: [{
      employeeId: employee.id,
      name: '保密协议',
      contractNo: 'DICT-GOOD-1',
      contractType: '保密协议',
      startDate: '2026-01-01',
      endDate: '2027-01-01',
      attachments: [pdf('DICT-GOOD-1')],
    }],
  });
  assert.equal(created.ids.length, 1);
});
