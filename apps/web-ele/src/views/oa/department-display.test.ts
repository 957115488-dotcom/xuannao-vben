import { expect, test } from 'vitest';
import { departmentDisplayRow } from './department-display';

test('Snowflake department references match name-based HR trees without changing IDs or hidden fields', () => {
  const depts = [{ id: '914704297483051499', name: '玄脑科技' }, { id: '914704297483051502', name: '财务中心' }];
  const grade = { id: '914704297512411855', deptId: depts[1]!.id, name: '会计' };
  const org = { id: '914704297512411961', parentId: depts[0]!.id, name: '财务中心' };
  const shown = departmentDisplayRow(grade, depts);
  expect(shown.deptId).toBe(org.name);
  expect(shown.id).toBe(grade.id);
  expect(grade.deptId).toBe(depts[1]!.id);
  expect(departmentDisplayRow(org, depts).parentId).toBe('玄脑科技');
  expect(departmentDisplayRow({ id: '1', deptId: '***' }, depts).deptId).toBe('***');
  expect(departmentDisplayRow({ id: '2' }, depts)).not.toHaveProperty('deptId');
});
