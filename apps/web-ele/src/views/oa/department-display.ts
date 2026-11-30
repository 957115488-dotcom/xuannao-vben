type Department = { id: string; name: string };

// These HR editors group by human-readable names. Keep IDs in the API/database,
// and create display copies without changing entity IDs or permission metadata.
export function departmentDisplayRow<T extends Record<string, any>>(
  row: T,
  departments: Department[],
  keys = ['deptId', 'parentId'],
): T {
  const result = { ...row };
  for (const key of keys) {
    if (!Object.hasOwn(row, key)) continue;
    const department = departments.find(d => d.id === row[key]);
    if (department) Object.assign(result, { [key]: department.name });
  }
  return result;
}
