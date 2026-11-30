export interface Department {
  id: string;
  name: string;
  parentId: string;
}
export interface DepartmentNode {
  value: string;
  label: string;
  path: string;
  children: DepartmentNode[];
}
export function departmentTree(departments: Department[]): DepartmentNode[] {
  const map = new Map(departments.map((d) => [d.id, d]));
  const nodes = new Map(
    departments.map((d) => [
      d.id,
      {
        value: d.id,
        label: d.name,
        path: d.name,
        children: [] as DepartmentNode[],
      },
    ]),
  );
  const roots: DepartmentNode[] = [];
  for (const d of departments) {
    const seen = new Set([d.id]),
      path = [d.name];
    let parent = map.get(d.parentId),
      cycle = false;
    while (parent) {
      if (seen.has(parent.id)) {
        cycle = true;
        break;
      }
      seen.add(parent.id);
      path.unshift(parent.name);
      parent = map.get(parent.parentId);
    }
    const node = nodes.get(d.id)!;
    node.path = path.join(' / ');
    if (!cycle && nodes.has(d.parentId))
      nodes.get(d.parentId)!.children.push(node);
    else roots.push(node);
  }
  return roots;
}
export function departmentScope(
  departments: Department[],
  selected: string,
  children: boolean,
): Set<string> {
  const ids = new Set<string>();
  if (!selected) return ids;
  ids.add(selected);
  if (children) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const d of departments)
        if (ids.has(d.parentId) && !ids.has(d.id)) {
          ids.add(d.id);
          changed = true;
        }
    }
  }
  return ids;
}
export function matchesDepartment(
  departments: Department[],
  selected: string,
  children: boolean,
  value: unknown,
): boolean {
  if (!selected) return true;
  if (typeof value !== 'string' || !value || value === '***') return false;
  const ids = departmentScope(departments, selected, children);
  // Existing HR records may contain a department name; new selections always use IDs.
  if (departments.some((d) => d.id === value)) return ids.has(value);
  return departments.some((d) => ids.has(d.id) && d.name === value);
}
