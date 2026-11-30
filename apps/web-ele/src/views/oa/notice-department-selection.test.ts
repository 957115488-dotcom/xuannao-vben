import { describe, expect, it } from 'vitest';
import { departmentSelection, toggleDepartment, type NoticeDepartmentNode } from './notice-department-selection';

const root: NoticeDepartmentNode = {
  value: '公司', label: '公司', disabled: false,
  children: [
    { value: '中心', label: '中心', disabled: true, children: [
      { value: '部门甲', label: '部门甲', disabled: false, children: [] },
      { value: '部门乙', label: '部门乙', disabled: false, children: [] },
    ] },
  ],
};
describe('notice department cascade selection', () => {
  it('selects parent recipients and descendants, skipping empty grouping nodes', () => {
    expect(toggleDepartment(root, [], true)).toEqual(['公司', '部门甲', '部门乙']);
    expect(departmentSelection(root, ['公司', '部门甲', '部门乙'])).toMatchObject({ checked: true, count: 3, total: 3 });
  });
  it('supports partial selection and selecting a grouping node without direct recipients', () => {
    const selected = toggleDepartment(root.children[0]!, ['其他公司'], true);
    expect(departmentSelection(root, selected)).toMatchObject({ checked: false, indeterminate: true, count: 2, total: 3 });
    expect(toggleDepartment(root, selected, false)).toEqual(['其他公司']);
  });
  it('unchecking a child updates counts without dropping the parent’s direct recipients', () => {
    const selected = toggleDepartment(root.children[0]!.children[0]!, toggleDepartment(root, [], true), false);
    expect(selected).toEqual(['公司', '部门乙']);
    expect(departmentSelection(root, selected)).toMatchObject({ indeterminate: true, count: 2, total: 3 });
    expect(toggleDepartment(root, selected, true)).toHaveLength(3);
  });
});
