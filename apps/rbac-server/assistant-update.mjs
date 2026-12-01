import { createHash } from 'node:crypto';
import { projectResource, rulesFor, writableFields } from './engine.mjs';
import { validateResourceBusiness } from './resource-business.mjs';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function prepareCustomerUpdate(state, actor, query, fields) {
  const rows = state.resources
    .filter((r) => r.type === 'customer' && r.tenantId === actor.tenantId)
    .filter((r) => (query ? r.name === query : r.ownerId === actor.id))
    .filter((r) => projectResource(state, actor, r)?.name === r.name);
  if (rows.length !== 1)
    fail(
      400,
      rows.length > 0
        ? '匹配到多个客户，请告诉我要补全哪家公司的全称。'
        : '没有找到可编辑的客户，请提供客户全称。',
    );
  const row = rows[0],
    view = projectResource(state, actor, row);
  const writable = writableFields(rulesFor(state, actor, row, 'update')).filter(
    (key) => view._access.fields[key] === 'full',
  );
  if (writable.length === 0)
    fail(403, '你可以查看这家客户，但没有修改资料的权限。');
  return {
    customer: {
      ...Object.fromEntries(
        fields
          .filter(
            (key) => writable.includes(key) && typeof view[key] === 'string',
          )
          .map((key) => [key, view[key]]),
      ),
      name: row.name,
      existingId: row.id,
      version: hash(row),
    },
    writable,
  };
}
export function saveCustomerUpdate(store, actor, draft, payload, requestId) {
  const fingerprint = hash({
    id: draft.existingId,
    version: draft.version,
    payload,
  });
  const lockId = store
    .load()
    .users.filter((u) => u.tenantId === actor.tenantId)
    .map((u) => u.id)
    .toSorted()[0];
  return store.transaction(() => {
    if (store.storage === 'mysql')
      store.db
        .prepare('SELECT id FROM users WHERE id=? FOR UPDATE')
        .get(lockId);
    const state = store.load(),
      row = state.resources.find(
        (r) =>
          r.id === draft.existingId &&
          r.type === 'customer' &&
          r.tenantId === actor.tenantId,
      );
    const view = row && projectResource(state, actor, row);
    if (!view) fail(404, '客户不存在或已无权查看');
    const writable = writableFields(
      rulesFor(state, actor, row, 'update'),
    ).filter((key) => view._access.fields[key] === 'full');
    if (writable.length === 0) fail(403, '客户修改权限已变化，请重新核对');
    const previous = store.db
      .prepare(
        'SELECT target,detail FROM audit WHERE tenantId=? AND actor=? AND action=? AND detail LIKE ?',
      )
      .get(actor.tenantId, actor.username, 'AI助手补全客户', `${requestId}:%`);
    if (previous) {
      if (previous.detail !== `${requestId}:${fingerprint}`)
        fail(409, '同一次提交内容已改变');
      return { id: row.id, replayed: true };
    }
    if (hash(row) !== draft.version)
      fail(409, '客户资料或归属已变化，请重新读取后补全，避免覆盖他人修改。');
    if (payload.contacts)
      fail(
        400,
        '已有客户的联系人请通过客户档案中的“维护联系人”操作，本次未保存。',
      );
    const patch = Object.fromEntries(
      Object.entries(payload).filter(
        ([key, value]) => value && value !== row[key],
      ),
    );
    if (Object.keys(patch).length === 0)
      fail(400, '还没有新的客户资料可保存，请补充资料或先查询公开信息。');
    if (Object.keys(patch).some((key) => !writable.includes(key)))
      fail(403, '包含无权修改的客户字段');
    const next = { ...row, ...patch };
    if (
      Object.keys(patch).some(
        (key) =>
          !writableFields(rulesFor(state, actor, next, 'update')).includes(key),
      )
    )
      fail(403, '修改超出数据权限');
    validateResourceBusiness(state, actor, next, patch);
    store.put('resources', next);
    store.audit(actor, 'AI助手补全客户', row.id, `${requestId}:${fingerprint}`);
    return { id: row.id };
  });
}
