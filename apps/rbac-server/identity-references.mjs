// Keep identity deletion consistent across SQLite and MySQL, including nested
// assignments and historical OA records that are not generic business modules.
export function assertNoIdentityReferences(state, collection, record) {
  const user = collection === 'users';
  const keys = user
    ? /(?:Id|Ids)$|^(?:createdBy|updatedBy|approvedBy|reviewedBy|processedBy)$/
    : /^(?:deptId|deptIds|departmentId|departmentIds|parentId)$/;
  function references(value, key = '') {
    if (Array.isArray(value)) return value.some(item => references(item, key));
    if (value && typeof value === 'object')
      return Object.entries(value).some(([name, item]) => references(item, name));
    return keys.test(key) && value === record.id;
  }
  for (const [table, rows] of Object.entries(state)) {
    if (!Array.isArray(rows) || table === 'grants') continue;
    for (const row of rows) {
      if (row.tenantId !== record.tenantId || table === collection && row.id === record.id) continue;
      if (references(row)) throw Object.assign(new Error(user
        ? '该用户仍被业务记录、任务指派或历史办理记录引用，请先交接；需保留历史记录时请停用账号'
        : '该部门仍被组织、权限或业务记录引用，请先调整关联；需保留历史记录时不能删除'), { status: 409 });
    }
  }
}
