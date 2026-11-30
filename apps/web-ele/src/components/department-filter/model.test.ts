import { expect, test } from 'vitest';
import { departmentTree, departmentScope, matchesDepartment } from './model';
const departments = [
  { id: 'root', name: '公司', parentId: '' },
  { id: 'sales', name: '销售', parentId: 'root' },
  { id: 'east', name: '华东', parentId: 'sales' },
  { id: 'other', name: '其他', parentId: '' },
];
test('department tree preserves paths, IDs and descendant scope', () => {
  expect(departmentTree(departments)[0]?.children[0]?.children[0]?.path).toBe(
    '公司 / 销售 / 华东',
  );
  expect([...departmentScope(departments, 'sales', true)]).toEqual([
    'sales',
    'east',
  ]);
  expect(matchesDepartment(departments, 'sales', false, 'east')).toBe(false);
  expect(matchesDepartment(departments, 'sales', true, '华东')).toBe(true);
  expect(matchesDepartment(departments, 'sales', true, '***')).toBe(false);
  expect(matchesDepartment(departments, 'sales', true, 'other')).toBe(false);
});
test('cycles and missing parents do not make the tree recurse forever', () => {
  expect(
    departmentTree([
      { id: 'a', name: 'A', parentId: 'b' },
      { id: 'b', name: 'B', parentId: 'a' },
      { id: 'c', name: 'C', parentId: 'missing' },
    ]),
  ).toHaveLength(3);
});
