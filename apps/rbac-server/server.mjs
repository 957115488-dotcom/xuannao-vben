import { validatePassword } from './password-policy.mjs';
import { operationSnapshot } from './assistant-operations.mjs';
import { createAssistant } from './assistant.mjs';
import { businessErrorMessage } from './business-i18n.mjs';
import {migrateResearch} from './research-migration.mjs';
import {migrateResearchProducts} from './research-products.mjs';
import {migrateDelivery} from './delivery-migration.mjs';
import { migrateProduct } from './product-rules.mjs';
import { migrateSales } from './sales-rules.mjs';
import { nextId } from './snowflake.mjs';
import { handleCrm } from './crm.mjs';
import { migrateCrm } from './crm-migration.mjs';
import { assignRoleMembers } from './role-members.mjs';
import { assertNoIdentityReferences } from './identity-references.mjs';
import { assertFinancePolicy } from './finance-policy.mjs';
import { filterBusinessRows } from './business-hub.mjs';
import { departmentFilter } from './list-options.mjs';
import { validateResourceBusiness, assertResourceNotReferenced, resourceBusinessLinks, resourceBusinessOptions, projectExecution } from './resource-business.mjs';
import { applyDueEmployeeChanges, handleEmployeeChanges } from './employee-changes.mjs';
import { applyCustomerPoolRecovery } from './customer-recovery.mjs';
import { canUploadPayroll } from './payroll.mjs';
import { canUploadService } from './self-service.mjs';
import { sortTableRows } from './table-sort.mjs';
import http from 'node:http';
import { filterTableRows } from './table-filters.mjs';
import { handleBusiness } from './business.mjs';
import { handleCommercialOperations } from './commercial-operations.mjs';
import { migrateCommercial } from './commercial-migration.mjs';
import { migrateExecution } from './execution-migration.mjs';
import { migrateQuality } from './quality-migration.mjs';
import { handleReceivableOperations, paymentContractForProject } from './receivable-service.mjs';
import { migrateReceivables } from './receivable-migration.mjs';
import { handleFinance } from './finance.mjs';
import { migrateFinance } from './finance-model.mjs';
import { handleOffice, migrateOffice } from './office.mjs';
import { BUSINESS_TYPES, BUSINESS_FIELDS, BUSINESS_ACTIONS, migrateBusiness } from './business-model.mjs';
import { randomBytes, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { openStore, hashPassword, verifyPassword } from './store.mjs';
import { pruneMaterialFiles, receiveMaterial, removeMaterialFile, uploadedMaterial } from './material-files.mjs';
import { authorizedMenus } from './menus.mjs';
import { handleOa, effectiveOaRow } from './oa.mjs';
import { canUploadTrainingReport } from './training-learning.mjs';
import { deliverTrainingExamNotices, handleNotifications } from './notifications.mjs';
import { deliverOfficeReminders } from './office-notifications.mjs';
import { migrateOfficeDocuments } from './office-history.mjs';
import { OA_FIELDS, OA_TYPES, OA_ACTIONS, migrateOa } from './oa-model.mjs';
import { ACTIONS, FIELDS, LABELS, SCOPES, TYPES, fieldsForResource, isAdmin, projectResource, readableFields, rulesFor, userRoles, writableFields } from './engine.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const string = (value, max = 200) => typeof value === 'string' && value.length <= max;
function required(value, label, max = 100) { if (!string(value, max) || !value.trim()) fail(400, `${label}不能为空且不能超过 ${max} 字符`); return value.trim(); }
const safeUser = u => { const { passwordHash, ...safe } = u; return safe; };
function fieldPolicy(input = {}, fields = FIELDS) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, '字段策略格式错误');
  for (const key of Object.keys(input)) if (!fields.includes(key)) fail(400, `未知字段：${key}`);
  return Object.fromEntries(fields.map(f => {
    const p = input[f] || { read: 'hidden', write: false };
    if (!['full', 'mask', 'hidden'].includes(p.read) || typeof p.write !== 'boolean') fail(400, '字段策略格式错误');
    if (p.write && p.read !== 'full') fail(400, '可编辑字段必须完全可见');
    return [f, { read: p.read, write: p.write }];
  }));
}
function actions(input, grant = false, allowed = ACTIONS) {
  if (!Array.isArray(input) || input.some(a => !allowed.includes(a) || (grant && a === 'create'))) fail(400, '操作权限格式错误');
  if (input.length && !input.includes('read')) fail(400, '授权其他操作前需授予查看权限');
  return [...new Set(input)];
}
function ids(input, valid) {
  if (!Array.isArray(input) || input.some(i => !valid.includes(i))) fail(400, '包含不存在或不可访问的关联项');
  return [...new Set(input)];
}
function validationResource(state, user, data) {
  for (const f of Object.keys(data)) if (!FIELDS.includes(f)) fail(400, `不允许修改字段 ${f}`);
  if ('name' in data) required(data.name, '名称');
  if ('status' in data && !['active', 'archived'].includes(data.status)) fail(400, '状态无效');
  if ('deptId' in data && !state.depts.some(d => d.id === data.deptId && d.tenantId === user.tenantId)) fail(400, '部门无效');
  if ('ownerId' in data && !state.users.some(u => u.id === data.ownerId && u.tenantId === user.tenantId && u.enabled)) fail(400, '负责人无效');
  for (const f of ['phone', 'email', 'notes']) if (f in data && !string(data[f], f === 'notes' ? 2000 : 200)) fail(400, `${LABELS[f]}格式无效`);
  for (const f of ['budget', 'cost']) if (f in data && (typeof data[f] !== 'number' || !Number.isFinite(data[f]) || data[f] < 0 || data[f] > 1e12)) fail(400, `${LABELS[f]}必须是有效非负数`);
}
export function createApp({ dbPath, testFixtures = false, assistantOptions } = {}) {
  const store = openStore(dbPath, { testFixtures });
  const handleAssistant = createAssistant(assistantOptions);
  migrateOa(store);
  migrateBusiness(store);
  migrateResearch(store);
  migrateDelivery(store);
  migrateCommercial(store);
  migrateExecution(store);
  migrateQuality(store);
  migrateReceivables(store);
  migrateCrm(store);
  migrateSales(store);
  migrateProduct(store);
  migrateResearchProducts(store);
  migrateOffice(store);
  migrateOfficeDocuments(store);
  migrateFinance(store);
  const loginAttempt = {
    clear: store.db.prepare('DELETE FROM login_attempts WHERE key=?'),
    get: store.db.prepare('SELECT count, until FROM login_attempts WHERE key=?'),
    prune: store.db.prepare('DELETE FROM login_attempts WHERE until<?'),
    record: store.db.prepare(`INSERT INTO login_attempts(key,count,until) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN login_attempts.until>? THEN login_attempts.count+1 ELSE 1 END, until=excluded.until`)
  };
  function issueSession(user, res, previous) {
    const token = randomBytes(32).toString('hex');
    const refresh = randomBytes(32).toString('hex');
    store.transaction(() => {
      if (previous) store.db.prepare('DELETE FROM sessions WHERE token=?').run(previous);
      store.db.prepare('DELETE FROM sessions WHERE refreshExpires < ?').run(Date.now());
      store.db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').run(digest(token), digest(refresh), user.id, Date.now() + 8 * 3600000, Date.now() + 7 * 86400000);
    });
    res.setHeader('Set-Cookie', `rbac_refresh=${refresh}; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=604800`);
    return token;
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname.replace(/\/$/, '');
    const method = req.method;
    let actor;
    function send(data, status = 200) { res.statusCode = status; res.end(JSON.stringify({ code: 0, data, message: 'ok' })); }
    try {
      // Only local development origins; there is deliberately no permissive CORS.
      if (req.headers.origin && !/^http:\/\/(localhost|127\.0\.0\.1):(5777|7132)$/.test(req.headers.origin)) fail(403, '请求来源不允许');
      let body = {};
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !['/api/oa/material-uploads', '/api/business/material-uploads', '/api/oa/training-material-uploads', '/api/oa/notice-material-uploads', '/api/oa/self-service-uploads', '/api/oa/payroll-uploads', '/api/oa/training-report-uploads'].includes(path)) {
        const chunks = []; let length = 0;
        for await (const c of req) { length += c.length; if (length > 12 * 1024 * 1024) fail(413, '请求过大'); chunks.push(c); }
        if (length) { try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { fail(400, 'JSON 格式错误'); } }
        if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, '请求格式错误');
      }
      if (path === '/health' && method === 'GET') return send({ status: 'ok', storage: store.storage, schema: store.layout || 'legacy' });
      let state = store.load();
      if (path === '/api/auth/login' && method === 'POST') {
        const username = required(body.username, '用户名', 64);
        const password = required(body.password, '密码', 128);
        const key = `${req.socket.remoteAddress}:${username}`;
        const now = Date.now();
        loginAttempt.prune.run(now);
        const attempt = loginAttempt.get.get(key);
        if (attempt?.until > now && attempt.count >= 8) fail(429, '登录尝试过多，请稍后重试');
        const user = state.users.find(u => u.username === username && u.enabled);
        if (!user || !verifyPassword(password, user.passwordHash)) {
          loginAttempt.record.run(key, now + 15 * 60000, now);
          fail(401, '用户名或密码错误');
        }
        loginAttempt.clear.run(key);
        store.audit(user, '登录', user.username);
        return send({ accessToken: issueSession(user, res) });
      }
      const cookie = /(?:^|;\s*)rbac_refresh=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
      if (path === '/api/auth/refresh' && method === 'POST') {
        const session = cookie && store.db.prepare('SELECT * FROM sessions WHERE refresh=? AND refreshExpires>?').get(digest(cookie), Date.now());
        const user = session && state.users.find(u => u.id === session.userId && u.enabled);
        if (!user) fail(401, '登录已过期');
        return send(issueSession(user, res, session.token));
      }
      if (path === '/api/auth/logout' && method === 'POST') {
        if (cookie) store.db.prepare('DELETE FROM sessions WHERE refresh=?').run(digest(cookie));
        const bearer = req.headers.authorization?.replace(/^Bearer /, '');
        if (bearer) store.db.prepare('DELETE FROM sessions WHERE token=?').run(digest(bearer));
        res.setHeader('Set-Cookie', 'rbac_refresh=; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=0');
        return send(true);
      }
      const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      const session = token && store.db.prepare('SELECT * FROM sessions WHERE token=? AND expires>?').get(digest(token), Date.now());
      actor = session && state.users.find(u => u.id === session.userId && u.enabled);
      if (!actor) fail(401, '请重新登录');
      if (await handleAssistant({path,method,body,actor,store,send,callNative:async(nativePath,nativeMethod='GET',nativeBody,precondition)=>{
        if(!/^\/api\/(rbac|business|finance|oa|notifications|crm)(\/|$)/.test(nativePath)||nativePath.includes('..')||nativePath.includes('#'))fail(400,'操作地址无效');
        const response=await fetch('http://127.0.0.1:'+server.address().port+nativePath,{method:nativeMethod,redirect:'error',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(precondition?{'X-AI-Precondition':JSON.stringify(precondition)}:{})},...(nativeMethod==='GET'?{}:{body:JSON.stringify(nativeBody||{})})});
        const result=await response.json();
        if(!response.ok||result.code!==0)fail(response.ok?400:response.status,result.message||'业务操作失败');
        return result.data;
      },authorize:()=>{
        const freshSession=store.db.prepare('SELECT * FROM sessions WHERE token=? AND expires>?').get(digest(token),Date.now());
        const freshActor=freshSession&&store.load().users.find(u=>u.id===freshSession.userId&&u.enabled);
        if(!freshActor)fail(401,'登录已过期，请重新登录');
        return freshActor;
      }})) return;
      if(req.headers['x-ai-precondition'] && method!=='GET') {
        let expected;try{expected=JSON.parse(req.headers['x-ai-precondition']);}catch{fail(400,'记录校验参数无效');}
        if(operationSnapshot(store,actor,expected.dataset,expected.recordId).version!==expected.version)fail(409,'记录已更新，请重新读取并确认');
      }
      if (path === '/api/auth/change-password' && method === 'POST') {
        const previous = required(body.currentPassword, '当前密码', 128);
        const password = required(body.newPassword, '新密码', 128);
        const key = 'password:' + actor.id, now = Date.now();
        const attempt = loginAttempt.get.get(key);
        if (attempt?.until > now && attempt.count >= 8) fail(429, '密码验证尝试过多，请稍后重试');
        if (!verifyPassword(previous, actor.passwordHash)) { loginAttempt.record.run(key, now + 15 * 60000, now); fail(400, '当前密码错误'); }
        validatePassword(password);
        if (password === previous) fail(400, '新密码不能与当前密码相同');
        store.transaction(() => {
          store.put('users', { ...actor, passwordHash: hashPassword(password) });
          store.db.prepare('DELETE FROM sessions WHERE userId=?').run(actor.id);
          loginAttempt.clear.run(key);
          store.audit(actor, '修改本人密码', actor.id);
        });
        res.setHeader('Set-Cookie', 'rbac_refresh=; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=0');
        return send(true);
      }
      if (path.startsWith('/api/oa/') || path.startsWith('/api/rbac/')) {
        applyDueEmployeeChanges(store);
      }
      if (['/api/oa/','/api/rbac/','/api/crm/','/api/business/'].some(prefix => path.startsWith(prefix))) {
        applyCustomerPoolRecovery(store);
        state = store.load();
        actor = state.users.find(u => u.id === actor.id && u.enabled);
        if (!actor) fail(401, '请重新登录');
      }
      if (handleEmployeeChanges({ path, method, body, url, state, actor, store, send })) return;
      if (handleNotifications({path,method,body,actor,store,send})) return;
      const reportUpload = /^\/api\/oa\/training-report-uploads(?:\/([a-f0-9-]{36}))?$/.exec(path);
      if(reportUpload && ((method==='POST'&&!reportUpload[1])||(method==='DELETE'&&reportUpload[1]))) {
        if(method==='POST'){if(!canUploadTrainingReport(state,actor))fail(403,'没有可提交报告的已结束培训');pruneMaterialFiles(state);return send(await receiveMaterial(req,actor,{training:true}));}
        uploadedMaterial(reportUpload[1],actor);
        if(state.attachments.some(a=>a.fileId===reportUpload[1]))fail(409,'报告已保存，不能清理');
        removeMaterialFile(reportUpload[1]);return send(true);
      }
      const payrollUpload = /^\/api\/oa\/payroll-uploads(?:\/([a-f0-9-]{36}))?$/.exec(path);
      if (payrollUpload && ((method === 'POST' && !payrollUpload[1]) || (method === 'DELETE' && payrollUpload[1]))) {
        if (method === 'POST') { if (!canUploadPayroll(state, actor)) fail(403, '没有登记发放权限'); pruneMaterialFiles(state); return send(await receiveMaterial(req, actor, { training: true })); }
        uploadedMaterial(payrollUpload[1], actor);
        if (state.attachments.some(a => a.fileId === payrollUpload[1])) fail(409, '凭证已保存，不能清理');
        removeMaterialFile(payrollUpload[1]); return send(true);
      }
      const serviceUpload = /^\/api\/oa\/self-service-uploads(?:\/([a-f0-9-]{36}))?$/.exec(path);
      if (serviceUpload && ((method === 'POST' && !serviceUpload[1]) || (method === 'DELETE' && serviceUpload[1]))) {
        if (method === 'POST') {
          if (!canUploadService(state, actor)) fail(403, '没有上传员工自助附件的权限');
          pruneMaterialFiles(state); return send(await receiveMaterial(req, actor, { training: true }));
        }
        uploadedMaterial(serviceUpload[1], actor);
        if (state.attachments.some(a => a.fileId === serviceUpload[1])) fail(409, '附件已保存，不能清理');
        removeMaterialFile(serviceUpload[1]); return send(true);
      }
      const noticeUpload = /^\/api\/oa\/notice-material-uploads(?:\/([a-f0-9-]{36}))?$/.exec(path);
      if (noticeUpload && ((method==='POST'&&!noticeUpload[1])||(method==='DELETE'&&noticeUpload[1]))) {
        const allowed=isAdmin(state,actor)||userRoles(state,actor).some(role=>{
          const p=role.policies?.oa_notice;
          return p?.scope!=='none'&&p?.fields?.materials?.read==='full'&&p?.fields?.materials?.write&&p.actions?.some(a=>['create','update'].includes(a));
        });
        if(!allowed)fail(403,'没有上传通知附件的权限');
        if(method==='POST') {pruneMaterialFiles(state);return send(await receiveMaterial(req,actor,{training:true}));}
        uploadedMaterial(noticeUpload[1],actor);
        if(state.attachments.some(a=>a.fileId===noticeUpload[1]))fail(409,'资料已保存，不能清理');
        removeMaterialFile(noticeUpload[1]);return send(true);
      }
      const trainingUpload = /^\/api\/oa\/training-material-uploads(?:\/([a-f0-9-]{36}))?$/.exec(path);
      if (trainingUpload && ((method==='POST'&&!trainingUpload[1])||(method==='DELETE'&&trainingUpload[1]))) {
        const allowed=isAdmin(state,actor)||userRoles(state,actor).some(role=>{
          const p=role.policies?.oa_training;
          return p?.scope!=='none'&&p?.fields?.materials?.read==='full'&&p?.fields?.materials?.write&&p.actions?.some(a=>['create','update'].includes(a));
        });
        if(!allowed)fail(403,'没有上传培训资料的权限');
        if(method==='POST') {pruneMaterialFiles(state);return send(await receiveMaterial(req,actor,{training:true}));}
        uploadedMaterial(trainingUpload[1],actor);
        if(state.attachments.some(a=>a.fileId===trainingUpload[1]))fail(409,'资料已保存，不能清理');
        removeMaterialFile(trainingUpload[1]);return send(true);
      }
      if (path === '/api/business/material-uploads' && method === 'POST') {
        const allowed = isAdmin(state, actor) || userRoles(state, actor).some(role => BUSINESS_TYPES.some(type => { const policy = role.policies?.[type]; return policy?.scope !== 'none' && policy?.fields?.files?.read === 'full' && policy?.fields?.files?.write && policy.actions?.some(action => ['create', 'update'].includes(action)); }));
        if (!allowed) fail(403, '没有上传业务附件的权限');
        pruneMaterialFiles(state);
        return send(await receiveMaterial(req, actor, { business: true }));
      }
      const materialUploadMatch = /^\/api\/oa\/material-uploads\/([a-f0-9-]{36})$/.exec(path);
      if ((path === '/api/oa/material-uploads' && method === 'POST') || (materialUploadMatch && method === 'DELETE')) {
        const allowed = isAdmin(state, actor) || userRoles(state, actor).some((role) =>
          ['oa_employee', 'oa_recruitment', 'oa_contract'].some((type) => {
            const policy = role.policies?.[type];
            return policy?.scope !== 'none' && policy?.actions?.some((action) => ['create', 'update'].includes(action));
          }));
        if (!allowed) fail(403, '没有上传人事资料的权限');
        if (method === 'POST') {
          pruneMaterialFiles(state);
          return send(await receiveMaterial(req, actor));
        }
        const uploadId = materialUploadMatch[1];
        uploadedMaterial(uploadId, actor);
        if (state.attachments.some((attachment) => attachment.fileId === uploadId))
          fail(409, '资料已保存，不能清理');
        removeMaterialFile(uploadId);
        return send(true);
      }
      const admin = isAdmin(state, actor);
      const sameTenant = items => items.filter(i => i.tenantId === actor.tenantId);
      const own = (table, id) => { const item = state[table].find(i => i.id === id && i.tenantId === actor.tenantId); if (!item) fail(404, '记录不存在'); return item; };
      if (path === '/api/user/info' && method === 'GET') return send({ ...safeUser(actor), userId: actor.id, roles: userRoles(state, actor).map(r => r.code || r.id), desc: 'RBAC 数据权限', homePath: '/workbench', avatar: '' });
      if (path === '/api/auth/codes' && method === 'GET') return send(admin ? ['rbac:manage'] : ['resource:read']);
      if (path === '/api/menu/all' && method === 'GET') return send(authorizedMenus(state, actor));
      if (handleOa({ path, method, body, url, state, actor, store, send })) return;
      if (handleFinance({ path, method, body, url, state, actor, store, send })) return;
      if (handleOffice({ path, method, body, url, state, actor, store, send })) return;
      if (handleReceivableOperations({ path, method, body, url, state, actor, store, send })) return;
      if (handleCommercialOperations({ path, method, body, url, state, actor, store, send })) return;
      if (handleCrm({ path, method, body, url, state, actor, store, send })) return;
      if (handleBusiness({ path, method, body, url, state, actor, store, send })) return;
      if (path === '/api/rbac/resource-business-context' && method === 'GET') return send(resourceBusinessOptions(state, actor));
      if (path === '/api/rbac/context' && method === 'GET') {
        const createFields = Object.fromEntries(TYPES.map(type => {
          const candidate = { type, ownerId: actor.id, deptId: actor.deptId, tenantId: actor.tenantId };
          const rules = rulesFor(state, actor, candidate, 'create');
          return [type, { allowed: !!rules.length, writable: writableFields(rules).filter(f => fieldsForResource(type).includes(f)) }];
        }));
        return send({ me: safeUser(actor), isAdmin: admin, roleNames: userRoles(state, actor).map(r => r.name), fields: FIELDS, labels: LABELS, types: TYPES, actions: ACTIONS, scopes: SCOPES, createFields,
          depts: sameTenant(state.depts).map(d => ({ id: d.id, name: d.name, parentId: d.parentId })),
          users: admin ? sameTenant(state.users).map(safeUser) : [{ id: actor.id, realName: actor.realName }],
          roles: admin ? sameTenant(state.roles) : [], grants: admin ? sameTenant(state.grants) : [],
          resourceOptions: admin ? sameTenant([...state.resources, ...state.employees, ...state.attendance, ...state.leaves, ...state.hr_records.filter(row => BUSINESS_TYPES.includes(row.type))]).map(r => ({ id: r.id, type: r.type, name: OA_TYPES.includes(r.type) ? `${effectiveOaRow(state, r).name} · ${r.employeeNo || r.workDate || r.startAt}` : r.name })) : [],
        });
      }
      if (path === '/api/rbac/resources' && method === 'GET' || path === '/api/rbac/resources/export' && method === 'GET') {
        const type = url.searchParams.get('type') || 'project';
        if (!TYPES.includes(type)) fail(400, '资源类型无效');
        const exporting = path.endsWith('/export');
        // Filter, count and search only AFTER row authorization and field projection.
        let rows = state.resources.filter(r => r.type === type && !(type==='customer' && url.searchParams.get('customerScope')==='assigned' && r.customerPool==='公海')).map(r => projectResource(state, actor, r, exporting ? 'export' : 'read')).filter(Boolean);
        const q = (url.searchParams.get('q') || '').toLowerCase();
        if (q) rows = rows.filter(r => Object.entries(r).some(([k, v]) => !k.startsWith('_') && typeof v === 'string' && v.toLowerCase().includes(q)));
        rows = filterBusinessRows(filterTableRows(departmentFilter(rows, url, state.depts.filter(d => d.tenantId === actor.tenantId)),url),url);
    rows = sortTableRows(rows,url);
        if (exporting) { store.audit(actor, '导出资源', type, `${rows.length} 条；已应用字段过滤`); return send(rows); }
        const page = Math.max(1, Math.min(1000000, Number(url.searchParams.get('page')) || 1));
        const size = Math.max(1, Math.min(100, Number(url.searchParams.get('size')) || 20));
        return send({ total: rows.length, items: rows.slice((page - 1) * size, page * size) });
      }
      if (path === '/api/rbac/resources' && method === 'POST') {
        const { type, ...values } = body;
        if (!TYPES.includes(type)) fail(400, '资源类型无效');
        validationResource(state, actor, values);
        const resource = { id: nextId(), tenantId: actor.tenantId, type, name: '', status: 'active', ownerId: actor.id, deptId: actor.deptId, phone: '', email: '', budget: 0, cost: 0, notes: '', ...values, ...(type==='project'?{deliveryManaged:true}:{}) };
        required(resource.name, '名称');
        const rules = rulesFor(state, actor, resource, 'create');
        if (!rules.length) fail(403, '无权在该数据范围新增资源');
        const writable = writableFields(rules);
        if (Object.keys(values).some(k => !writable.includes(k))) fail(403, '包含无权写入的字段');
        store.transaction(() => { validateResourceBusiness(store.load(), actor, resource, values); store.put('resources', resource); store.audit(actor, '新增资源', resource.id, type); });
        return send({ id: resource.id });
      }
      const resourceMatch = /^\/api\/rbac\/resources\/([^/]+)$/.exec(path);
      if (resourceMatch) {
        const resource = own('resources', resourceMatch[1]);
        if (!rulesFor(state, actor, resource, 'read').length) fail(404, '记录不存在');
        if (method === 'GET') return send({ ...projectResource(state, actor, resource), _links: resourceBusinessLinks(state, actor, resource), _execution: projectExecution(state, actor, resource), _paymentContractId:paymentContractForProject(state,actor,resource) });
        if (method === 'PUT') {
          const rules = rulesFor(state, actor, resource, 'update');
          if (!rules.length) fail(403, '无权编辑此资源');
          validationResource(state, actor, body);
          if (Object.keys(body).some(f => !writableFields(rules).includes(f))) fail(403, '包含只读或隐藏字段，修改已拒绝');
          const updated = { ...resource, ...body };
          const after = rulesFor(state, actor, updated, 'update');
          if (!after.length || Object.keys(body).some(f => !writableFields(after).includes(f))) fail(403, '修改会超出你的数据权限范围');
          store.transaction(() => {
            if (store.storage === 'mysql') store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(state.users.filter(u=>u.tenantId===actor.tenantId).map(u=>u.id).sort()[0]);
            const current=store.load();
            const latest=current.resources.find(r=>r.id===resource.id&&r.tenantId===actor.tenantId);
            if(!latest || !rulesFor(current,actor,latest,'read').length) fail(404,'记录不存在或归属已改变');
            const next={...latest,...body};
            for(const row of [latest,next]) {
              const currentRules=rulesFor(current,actor,row,'update');
              if(!currentRules.length || Object.keys(body).some(key=>!writableFields(currentRules).includes(key))) fail(403,'记录归属或权限已改变，请刷新');
            }
            validateResourceBusiness(current,actor,next,body);
            store.put('resources',next);
            store.audit(actor,'修改资源',resource.id,`字段：${Object.keys(body).join(', ')}`);
          });
          return send({ id: resource.id });
        }
        if (method === 'DELETE') {
          if (!rulesFor(state, actor, resource, 'delete').length) fail(403, '无权删除此资源');
          store.transaction(() => { assertResourceNotReferenced(store.load(), resource); store.remove('resources', resource.id); state.grants.filter(g => g.resourceId === resource.id).forEach(g => store.remove('grants', g.id)); store.audit(actor, '删除资源', resource.id); });
          return send(true);
        }
      }
      if (!path.startsWith('/api/rbac/')) fail(404, '接口不存在');
      if (!admin) fail(403, '需要权限管理员角色');
      if (['/api/rbac/staffing', '/api/rbac/personnel-demo'].includes(path)) fail(410, '正式业务环境已停用演示数据生成，请通过员工档案和用户管理录入真实资料');
      const roleMembers = /^\/api\/rbac\/roles\/([^/]+)\/members$/.exec(path);
      if (roleMembers) {
        if (method !== 'PUT') fail(405, '不支持的操作');
        return send(assignRoleMembers(store, actor, roleMembers[1], body));
      }
      if (path === '/api/rbac/audit' && method === 'GET') return send(store.db.prepare("SELECT id,time,actor,action,target,detail FROM audit WHERE tenantId=? AND action<>'产品归档快照片段' ORDER BY id DESC LIMIT 200").all(actor.tenantId).map(row=>row.action==='产品归档快照'?{...row,detail:'归档资料版本已固化，请在产品档案中按权限查看。'}:row));
      const match = /^\/api\/rbac\/(roles|users|grants|depts)(?:\/([^/]+))?$/.exec(path);
      if (!match) fail(404, '接口不存在');
      const [, table, id] = match;
      if (method === 'GET') return send(sameTenant(state[table]).map(i => table === 'users' ? safeUser(i) : i));
      const existing = id ? own(table, id) : null;
      if (existing && (existing.system || table === 'users' && existing.username === 'vben' || table === 'depts' && !existing.parentId)) fail(400, '内置管理员、管理员角色和根部门受保护');
      if (method === 'DELETE' && id) {
        if (['users', 'depts'].includes(table)) assertNoIdentityReferences(state, table, existing);
        if (table === 'roles' && state.users.some(u => u.roleIds.includes(id))) fail(409, '角色仍分配给用户，请先解除关联');
        if (table === 'users' && (id === actor.id || [...state.resources, ...state.employees, ...state.attendance, ...state.leaves, ...state.hr_records.filter(row => BUSINESS_TYPES.includes(row.type))].some(r => r.ownerId === id || r.memberIds?.includes(id)))) fail(409, '不能删除自己或仍持有资源、员工档案的用户，可停用该用户');
        if (table === 'depts' && (state.depts.some(d => d.parentId === id) || state.users.some(u => u.deptId === id) || state.employees.some(employee => employee.deptId === id) || state.resources.some(r => r.deptId === id) || state.hr_records.some(r => BUSINESS_TYPES.includes(r.type) && r.deptId === id) || state.roles.some(r => Object.values(r.policies).some(p => p.deptIds?.includes(id))))) fail(409, '部门仍被引用，不能删除');
        store.transaction(() => { store.remove(table, id); if (['users', 'roles'].includes(table)) state.grants.filter(g => g.subjectType === (table === 'users' ? 'user' : 'role') && g.subjectId === id).forEach(g => store.remove('grants', g.id)); if (table === 'users') store.db.prepare('DELETE FROM sessions WHERE userId=?').run(id); store.audit(actor, `删除${table}`, id); });
        return send(true);
      }
      if (!['POST', 'PUT'].includes(method) || (method === 'PUT' && !id) || (method === 'POST' && id)) fail(405, '不支持的操作');
      const record = { id: id || nextId(), tenantId: actor.tenantId };
      if (table !== 'depts') { if (typeof body.enabled !== 'boolean') fail(400, '启用状态无效'); record.enabled = body.enabled; }
      if (table === 'roles') {
        if (existing?.code) record.code = existing.code;
        record.name = required(body.name, '角色名称');
        record.description = string(body.description, 500) ? body.description : '';
        record.policies = {};
        for (const type of [...TYPES, ...OA_TYPES, ...BUSINESS_TYPES]) {
          const p = body.policies?.[type] || { actions: [], scope: 'none', fields: {}, deptIds: [] };
          if (!SCOPES.includes(p.scope)) fail(400, '数据范围无效');
          if (['published','finance_source'].includes(p.scope) && p.actions?.some(action=>!['read','export'].includes(action))) fail(400,'已发布资料和财务来源范围仅支持查看及导出');
          record.policies[type] = { actions: actions(p.actions, false, OA_ACTIONS[type] || (BUSINESS_TYPES.includes(type) ? BUSINESS_ACTIONS : ACTIONS)), scope: p.scope, deptIds: ids(p.deptIds || [], sameTenant(state.depts).map(d => d.id)), fields: fieldPolicy(p.fields, OA_FIELDS[type] || BUSINESS_FIELDS[type] ? Object.keys(OA_FIELDS[type] || BUSINESS_FIELDS[type]) : FIELDS) };
          assertFinancePolicy(type, record.policies[type]);
        }
      }
      if (table === 'users') {
        record.username = required(body.username, '用户名', 64);
        if (!/^[a-zA-Z0-9_.-]+$/.test(record.username)) fail(400, '用户名仅支持字母、数字、点、横线和下划线');
        if (state.users.some(u => u.username === record.username && u.id !== id)) fail(409, '用户名已存在');
        record.realName = required(body.realName, '姓名');
        record.deptId = own('depts', body.deptId).id;
        record.roleIds = ids(body.roleIds, sameTenant(state.roles).map(r => r.id));
        if (!existing || body.password) {
          const password = required(body.password, '密码', 128);
          validatePassword(password);
          record.passwordHash = hashPassword(password);
        } else record.passwordHash = existing.passwordHash;
        if (id === actor.id && (!record.enabled || !record.roleIds.some(rid => state.roles.some(r => r.id === rid && r.system && r.enabled)))) fail(400, '不能移除自己的管理员权限');
      }
      if (table === 'depts') {
        record.name = required(body.name, '部门名称');
        record.parentId = own('depts', body.parentId).id;
        let current = record.parentId; const seen = new Set();
        while (current) { if (current === record.id || seen.has(current)) fail(400, '部门层级不能形成环'); seen.add(current); current = state.depts.find(d => d.id === current)?.parentId; }
      }
      if (table === 'grants') {
        const resource = [...state.resources, ...state.employees, ...state.attendance, ...state.leaves, ...state.hr_records.filter(row => BUSINESS_TYPES.includes(row.type))].find(r => r.id === body.resourceId && r.tenantId === actor.tenantId);
        if (!resource) fail(404, '资源不存在');
        record.resourceId = resource.id;
        if (!['user', 'role'].includes(body.subjectType)) fail(400, '授权对象类型无效');
        record.subjectType = body.subjectType;
        record.subjectId = own(body.subjectType === 'user' ? 'users' : 'roles', body.subjectId).id;
        record.actions = actions(body.actions, true, OA_ACTIONS[resource.type] || (BUSINESS_TYPES.includes(resource.type) ? BUSINESS_ACTIONS : ACTIONS));
        record.fields = fieldPolicy(body.fields, OA_FIELDS[resource.type] || BUSINESS_FIELDS[resource.type] ? Object.keys(OA_FIELDS[resource.type] || BUSINESS_FIELDS[resource.type]) : FIELDS);
        assertFinancePolicy(resource.type, { ...record, scope: record.enabled ? 'all' : 'none' });
        record.expiresAt = body.expiresAt || '';
        if (record.expiresAt && (!string(record.expiresAt) || !Number.isFinite(Date.parse(record.expiresAt)))) fail(400, '过期时间无效');
      }
      store.transaction(() => { store.put(table, record); if (table === 'users' && (body.password || !record.enabled)) store.db.prepare('DELETE FROM sessions WHERE userId=?').run(record.id); store.audit(actor, `${existing ? '修改' : '新增'}${table}`, record.id, record.name || record.username || record.resourceId); });
      return send(table === 'users' ? safeUser(record) : record);
    } catch (error) {
      const status = error.status || 500;
      if (status === 403 && actor) store.audit(actor, '拒绝访问', path, error.message);
      if (status === 500) console.error(error);
      res.statusCode = status;
      const message = status === 500 ? '服务内部错误' : error.message;
      res.end(JSON.stringify({ code: status, data: null, message, ...businessErrorMessage(message) }));
    }
  });
  const deliverNotices = () => { try { deliverTrainingExamNotices(store); deliverOfficeReminders(store); } catch (error) { console.error('通知处理失败', error); } };
  const settleEmployeeChanges = () => { try { applyDueEmployeeChanges(store); } catch (error) { console.error('员工异动生效处理失败', error); } };
  const recoverCustomers = () => { try { applyCustomerPoolRecovery(store); } catch (error) { console.error('公海客户自动回收失败', error); } };
  let noticeTimer;
  server.on('listening', () => { deliverNotices(); settleEmployeeChanges(); recoverCustomers(); noticeTimer = setInterval(() => { deliverNotices(); settleEmployeeChanges(); recoverCustomers(); }, 15_000); noticeTimer.unref(); });
  server.on('close', () => clearInterval(noticeTimer));
  return { server, store };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server, store } = createApp();
  const port = Number(process.env.RBAC_PORT || 7133);
  server.listen(port, '127.0.0.1', () => console.log(`RBAC API http://127.0.0.1:${port} (${store.storage})`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => { store.close(); process.exit(); }));
}
