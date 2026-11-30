import { expect, test } from 'vitest';
import { employeeFieldRequired } from './employee-validation';

test('new employees still require personal information and a grade', () => {
  for (const field of ['name', 'phone', 'birthDate', 'idNumber', 'emergencyContact', 'emergencyContactPhone', 'gradeId'])
    expect(employeeFieldRequired(field, null)).toBe(true);
  expect(employeeFieldRequired('notes', null)).toBe(false);
});

test('missing historical personal information does not block unrelated maintenance', () => {
  for (const field of ['phone', 'birthDate', 'idNumber', 'emergencyContact', 'emergencyContactPhone'])
    expect(employeeFieldRequired(field, { name: '陈思远', phone: '' })).toBe(false);
  expect(employeeFieldRequired('name', {})).toBe(true);
  expect(employeeFieldRequired('deptId', {})).toBe(true);
});

test('previously supplied required information cannot be cleared', () => {
  expect(employeeFieldRequired('phone', { phone: '123' })).toBe(true);
  expect(employeeFieldRequired('idNumber', { idNumber: 'ABC' })).toBe(true);
  expect(employeeFieldRequired('notes', { notes: '岗位说明' })).toBe(false);
});
