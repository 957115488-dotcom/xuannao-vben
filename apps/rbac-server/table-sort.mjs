const invalid = () => {
  throw Object.assign(new Error('表头排序条件无效'), { status: 400 });
};
const collator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base',
});
function compare(a, b, direction) {
  const empty = (value) => value == null || value === '' || value === '—';
  if (empty(a) || empty(b))
    return empty(a) === empty(b) ? 0 : empty(a) ? 1 : -1;
  const number = (value) =>
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    /^-?\d+(\.\d+)?$/.test(String(value))
      ? Number(value)
      : NaN;
  const na = number(a),
    nb = number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return (na - nb) * direction;
  const date = (value) =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)
      ? Date.parse(value)
      : NaN;
  const da = date(a),
    db = date(b);
  if (Number.isFinite(da) && Number.isFinite(db)) return (da - db) * direction;
  return collator.compare(String(a), String(b)) * direction;
}
// Sort only authorized, field-projected rows, before pagination or export.
export function sortTableRows(rows, url) {
  const raw = url.searchParams.get('columnSort');
  if (!raw) return rows;
  if (raw.length > 1_000_000) invalid();
  let sort;
  try {
    sort = JSON.parse(raw);
  } catch {
    invalid();
  }
  if (
    !sort ||
    !['asc', 'desc'].includes(sort.order) ||
    !Array.isArray(sort.keys) ||
    !sort.keys.length ||
    sort.keys.length > 12 ||
    sort.keys.some(
      (key) =>
        typeof key !== 'string' ||
        !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) ||
        ['_access', '__proto__', 'constructor', 'prototype'].includes(key),
    )
  )
    invalid();
  if (
    sort.labels &&
    (typeof sort.labels !== 'object' ||
      Array.isArray(sort.labels) ||
      Object.keys(sort.labels).length > 5000 ||
      Object.values(sort.labels).some(
        (v) => typeof v !== 'string' || v.length > 500,
      ))
  )
    invalid();
  const value = (row, key) => {
    const raw = Object.hasOwn(row, key) ? row[key] : null;
    return raw != null && sort.labels && Object.hasOwn(sort.labels, String(raw))
      ? sort.labels[String(raw)]
      : raw;
  };
  return [...rows].sort((a, b) => {
    for (const key of sort.keys) {
      const result = compare(
        value(a, key),
        value(b, key),
        sort.order === 'asc' ? 1 : -1,
      );
      if (result) return result;
    }
    return 0;
  });
}
