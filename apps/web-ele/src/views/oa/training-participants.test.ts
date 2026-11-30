import { describe, expect, it } from 'vitest';
import {
  buildTrainingDepartmentTree,
  mergeTrainingEmployees,
} from './training-participants';

const employees = [
  { id: 'a', name: '员工甲', department: '研发中心', employeeNo: '001' },
  { id: 'b', name: '员工乙', department: '前端组', employeeNo: '002' },
  { id: 'c', name: '员工丙', department: '其他部门', employeeNo: '003' },
];
describe('training participant selection', () => {
  it('keeps department hierarchy and includes descendants exactly once', () => {
    const tree = buildTrainingDepartmentTree(
      [
        { id: 'root', name: '公司', parentId: '' },
        { id: 'rd', name: '研发中心', parentId: 'root' },
        { id: 'fe', name: '前端组', parentId: 'rd' },
        { id: 'empty', name: '空部门', parentId: 'root' },
      ],
      employees,
    );
    expect(tree[0]?.employeeIds).toEqual(['a', 'b']);
    expect(tree[0]?.children[0]?.children[0]?.employeeIds).toEqual(['b']);
    expect(tree[0]?.children).toHaveLength(1);
    expect(tree[1]?.name).toBe('其他部门');
    expect(tree[1]?.employeeIds).toEqual(['c']);
  });
  it('deduplicates cross-department selections and restores existing attendance and scores', () => {
    const existing = {
      id: 'saved-row',
      employeeId: 'b',
      name: '员工乙',
      department: '前端组',
      attendance: 'present',
      score: 92,
    };
    const added = mergeTrainingEmployees(
      [existing],
      [employees[1]!, employees[0]!, employees[1]!],
    );
    expect(added).toHaveLength(2);
    expect(added[0]).toBe(existing);
    expect(added[1]?.score).toBeNull();
    expect(
      mergeTrainingEmployees([], [employees[1]!], new Map([['b', existing]])),
    ).toEqual([existing]);
  });
  it('keeps orphan departments accessible and tolerates cyclic organization data', () => {
    const tree = buildTrainingDepartmentTree(
      [
        { id: 'rd', name: '研发中心', parentId: 'missing' },
        { id: 'fe', name: '前端组', parentId: 'fe' },
      ],
      employees,
    );
    expect(tree.flatMap((node) => node.employeeIds).sort()).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});
