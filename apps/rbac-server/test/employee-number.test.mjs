import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextEmployeeNumber } from '../oa.mjs';

test('suggested employee numbers start at EMP0001 and use all tenant records', () => {
  assert.equal(nextEmployeeNumber({ employees: [], users: [] }, 'a'), 'EMP0001');
  const employees = [
    { tenantId: 'a', employeeNo: 'EMP0002' },
    { tenantId: 'a', employeeNo: 'emp0099', status: 'left' },
    { tenantId: 'a', employeeNo: 'CUSTOM-9000' },
    { tenantId: 'b', employeeNo: 'EMP9999' },
  ];
  assert.equal(nextEmployeeNumber({ employees, users: [] }, 'a'), 'EMP0100');
});

test('suggested employee numbers skip existing generated usernames and grow past four digits', () => {
  const prefix = (process.env.RBAC_COMPANY_CODE || 'xn').toLowerCase();
  const state = {
    employees: [{ tenantId: 'a', employeeNo: 'EMP9999' }],
    users: [{ username: `${prefix}emp10000` }, { username: `${prefix}EMP10001` }],
  };
  assert.equal(nextEmployeeNumber(state, 'a'), 'EMP10002');
  assert.equal(state.employees.length, 1);
});
