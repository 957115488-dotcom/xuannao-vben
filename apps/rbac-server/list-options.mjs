export function listPageSize(url) {
  const size = Number(url.searchParams.get('size'));
  return [20, 50, 100].includes(size) ? size : 20;
}
export function departmentFilter(rows, url, departments) {
  const selected = url.searchParams.get('deptId');
  if (!selected) return rows;
  const ids = new Set([selected]);
  if (url.searchParams.get('includeChildren') !== 'false') {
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
  const names = new Set(
    departments.filter((d) => ids.has(d.id)).map((d) => d.name),
  );
  const knownIds = new Set(departments.map((d) => d.id));
  // Rows must already be permission-projected. A masked field never matches.
  return rows.filter(
    (row) =>
      row.deptId &&
      row.deptId !== '***' &&
      (knownIds.has(row.deptId) ? ids.has(row.deptId) : names.has(row.deptId)),
  );
}
