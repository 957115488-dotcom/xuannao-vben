import { stableId } from './snowflake.mjs';
import { nextId } from './snowflake.mjs';
import { listPageSize } from './list-options.mjs';
import { isAdmin, rulesFor } from './engine.mjs';
import { attachmentData } from './material-files.mjs';
import { prepareNoticeMaterials, persistNoticeMaterials, noticeMaterialMetadata } from './notice-materials.mjs';
import { sortTableRows } from './table-sort.mjs';
import { filterTableRows } from './table-filters.mjs';

export const SERVICE_TYPES = ['在职证明', '收入证明', '信息变更', '人事咨询', '其他'];
const type = 'oa_self_service';
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const keys = (body, allowed) => { if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !allowed.includes(k))) fail(400, '申请参数包含不允许的字段'); };
const text = (value, label, max = 200) => { if (typeof value !== 'string' || !value.trim() || value.length > max) fail(400, `请填写${label}（最多 ${max} 字）`); return value.trim(); };
const writable = (policies, field) => policies.some(p => p.fields?.[field]?.write && p.fields[field].read === 'full');
export function canProcessService(state, actor, row) {
  if (!actor?.enabled || row.tenantId !== actor.tenantId || row.ownerId === actor.id) return false;
  return isAdmin(state, actor) || rulesFor(state, actor, row, 'process').some(p => p.fields?.status?.write && p.fields.status.read === 'full' && p.fields?.result?.write && p.fields.result.read === 'full');
}
export function canUploadService(state, actor) {
  const own = { type, tenantId: actor.tenantId, ownerId: actor.id, deptId: actor.deptId };
  return isAdmin(state, actor) || writable(rulesFor(state, actor, own, 'create'), 'materials') || state.hr_records.some(row => row.type === type && (writable(rulesFor(state, actor, row, 'update'), 'materials') && row.ownerId === actor.id || canProcessService(state, actor, row) && writable(rulesFor(state, actor, row, 'process'), 'resultMaterials')));
}
export function migrateSelfService(store) {
  if (store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('self-service-workflow-v1')) return;
  store.transaction(() => {
    for (const role of store.load().roles) {
      const p = role.policies?.[type]; if (!p) continue;
      const manager = p.scope !== 'self' && p.scope !== 'none' && p.actions.includes('update') && p.fields?.status?.write;
      const fields = { ...p.fields };
      for (const name of ['applicant', 'materials', 'result', 'resultMaterials', 'handledAt', 'handlerId', 'history']) fields[name] ??= { read: p.fields?.content?.read || 'hidden', write: name === 'materials' ? !!p.fields?.content?.write : !!manager };
      if (!manager) for (const name of ['status', 'handler', 'submittedAt', 'result', 'resultMaterials', 'handledAt', 'history', 'applicant']) fields[name] = { ...fields[name], write: false };
      store.put('roles', { ...role, policies: { ...role.policies, [type]: { ...p, fields, actions: manager ? [...new Set([...p.actions, 'process'])] : p.actions.filter(a => a !== 'process') } } });
    }
    const state = store.load();
    for (const row of state.hr_records.filter(r => r.type === type)) {
      store.put('hr_records', { ...row, applicant: row.applicant || state.users.find(u => u.id === row.ownerId && u.tenantId === row.tenantId)?.realName || '',
        revision: row.revision || 0, history: row.history || '[]', materials: row.materials || '[]', resultMaterials: row.resultMaterials || '[]' });
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('self-service-workflow-v1');
  });
}

export function handleSelfService({ path, method, body, url, state, store, actor, send, project, rules }) {
  const match = /^\/api\/oa\/hr\/self-service(?:\/([^/]+)(?:\/([^/]+)(?:\/([^/]+))?)?)?$/.exec(path);
  if (!match) return false;
  const id = match[1], action = match[2], fileId = match[3];
  const own = { type, tenantId: actor.tenantId, ownerId: actor.id, deptId: actor.deptId };
  const handlers = row => state.users.filter(u => canProcessService(state, u, row) && project(row, 'read', u)).map(u => ({ id: u.id, name: u.realName, department: u.deptId }));
  const canEdit = row => row.ownerId === actor.id && row.status === 'pending' && ['name', 'requestType', 'content'].every(f => writable(rules(row, 'update'), f));
  const decorate = row => {
    const visible = project(row); if (!visible) return null;
    const manage = canProcessService(state, actor, row);
    const assigned = !row.handlerId || row.handlerId === actor.id || isAdmin(state, actor);
    return { ...visible, _revision: row.revision || 0, _workflow: {
      canEdit: canEdit(row), canCancel: row.ownerId === actor.id && row.status === 'pending' && rules(row, 'update').length > 0,
      canAccept: manage && row.status === 'pending', canReject: manage && assigned && ['pending', 'processing'].includes(row.status),
      canComplete: manage && assigned && row.status === 'processing',
      canUploadResult: manage && (isAdmin(state, actor) || writable(rules(row, 'process'), 'resultMaterials')),
    } };
  };
  const notify = (row, recipients, message) => {
    for (const ownerId of new Set(recipients)) {
      if (ownerId === actor.id || !state.users.some(u => u.id === ownerId && u.tenantId === actor.tenantId && u.enabled)) continue;
      const user = state.users.find(u => u.id === ownerId && u.tenantId === actor.tenantId);
      const readable = project(row, 'read', user);
      if (!readable) continue;
      store.put('hr_records', { id: stableId(store, `service:${row.id}:${row.revision}:${ownerId}`), type: 'user_notification', tenantId: row.tenantId, ownerId,
        title: '员工自助办理提醒', message: readable._access.fields.name === 'full' ? message : '员工自助申请的办理进度已更新，请查看详情。', createdAt: new Date().toISOString(), isRead: false, dismissed: false,
        link: '/oa/self-service', query: { serviceId: row.id } });
    }
  };
  if (id === 'options' && method === 'GET') { send({ types: SERVICE_TYPES, handlers: rules(own, 'create').length ? handlers(own) : [] }); return true; }
  if (method === 'GET' && (!id || id === 'export')) {
    let items = state.hr_records.filter(r => r.type === type && r.tenantId === actor.tenantId).map(r => id === 'export' ? project(r, 'export') : decorate(r)).filter(Boolean);
    const query = (url.searchParams.get('q') || '').trim().toLowerCase(), status = url.searchParams.get('status');
    if (query) items = items.filter(r => Object.entries(r).some(([k, v]) => !k.startsWith('_') && String(v).toLowerCase().includes(query)));
    if (status) items = items.filter(r => r.status === status);
    if (!url.searchParams.get('columnSort')) items.sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
    items = sortTableRows(filterTableRows(items, url), url);
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    send(id === 'export' ? items : { items: items.slice((page - 1) * listPageSize(url), page * listPageSize(url)), total: items.length }); return true;
  }
  const row = id && state.hr_records.find(r => r.id === id && r.type === type && r.tenantId === actor.tenantId);
  if (id && (!row || !project(row))) fail(404, '申请不存在或无权查看');
  if (method === 'GET' && row) {
    if (action === 'handlers') { if (!canProcessService(state, actor, row) && !canEdit(row)) fail(403, '无权选择处理人'); send({ items: handlers(row) }); return true; }
    if (['materials', 'resultMaterials'].includes(action) && fileId) {
      if (project(row)._access.fields[action] !== 'full') fail(404, '附件不存在或无权查看');
      const field = action === 'materials' ? 'serviceApplicationId' : 'serviceResultId';
      const file = state.attachments.find(f => f.id === fileId && f[field] === row.id && f.tenantId === actor.tenantId);
      if (!file) fail(404, '附件不存在');
      send({ ...noticeMaterialMetadata(file), data: attachmentData(file) }); return true;
    }
    if (action) fail(404, '操作不存在'); send(decorate(row)); return true;
  }
  const create = method === 'POST' && !id;
  const edit = method === 'PUT' && row && !action;
  if (!create && !edit && !(method === 'POST' && row && ['accept', 'reject', 'complete', 'cancel'].includes(action))) fail(405, '不支持的操作');
  if (row && body?.revision !== (row.revision || 0)) fail(409, '申请已更新，请刷新后重试');
  const now = new Date().toISOString();
  let updated, files = null, event, recipients = [];
  if (create || edit) {
    keys(body, ['name', 'requestType', 'content', 'handlerId', 'materials', ...(edit ? ['revision'] : [])]);
    if (edit && !canEdit(row)) fail(403, '仅申请人可编辑待处理申请');
    const policies = rules(create ? own : row, create ? 'create' : 'update');
    if (!['name', 'requestType', 'content'].every(f => writable(policies, f))) fail(403, '没有提交或修改申请的权限');
    if (Object.hasOwn(body, 'materials') && !writable(policies, 'materials')) fail(403, '没有上传申请附件的权限');
    if (!SERVICE_TYPES.includes(body.requestType)) fail(400, '请选择有效的申请类型');
    updated = { ...(row || { ...own, id: nextId(), applicant: actor.realName, submittedAt: now, status: 'pending', result: '', materials: '[]', resultMaterials: '[]', handledAt: '' }),
      name: text(body.name, '申请标题'), content: text(body.content, '申请内容', 2000), requestType: body.requestType, revision: (row?.revision || 0) + 1 };
    const candidates = handlers(updated);
    const handlerId = body.handlerId || '';
    if (typeof handlerId !== 'string' || handlerId && !candidates.some(h => h.id === handlerId)) fail(400, '处理人无办理权限，请重新选择');
    updated.handlerId = handlerId; updated.handler = candidates.find(h => h.id === handlerId)?.name || '';
    if (Object.hasOwn(body, 'materials')) files = prepareNoticeMaterials(state, actor, updated, body.materials, 'serviceApplicationId');
    if (files) updated.materials = JSON.stringify(files.attachments.map(noticeMaterialMetadata));
    event = create ? '提交申请' : '修改申请'; recipients = handlerId ? [handlerId] : candidates.map(h => h.id);
  } else {
    keys(body, ['revision', ...(action === 'accept' ? ['handlerId'] : action === 'cancel' ? [] : ['result', 'resultMaterials'])]);
    const access = decorate(row)._workflow;
    if (!access[{ accept: 'canAccept', reject: 'canReject', complete: 'canComplete', cancel: 'canCancel' }[action]]) fail(403, '当前状态或权限不允许此操作');
    updated = { ...row, revision: (row.revision || 0) + 1 };
    if (action === 'accept') {
      const handlerId = body.handlerId || actor.id;
      const handler = handlers(row).find(h => h.id === handlerId); if (!handler) fail(400, '请选择有办理权限的处理人');
      Object.assign(updated, { status: 'processing', handlerId, handler: handler.name }); event = '受理申请'; recipients = [row.ownerId, handlerId];
    } else if (action === 'cancel') { updated.status = 'cancelled'; event = '撤回申请'; recipients = row.handlerId ? [row.handlerId] : handlers(row).map(h => h.id); }
    else {
      updated.result = text(body.result, action === 'reject' ? '驳回原因' : '办理结果', 2000);
      Object.assign(updated, { status: action === 'reject' ? 'rejected' : 'completed', handledAt: now, handlerId: actor.id, handler: actor.realName });
      if (Object.hasOwn(body, 'resultMaterials')) {
        if (!access.canUploadResult) fail(403, '没有上传结果附件的权限');
        files = prepareNoticeMaterials(state, actor, row, body.resultMaterials, 'serviceResultId');
        updated.resultMaterials = JSON.stringify(files.attachments.map(noticeMaterialMetadata));
      }
      event = action === 'reject' ? '驳回申请' : '完成办理'; recipients = [row.ownerId];
    }
  }
  let history = []; try { history = JSON.parse(row?.history || '[]'); } catch { /* Legacy record. */ }
  updated.history = JSON.stringify([...history, { action: event, name: actor.realName, time: now, note: ['reject', 'complete'].includes(action) ? updated.result : '' }]);
  const related = () => notify(updated, recipients, `《${updated.name}》${event === '提交申请' ? '有新的待办申请' : event}`);
  if (files) persistNoticeMaterials(store, actor, updated, files, event, related);
  else store.transaction(() => { store.put('hr_records', updated); related(); store.audit(actor, event, updated.id); });
  send({ id: updated.id }); return true;
}
