const fail = () => {
  throw Object.assign(new Error('表头筛选条件无效'), { status: 400 });
};
const normalize = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .trim();
function values(value) {
  if (value == null || value === '***') return [];
  if (Array.isArray(value)) return value.flatMap(values);
  if (typeof value === 'object')
    return Object.entries(value)
      .filter(([key]) => !key.startsWith('_'))
      .flatMap(([, item]) => values(item));
  return [normalize(value)];
}
// Always filter permission-projected rows before pagination and aggregation.
export function filterTableRows(rows, url) {
  const raw = url.searchParams.get('columnFilters');
  if (!raw) return rows;
  if (raw.length > 30_000) fail();
  let filters;
  try {
    filters = JSON.parse(raw);
  } catch {
    fail();
  }
  if (!Array.isArray(filters) || filters.length > 30) fail();
  for (const f of filters) {
    if (
      !f ||
      !Array.isArray(f.keys) ||
      !f.keys.length ||
      f.keys.length > 12 ||
      f.keys.some(
        (key) =>
          typeof key !== 'string' ||
          !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) ||
          key.startsWith('_') || ['constructor', 'prototype'].includes(key),
      ) ||
      typeof f.keyword !== 'string' ||
      f.keyword.length > 200 ||
      !Array.isArray(f.values) ||
      f.values.length > 500 ||
      f.values.some((v) => typeof v !== 'string' || v.length > 200) ||
      (f.rangeType !== undefined && !['number', 'date'].includes(f.rangeType)) ||
      [f.min, f.max].some(bound => bound !== undefined && (typeof bound !== 'string' || bound.length > 40 ||
        (f.rangeType === 'number' ? !bound.trim() || !Number.isFinite(Number(bound)) :
          f.rangeType !== 'date' || !/^\d{4}-\d{2}-\d{2}$/.test(bound) || Number.isNaN(Date.parse(bound))))) ||
      (f.min !== undefined && f.max !== undefined && (f.rangeType === 'number' ? Number(f.min) > Number(f.max) : f.min > f.max))
    )
      fail();
  }
  return rows.filter((row) =>
    filters.every((f) =>
      f.keys.some(
        (key) =>
          (Object.hasOwn(row, key) || key === 'attachmentNames' && Array.isArray(row._attachments)) &&
          values(key === 'attachmentNames' ? row._attachments?.map(file => file.name) : row[key]).some(
            (value) => {
              const keyword = normalize(f.keyword);
              const selected = f.values.some(alias => value === normalize(alias));
              if (!(keyword ? value.includes(keyword) || selected : !f.values.length || selected)) return false;
              if (f.min === undefined && f.max === undefined) return true;
              const candidate = f.rangeType === 'number' ? Number(value) : value.slice(0, 10);
              if (f.rangeType === 'number' && (!value.trim() || !Number.isFinite(candidate))) return false;
              if (f.rangeType === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return false;
              return (f.min === undefined || candidate >= (f.rangeType === 'number' ? Number(f.min) : f.min)) &&
                (f.max === undefined || candidate <= (f.rangeType === 'number' ? Number(f.max) : f.max));
            },
          ),
      ),
    ),
  );
}
