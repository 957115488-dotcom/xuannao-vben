import { sortTableRows } from './table-sort.mjs';
import { filterTableRows } from './table-filters.mjs';

// Authorized, projected rows only; totals and export use the same scope.
export function filterFinanceRows(rows, departments, url) {
  const params = url.searchParams;
  const selected = params.get('deptId'),
    partner = params.get('partnerId');
  const from = params.get('from'),
    to = params.get('to');
  const ids = new Set(selected ? [selected] : []);
  if (selected && params.get('includeChildren') !== 'false') {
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
  return sortTableRows(
    filterTableRows(rows, url).filter((r) => {
      const date = r.date || r.startDate || (r.month ? `${r.month}-01` : '');
      return (
        (!selected || ids.has(r.deptId)) &&
        (!partner || r.partnerId === partner) &&
        (!from || (date && date >= from)) &&
        (!to || (date && date <= to))
      );
    }),
    url,
  );
}
