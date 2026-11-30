// A version's products come from its requirements, never from its display name.
export function iterationMonth(row) {
  return typeof row.startDate === 'string' && /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(row.startDate)
    ? row.startDate.slice(0, 7) : 'undated';
}

export function sortIterationsByDate(rows) {
  return [...rows].sort((a, b) => {
    const left = iterationMonth(a), right = iterationMonth(b);
    if (left !== right) return left === 'undated' ? 1 : right === 'undated' ? -1 : left.localeCompare(right);
    return String(a.startDate || '').localeCompare(String(b.startDate || ''))
      || String(a.dueDate || '').localeCompare(String(b.dueDate || '')) || a.id.localeCompare(b.id);
  });
}

export function releaseProductIds(state, release) {
  const requirements = new Set(Array.isArray(release?.requirementIds) ? release.requirementIds : []);
  return [...new Set(state.hr_records.filter(row => row.type === 'biz_requirements'
    && row.tenantId === release?.tenantId && requirements.has(row.id))
    .map(row => row.productId).filter(id => id && id !== '***'))];
}
