export interface NoticeDepartmentNode {
  value: string;
  label: string;
  disabled: boolean;
  children: NoticeDepartmentNode[];
}

export function departmentValues(node: NoticeDepartmentNode): string[] {
  return [...new Set([
    ...(node.disabled ? [] : [node.value]),
    ...node.children.flatMap(departmentValues),
  ])];
}

export function departmentSelection(node: NoticeDepartmentNode, selected: string[]) {
  const values = departmentValues(node);
  const selectedSet = new Set(selected);
  const count = values.filter(value => selectedSet.has(value)).length;
  return {
    values,
    count,
    total: values.length,
    checked: values.length > 0 && count === values.length,
    indeterminate: count > 0 && count < values.length,
  };
}

export function toggleDepartment(node: NoticeDepartmentNode, selected: string[], checked: boolean) {
  const values = new Set(departmentValues(node));
  return checked
    ? [...new Set([...selected, ...values])]
    : selected.filter(value => !values.has(value));
}
