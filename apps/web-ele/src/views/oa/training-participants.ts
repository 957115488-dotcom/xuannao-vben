export type TrainingPerson = {
  id: string;
  employeeId?: string;
  name: string;
  department: string;
  attendance: string;
  score: number | null | undefined;
};
export type TrainingEmployee = {
  id: string;
  name: string;
  department: string;
  employeeNo: string;
};
export type TrainingDepartment = { id: string; name: string; parentId: string };
export type DepartmentNode = {
  id: string;
  name: string;
  employeeIds: string[];
  children: DepartmentNode[];
};

export function buildTrainingDepartmentTree(
  departments: TrainingDepartment[],
  employees: TrainingEmployee[],
): DepartmentNode[] {
  const nodes = new Map<string, DepartmentNode>(
    departments.map((d) => [
      d.id,
      { id: d.id, name: d.name, employeeIds: [], children: [] },
    ]),
  );
  const roots: DepartmentNode[] = [];
  for (const dept of departments) {
    const node = nodes.get(dept.id)!;
    const ancestors = new Set([dept.id]);
    let parentId = dept.parentId;
    let cyclic = false;
    while (parentId && nodes.has(parentId)) {
      if (ancestors.has(parentId)) {
        cyclic = true;
        break;
      }
      ancestors.add(parentId);
      parentId = departments.find((d) => d.id === parentId)?.parentId || '';
    }
    if (!cyclic && nodes.has(dept.parentId))
      nodes.get(dept.parentId)!.children.push(node);
    else roots.push(node);
  }
  for (const name of new Set(employees.map((e) => e.department))) {
    if (![...nodes.values()].some((node) => node.name === name)) {
      const node = {
        id: `unlisted:${name}`,
        name: name || '未分配部门',
        employeeIds: employees
          .filter((e) => e.department === name)
          .map((e) => e.id),
        children: [],
      };
      roots.push(node);
    }
  }
  function collect(node: DepartmentNode): DepartmentNode {
    node.children = node.children
      .map(collect)
      .filter((child) => child.employeeIds.length);
    node.employeeIds = [
      ...new Set([
        ...node.employeeIds,
        ...employees.filter((e) => e.department === node.name).map((e) => e.id),
        ...node.children.flatMap((child) => child.employeeIds),
      ]),
    ];
    return node;
  }
  return roots.map(collect).filter((node) => node.employeeIds.length);
}

export function mergeTrainingEmployees(
  people: TrainingPerson[],
  employees: TrainingEmployee[],
  history = new Map<string, TrainingPerson>(),
) {
  const ids = new Set(people.map((p) => p.employeeId).filter(Boolean));
  const result = [...people];
  for (const employee of employees) {
    if (ids.has(employee.id)) continue;
    ids.add(employee.id);
    result.push(
      history.get(employee.id) ?? {
        id: employee.id,
        employeeId: employee.id,
        name: employee.name,
        department: employee.department,
        attendance: 'pending',
        score: null,
      },
    );
  }
  return result;
}
