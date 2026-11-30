import { nextId } from './snowflake.mjs';
import {
  uploadedMaterial,
  removeMaterialFile,
  TRAINING_MATERIAL_TYPES,
} from './material-files.mjs';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
export function noticeMaterialMetadata(file) {
  return {
    id: file.id,
    name: file.name,
    size: file.size,
    mimeType: file.mimeType,
    uploadedAt: file.uploadedAt,
  };
}
export function prepareNoticeMaterials(state, actor, notice, input, ownerField = 'noticeId') {
  if (!Array.isArray(input)) fail(400, '通知附件列表格式无效');
  const existing = state.attachments.filter(
    (a) => a.tenantId === actor.tenantId && a[ownerField] === notice.id,
  );
  const ids = new Set(),
    files = new Set();
  const attachments = input.map((item) => {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      Object.keys(item).some((k) => !['id', 'uploadId'].includes(k)) ||
      !!item.id === !!item.uploadId
    )
      fail(400, '通知附件参数无效');
    let file;
    if (item.id) {
      file = existing.find((a) => a.id === item.id);
      if (!file) fail(404, '通知附件不存在');
    } else {
      const source = uploadedMaterial(item.uploadId, actor);
      if (
        TRAINING_MATERIAL_TYPES[source.name.split('.').pop().toLowerCase()] !==
        source.mimeType
      )
        fail(400, '通知附件格式不支持');
      file = {
        ...source,
        id: nextId(),
        tenantId: actor.tenantId,
        [ownerField]: notice.id,
        uploadedAt: new Date().toISOString(),
      };
    }
    if (ids.has(file.id) || files.has(file.fileId)) fail(400, '通知附件重复');
    ids.add(file.id);
    files.add(file.fileId);
    return file;
  });
  return { attachments, removed: existing.filter((a) => !ids.has(a.id)) };
}
export function persistNoticeMaterials(store, actor, row, plan, action, persistRelated = () => {}) {
  store.transaction(() => {
    store.put('hr_records', row);
    persistRelated();
    for (const file of plan.attachments) store.put('attachments', file);
    for (const file of plan.removed) store.remove('attachments', file.id);
    store.audit(
      actor,
      action,
      row.id,
      `通知附件 ${plan.attachments.length} 个，移除 ${plan.removed.length} 个`,
    );
  });
  const references = new Set(store.load().attachments.map((a) => a.fileId));
  for (const file of plan.removed)
    if (file.fileId && !references.has(file.fileId)) {
      // Metadata is already committed; a cleanup failure can be retried by pruning.
      try {
        removeMaterialFile(file.fileId);
      } catch {
        /* orphan cleanup */
      }
    }
}
export function migrateNoticeMaterials(store) {
  if (
    store.db
      .prepare('SELECT id FROM module_migrations WHERE id=?')
      .get('notice-materials-v1')
  )
    return;
  store.transaction(() => {
    for (const role of store.load().roles) {
      const policy = role.policies?.oa_notice;
      if (!policy || policy.fields?.materials) continue;
      const source = policy.fields?.content || {
        read: 'hidden',
        write: false,
      };
      store.put('roles', {
        ...role,
        policies: {
          ...role.policies,
          oa_notice: {
            ...policy,
            fields: { ...policy.fields, materials: { ...source } },
          },
        },
      });
    }
    store.db
      .prepare('INSERT INTO module_migrations(id) VALUES (?)')
      .run('notice-materials-v1');
  });
}
