import { stableId } from './snowflake.mjs';
import { nextId } from './snowflake.mjs';
import { officeFinanceSummary } from './office-finance.mjs';
import { officeCalendar } from './office-calendar.mjs';
import { canDraftDocumentNotice, draftDocumentNotice, documentReceipts, meetingCancelled } from './office-notifications.mjs';
import { extendOfficeActions, applyOfficeWorkflow, extendOfficeRead, handoverTasks } from './office-workflows.mjs';
import { randomUUID } from 'node:crypto';
import {
  BUSINESS_MODULES,
  BUSINESS_FIELDS,
  businessRules,
  fieldModes,
  projectBusiness,
} from './business-model.mjs';
import { OFFICE_KEYS, OFFICE_MASTERS, localTime, validateOfficeRecord, officeOperator } from './office-rules.mjs';
import { uploadedMaterial } from './material-files.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const moduleFor = (key) => BUSINESS_MODULES.find((m) => m.key === key);
const own = (a, r) => r.tenantId === a.tenantId;
const events = (s, a) => s.hr_records.filter((r) => own(a, r) && r.type === 'office_event');
const balance = (s, a, id) =>
  events(s, a)
    .filter((e) => e.stockId === id)
    .reduce((n, e) => n + (e.delta || 0), 0);
const full = (s, a, r, action = 'read') => {
  const rules = businessRules(s, a, r, action);
  return rules.length && Object.values(fieldModes(rules, r.type)).every((mode) => mode === 'full');
};
const operator = officeOperator;
const number = (v, label, min = 1, max = 1000000) => {
  if (!Number.isSafeInteger(v) || v < min || v > max)
    fail(400, `${label}须为 ${min}～${max} 的整数`);
  return v;
};
const text = (v, label, max = 2000) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max)
    fail(400, `请填写${label}（最多${max}字）`);
  return v.trim();
};
const date = (v, label) => {
  if (
    typeof v !== 'string' ||
    !/^20\d{2}-\d{2}-\d{2}$/.test(v) ||
    !Number.isFinite(Date.parse(v)) ||
    new Date(v).toISOString().slice(0, 10) !== v
  )
    fail(400, `${label}无效`);
  return v;
};
const field = (key, label, kind = 'text', extra = {}) => ({
  key,
  label,
  kind,
  required: true,
  ...extra,
});
const option = (id, name) => ({ id, name });
const select = (key, label, options, required = true) =>
  field(key, label, 'select', { options, required });
const byType = (s, a, key) => s.hr_records.filter((r) => own(a, r) && r.type === `biz_${key}`);

export function migrateOffice(store) {
  const migration = 'office-workflows-v6';
  if (store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get(migration)) return;
  store.transaction(() => {
    const state = store.load();
    for (const role of state.roles) {
      const policies = structuredClone(role.policies || {});
      if (['staff','manager',`office-operator-${role.tenantId}`].includes(role.code || role.id)) {
        const m=moduleFor('requisitions');
        policies[m.type] ??= {scope:(role.code || role.id)==='staff'?'self':(role.code || role.id)==='manager'?'dept':'all',deptIds:[],actions:(role.code || role.id)==='staff'?['read','create','update','export']:['read','create','update','approve','export'],fields:Object.fromEntries(Object.keys(BUSINESS_FIELDS[m.type]).map(k=>[k,{read:'full',write:m.fields.some(f=>f.key===k&&!f.readonly)}]))};
      }
      for(const type of ['oa_onboarding','oa_offboarding','oa_recruitment']) {
        const p=policies[type];
        if(p) { p.fields.adminHandoverStatus ??= {read:p.fields.status?.read||'hidden',write:false}; p.fields.adminHandoverId ??= {read:p.fields.status?.read||'hidden',write:false}; }
      }
      if(policies.oa_notice)for(const key of ['officeDocumentId','documentEdition','acknowledgementRequired'])policies.oa_notice.fields[key]??={read:policies.oa_notice.fields.name?.read||'hidden',write:false};
      for (const m of BUSINESS_MODULES.filter(
        (m) => OFFICE_KEYS.has(m.key) || m.key === 'payments',
      )) {
        const p = policies[m.type];
        if (!p) continue;
        const canRead = Object.values(p.fields || {}).every((f) => f.read === 'full');
        const canWrite = Object.values(p.fields || {}).some((f) => f.write);
        for (const [key] of Object.entries(BUSINESS_FIELDS[m.type]))
          p.fields[key] ??= {
            read: canRead ? 'full' : 'hidden',
            write: canRead && canWrite && m.fields.some((f) => f.key === key && !f.readonly),
          };
      }
      // Resources are selectable by employees; operational mutations still require an administrator.
      if (['staff', 'manager'].includes(role.code || role.id))
        for (const key of ['rooms', 'supplies', 'suppliers', 'sealregister']) {
          const m = moduleFor(key);
          if (!policies[m.type] || policies[m.type].scope === 'self')
            policies[m.type] = {
              scope: 'all',
              deptIds: [],
              actions: ['read'],
              fields: Object.fromEntries(
                Object.keys(BUSINESS_FIELDS[m.type]).map((k) => [
                  k,
                  { read: 'full', write: false },
                ]),
              ),
            };
        }
      store.put('roles', { ...role, policies });
    }
    for (const tenantId of new Set(state.users.map((u) => u.tenantId))) {
      const id = stableId(store, `office-operator-${tenantId}`);
      if (state.roles.some((r) => r.id === id)) continue;
      const modules = BUSINESS_MODULES.filter(
        (m) => OFFICE_KEYS.has(m.key) || m.key === 'payments',
      );
      store.put('roles', {
        id,
        tenantId,
        enabled: true,
        name: '行政事务办理',
        description:
          '办理采购验收、物资库存、资产、会议、印章与行政交接；需管理员分配。付款结算仍由财务办理。',
        policies: Object.fromEntries(
          modules.map((m) => [
            m.type,
            {
              scope: 'all',
              deptIds: [],
              actions:
                m.key === 'payments'
                  ? ['read', 'create', 'update', 'export']
                  : ['read', 'create', 'update', 'approve', 'export'],
              fields: Object.fromEntries(
                Object.keys(BUSINESS_FIELDS[m.type]).map((k) => [
                  k,
                  { read: 'full', write: m.fields.some((f) => f.key === k && !f.readonly) },
                ]),
              ),
            },
          ]),
        ),
      });
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run(migration);
  });
}

function actionsFor(s, a, r, key) {
  const actions = [];
  if (!full(s, a, r)) return actions;
  const manage = operator(s, a) && full(s, a, r, 'update');
  const edit = full(s, a, r, 'update');
  const approval =
    full(s, a, r, 'approve') && r.ownerId !== a.id && (!r.reviewerId || r.reviewerId === a.id);
  const users = s.users
    .filter((u) => own(a, u) && u.enabled)
    .map((u) =>
      option(u.id, `${u.realName} · ${s.depts.find((d) => d.id === u.deptId)?.name || u.deptId}`),
    );
  const refs = (type, status) =>
    byType(s, a, type)
      .filter((x) => full(s, a, x) && (!status || x.status === status))
      .map((x) => option(x.id, x.name));
  const add = (key, label, fields = []) => actions.push({ key, label, fields });
  if (OFFICE_MASTERS.has(key)) {
    if (manage && ['draft', 'inactive'].includes(r.status)) add('activate', '启用');
    if (manage && ['draft','active'].includes(r.status)) add('deactivate', '停用');
  }
  if (['purchases', 'seals', 'officecontracts', 'requisitions'].includes(key)) {
    if (edit && r.status === 'draft')
      add('submit', '提交审批', [
        select(
          'reviewerId',
          '审批人',
          users.filter((u) => {
            const actor = s.users.find((x) => x.id === u.id);
            return u.id !== r.ownerId && full(s, actor, r, 'approve');
          }),
        ),
      ]);
    if (approval && r.status === 'pending') {
      add('approve', '审批通过');
      add('reject', '退回修改');
    }
    if (edit && r.status === 'pending' && r.ownerId === a.id) add('withdraw', '撤回申请');
  }
  if (manage && key === 'purchases') {
    if (['approved', 'partial'].includes(r.status))
      add('receive', '分批验收入库', [
        select(
          'lineIndex',
          '采购明细',
          (r.items || []).map((x, i) => option(String(i), `${x.name} · 订购${x.quantity}`)),
        ),
        field('quantity', '本次合格数量', 'number'),
        select('disposition', '入库去向', [
          option('asset', '生成资产卡片'),
          option('supply', '增加物资库存'),
          option('service', '服务或非入库采购'),
        ]),
        select('stockId', '办公物资（物资入库必选）', refs('supplies', 'active'), false),
        field('location', '验收或存放地点'),
        field('reference', '验收凭证号'),
        field('files', '验收凭证附件', 'files', { required: false }),
      ]);
    const receipts = events(s, a).filter((e) => e.purchaseId === r.id && e.kind === 'receive');
    if (receipts.length && !['cancelled'].includes(r.status))
      add('returnPurchase', '采购退货', [
        select(
          'receiptId',
          '原验收记录',
          receipts.map((e) => option(e.id, `${e.reference} · ${e.itemName} × ${e.quantity}`)),
        ),
        field('quantity', '退货数量', 'number'),
        field('reference', '退货凭证号'),
      ]);
  }
  if (manage && key === 'supplies' && r.status === 'active') {
    add('opening', '登记期初或补充入库', [
      field('quantity', '入库数量', 'number'),
      field('reference', '入库凭证号'),
    ]);
    add('issue', '发放领用', [
      select('userId', '领取人', users),
      field('quantity', '领用数量', 'number'),
    ]);
    add('returnStock', '领用退回', [
      select(
        'issueId',
        '原领用记录',
        events(s, a)
          .filter((e) => e.stockId === r.id && ['issue','fulfillRequest'].includes(e.kind))
          .map((e) => option(e.id, `${e.person} · ${e.quantity} · ${e.at.slice(0, 10)}`)),
      ),
      field('quantity', '退回数量', 'number'),
    ]);
    add('count', '盘点并登记差异', [field('quantity', '实盘数量', 'quantity')]);
  }
  if (manage && key === 'assets') {
    if (r.status === 'draft')
      add('activateAsset', '验收入账', [
        select('custodianId', '保管人', users),
        field('location', '存放地点'),
      ]);
    if (r.status === 'approved') {
      add('checkout', '办理领用', [
        select('userId', '使用人', users),
        field('location', '使用地点'),
        field('dueDate', '预计归还日', 'date', { required: false }),
      ]);
      add('retire', '登记报废');
    }
    if (r.status === 'in_use') {
      add('returnAsset', '办理归还', [field('location', '归还存放地点')]);
      add('transfer', '办理调拨', [
        select('userId', '新使用人', users),
        field('location', '新使用地点'),
      ]);
    }
    if (['approved', 'in_use'].includes(r.status)) {
      add('repair', '送修登记');
      add('countAsset', '资产盘点', [
        field('location', '实盘地点'),
        select('condition', '盘点结果', [
          option('正常', '正常'),
          option('位置差异', '位置差异'),
          option('待查缺失', '待查缺失'),
        ]),
      ]);
    }
    if (r.status === 'repairing')
      add('repairDone', '维修完成', [
        field('amount', '维修费用', 'money'),
        field('reference', '维修凭证号'),
      ]);
  }
  if (key === 'services') {
    if (manage && ['draft', 'active'].includes(r.status))
      add('assign', r.status === 'draft' ? '受理派单' : '转派处理', [
        select('handlerId', '处理人', users),
        field('dueDate', '处理期限', 'date'),
      ]);
    if ((manage || r.handlerId === a.id) && r.status === 'active')
      add('resolve', '提交处理结果', [
        field('files', '处理结果附件', 'files', { required: false }),
      ]);
    if (r.ownerId === a.id && r.status === 'review') {
      add('confirm', '确认完成');
      add('reopen', '退回继续处理');
    }
  }
  if (key === 'meetings' && edit) {
    if (r.status === 'draft') add('reserve', '确认预约');
    if (r.status === 'approved') add('finishMeeting', '会议结束');
  }
  if (manage && key === 'seals' && r.status === 'approved') {
    add('stamp', '登记用印完成', [
      field('reference', '用印登记号'),
      field('files', '盖章后文件', 'files'),
    ]);
    add('borrowSeal', '办理印章外借', [
      select('userId', '借用人', users),
      field('dueDate', '预计归还日', 'date'),
    ]);
  }
  if (manage && key === 'seals' && r.status === 'in_use')
    add('returnSeal', '印章归还', [
      field('reference', '归还登记号'),
      field('files', '用印结果附件', 'files'),
    ]);
  if (manage && key === 'officedocuments') {
    if (r.status === 'draft') add('publishDocument', '发布生效版本');
    if (r.status === 'published') add('archiveDocument', '作废归档');
    if(r.status==='published' && canDraftDocumentNotice(s,a,r))add('draftNotice','生成发布通知草稿',[select('acknowledgement','员工确认要求',[option('需要签收','需要签收'),option('仅通知','仅通知')])]);
    if (['published', 'archived'].includes(r.status))
      add('reviseDocument', '建立新版本', [
        field('edition', '新版本号'),
        field('startDate', '新版本生效日期', 'date'),
      ]);
  }
  if (manage && key === 'officecontracts' && ['approved', 'completed'].includes(r.status)) {
    add('renewContract', '建立续签单', [
      field('code', '新合同编号'),
      field('startDate', '续签开始日期', 'date'),
      field('endDate', '续签结束日期', 'date'),
      field('amount', '续签金额', 'money'),
    ]);
    if (r.status === 'approved') add('closeContract', '合同履行完毕');
  }
  if ((manage || r.handlerId === a.id) && key === 'handovers') {
    if (r.status === 'draft') add('startHandover', '开始办理');
    if (r.status === 'active')
      add('completeHandover', '确认交接完成', [
        field('confirmed', '已逐项确认清单及交接结果', 'confirm'),
      ]);
  }
  if (
    edit &&
    ['draft', 'pending', 'approved', 'active'].includes(r.status) &&
    !OFFICE_MASTERS.has(key) &&
    (!['assets', 'officedocuments'].includes(key) || r.status === 'draft')
  ) {
    const hasPhysical = key === 'purchases' && events(s, a).some((e) => e.purchaseId === r.id);
    if (!hasPhysical && !(key==='requisitions' && r.issuedQuantity>0) && (manage || r.ownerId === a.id)) add('cancel', '取消单据');
  }
  extendOfficeActions(s,a,r,key,{add,field,select,option,manage,users,refs});
  return actions;
}

export function handleOffice({ path, method, body, state, actor, store, send, url }) {
  if(path==='/api/business/meetings/calendar'&&method==='GET'){send(officeCalendar(state,actor,url));return true;}
  if (path === '/api/business/handovers/sync' && method === 'POST') {
    if (
      !operator(state, actor) ||
      !full(
        state,
        actor,
        {
          type: 'biz_handovers',
          tenantId: actor.tenantId,
          ownerId: actor.id,
          deptId: actor.deptId,
        },
        'create',
      )
    )
      fail(403, '没有生成行政交接单的权限');
    if (Object.keys(body).length) fail(400, '此操作不接受额外参数');
    let count = 0;
    store.transaction(() => {
      if (store.storage === 'mysql')
        store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(
          state.users
            .filter((u) => own(actor, u))
            .map((u) => u.id)
            .sort()[0],
        );
      const s = store.load(),
        today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' }),
        plans = [];
      for (const e of s.employees.filter((e) => own(actor, e) && e.ownerId)) {
        if (
          !s.hr_records.some(r=>own(actor,r)&&r.type==='biz_handovers'&&r.employeeUserId===e.ownerId&&r.category==='入职准备'&&/^(onboard|candidate):/.test(r.sourceKey||'')) &&
          ['active', 'probation'].includes(e.status) &&
          e.joinDate <= today &&
          Date.parse(today) - Date.parse(e.joinDate) <= 30 * 86400000
        )
          plans.push({
            e,
            source: 'join:' + e.id + ':' + e.joinDate,
            category: '入职准备',
            dueDate: e.joinDate,
            checklist: '工位及办公环境确认\n电脑等资产交付并登记领用\n门禁及必要办公物品交付',
          });
        for (const leaving of s.hr_records.filter(
          (r) =>
            own(actor, r) &&
            r.type === 'oa_offboarding' &&
            r.ownerId === e.ownerId &&
            ['pending', 'processing', 'completed'].includes(r.status),
        ))
          plans.push({
            e,
            source: 'leave:' + leaving.id,
            category: '离职交接',
            dueDate: leaving.lastDate,
            checklist: '核对并归还员工名下资产\n归还借用印章及办公物品\n交回门禁钥匙并确认工位清理',
          });
      }
      for (const onboarding of s.hr_records.filter(r=>own(actor,r)&&r.type==='oa_onboarding'&&['pending','processing'].includes(r.status))) {
        const account=s.users.find(u=>own(actor,u)&&u.id===onboarding.ownerId);
        if(!account)continue;
        const e=s.employees.find(e=>own(actor,e)&&e.ownerId===account.id)||{id:account.id,ownerId:account.id,name:onboarding.name,employeeNo:'待入职',deptId:onboarding.deptId};
        if(s.hr_records.some(r=>own(actor,r)&&r.type==='biz_handovers'&&r.sourceKey===('join:'+e.id+':'+onboarding.startDate)))continue;
        plans.push({e,source:'onboard:'+onboarding.id,category:'入职准备',dueDate:onboarding.startDate,checklist:'工位及办公环境确认\n电脑等资产交付并登记领用\n门禁及必要办公物品交付'});
      }
      for (const plan of plans) {
        const { e } = plan;
        if (
          s.hr_records.some(
            (r) => own(actor, r) && r.type === 'biz_handovers' && r.sourceKey === plan.source,
          )
        )
          continue;
        const now = new Date().toISOString(),
          row = {
            id: nextId(),
            type: 'biz_handovers',
            tenantId: actor.tenantId,
            ownerId: actor.id,
            deptId: e.deptId,
            name: `${plan.category} · ${e.name}（${e.employeeNo}）`,
            employeeUserId: e.ownerId,
            handlerId: actor.id,
            category: plan.category,
            dueDate: plan.dueDate,
            checklist: plan.checklist,
            sourceKey: plan.source,
            status: 'draft',
            version: 1,
            files: [],
            notes: '根据人事档案生成，请确认实际准备或归还结果。',
            createdAt: now,
            updatedAt: now,
            history: [{ at: now, actor: actor.realName, action: '从人事档案生成' }],
          };
        if (!full(s, actor, row, 'create')) continue;
        store.put('hr_records', row);
        s.hr_records.push(row);
        store.audit(actor, '生成行政交接', row.id, plan.source);
        count++;
      }
      for(const candidate of s.hr_records.filter(r=>own(actor,r)&&r.type==='oa_recruitment'&&r.stage==='offered')) {
        const sourceKey=`candidate:${candidate.id}`;
        if(s.hr_records.some(r=>own(actor,r)&&r.type==='biz_handovers'&&r.sourceKey===sourceKey))continue;
        const row={id:nextId(),type:'biz_handovers',tenantId:actor.tenantId,ownerId:actor.id,deptId:candidate.deptId,name:`入职准备 · ${candidate.name}（待入职）`,employeeUserId:'',category:'入职准备',dueDate:'',handlerId:actor.id,checklist:'工位及办公环境确认\n电脑等资产预留\n门禁及必要办公物品准备',sourceKey,status:'draft',version:1,files:[],notes:'来自已发 offer 候选人，请先安排交接日期。确认入职后自动关联员工账号。',createdAt:new Date().toISOString(),history:[]};
        if(!full(s,actor,row,'create'))continue;
        store.put('hr_records',row);s.hr_records.push(row);count++;
      }
    });
    send({ created: count });
    return true;
  }
  const match = /^\/api\/business\/([a-z]+)\/([^/]+)\/office$/.exec(path);
  if (!match || !OFFICE_KEYS.has(match[1])) return false;
  const [, key, encodedId] = match;
  const id=decodeURIComponent(encodedId);
  const module = moduleFor(key);
  const find = (s) =>
    s.hr_records.find((r) => r.id === id && r.type === module.type && own(actor, r));
  const read = (s, row) => {
    if (!row || !full(s, actor, row)) fail(403, '办理详情需要当前记录全部业务字段的查看权限');
    const related = events(s, actor).filter((e) =>
      [e.subjectId, e.stockId, e.purchaseId, e.assetId].includes(id),
    );
    const result = {
      version: row.version,
      actions: actionsFor(s, actor, row, key),
      records: related.map(({ tenantId, type, ...e }) => e),
      messages: [],
      links: [],
      items: row.items || [],
    };
    if (key === 'supplies') {
      result.stock = balance(s, actor, id);
      if (result.stock <= (row.minimum || 0))
        result.messages.push(
          `库存 ${result.stock} ${row.unit}，已达到补货预警线 ${row.minimum || 0}`,
        );
    }
    if (key === 'purchases') {
      result.items = (row.items || []).map((item, index) => ({
        ...item,
        received: related
          .filter((e) => e.lineIndex === index)
          .reduce(
            (n, e) =>
              n +
              (e.kind === 'receive' ? e.quantity : e.kind === 'returnPurchase' ? -e.quantity : 0),
            0,
          ),
      }));
      result.links = byType(s, actor, 'payments')
        .filter((p) => p.purchaseId === id && full(s, actor, p))
        .map((p) => ({
          id: p.id,
          label: `${p.name} · ${p.status === 'completed' ? '已结算' : '办理中'} · ¥${p.amount}`,
          path: '/business/finance/payments',
          query: p.name,
        }));
    }
    if (key === 'officecontracts') {
      const days = Math.ceil((Date.parse(row.endDate + 'T23:59:59+08:00') - Date.now()) / 86400000);
      if (days <= (row.remindDays ?? 30) && row.status === 'approved')
        result.messages.push(
          days < 0
            ? `合同已到期 ${-days} 天，请办理续签或关闭`
            : `合同将在 ${days} 天后到期，请安排续签`,
        );
    }
    if (
      key === 'officedocuments' &&
      row.status === 'published' &&
      row.endDate &&
      row.endDate < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
    )
      result.messages.push('文件已超过有效期，请作废归档或发布新版本。');
    if (
      key === 'services' &&
      !['completed', 'cancelled'].includes(row.status) &&
      row.dueDate < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
    )
      result.messages.push('已超过处理期限，请跟进处理人');
    if (key === 'handovers') {
      result.items = byType(s, actor, 'assets')
        .filter(
          (r) =>
            r.holderId === row.employeeUserId ||
            (r.status === 'in_use' && r.memberIds?.includes(row.employeeUserId)),
        )
        .filter((r) => full(s, actor, r))
        .map((r) => ({ name: r.name, code: r.code, location: r.location, status: r.status }));
      result.messages.push(
        row.category === '离职交接'
          ? '完成前将再次核对员工名下资产及借出印章，未归还时禁止完成。'
          : '按准备清单完成工位、设备和物品交付；资产领用请在资产管理登记。',
      );
    }
    if (key === 'rooms')
      result.items = byType(s, actor, 'meetings')
        .filter(
          (r) => r.roomId === id && r.status === 'approved' && Date.parse(r.endAt) > Date.now(),
        )
        .map((r) => ({
          name: full(s, actor, r) ? r.name : '已占用',
          startAt: r.startAt,
          endAt: r.endAt,
        }));
    extendOfficeRead(s,actor,row,key,result);
    if(key==='officedocuments'&&full(s,actor,row,'update')) {
      result.receipts=documentReceipts(s,actor.tenantId,row.id);
      result.links.push(...s.hr_records.filter(n=>own(actor,n)&&n.type==='oa_notice'&&n.officeDocumentId===row.id).map(n=>({id:n.id,label:`发布通知 · ${n.name} · ${n.status==='draft'?'待配置接收群体并推送':'已推送'}`,path:'/oa/notice',query:n.name})));
    }
    return result;
  };
  if (method === 'GET') {
    send(read(state, find(state)));
    return true;
  }
  if (method !== 'POST') fail(405, '不支持的操作');
  let result;
  store.transaction(() => {
    if (store.storage === 'mysql')
      store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(
        state.users
          .filter((u) => own(actor, u))
          .map((u) => u.id)
          .sort()[0],
      );
    const s = store.load(),
      current = find(s);
    if (!current || !full(s, actor, current)) fail(403, '没有此单据办理权限');
    if (body.version !== current.version) fail(409, '单据已变化，请刷新后重试');
    const action = actionsFor(s, actor, current, key).find((a) => a.key === body.action);
    if (!action) fail(403, '当前人员或单据状态不能执行此操作');
    if (
      Object.keys(body).some(
        (k) => !['version', 'action', 'note', ...action.fields.map((f) => f.key)].includes(k),
      )
    )
      fail(400, '包含不允许的办理参数');
    const note = text(body.note, '办理说明');
    if(body.action==='cancel' && key==='officecontracts' && ((current.paymentPlans||[]).some(p=>p.status==='accepted') || officeFinanceSummary(s,current).committed>0)) fail(409,'合同已有履约或应付，请先处理履约及财务记录');
    for (const f of action.fields) {
      const v = body[f.key];
      if (!f.required && (v === undefined || v === '' || v === null)) continue;
      if (f.kind === 'select' && !f.options.some((o) => o.id === v))
        fail(400, `请选择有效${f.label}`);
      if (['number', 'quantity'].includes(f.kind))
        number(v, f.label, f.kind === 'quantity' ? 0 : 1);
      if (
        f.kind === 'money' &&
        (typeof v !== 'number' ||
          !Number.isFinite(v) ||
          v < 0 ||
          v > 1e10 ||
          Math.abs(v * 100 - Math.round(v * 100)) > 0.0001)
      )
        fail(400, '金额须为非负数，最多两位小数');
      if (f.kind === 'date') date(v, f.label);
      if (f.kind === 'text') text(v, f.label, 200);
      if (f.kind === 'confirm' && v !== true) fail(400, '请确认已完成清单');
      if (f.kind === 'files' && (!Array.isArray(v) || (f.required && !v.length) || v.length > 20))
        fail(400, '请上传办理凭证文件，最多20份');
    }
    let row = structuredClone(current);
    const now = new Date().toISOString();
    const append = (target, label, detail = note) => {
      const updated = {
        ...target,
        version: (target.version || 0) + 1,
        updatedAt: now,
        history: [
          ...(target.history || []),
          { at: now, actor: actor.realName, action: label, note: detail },
        ],
      };
      store.put('hr_records', updated);
      return updated;
    };
    const event = (data) => {
      const e = {
        id: nextId(),
        type: 'office_event',
        tenantId: actor.tenantId,
        subjectId: id,
        kind: body.action,
        label: action.label,
        actor: actor.realName,
        at: now,
        note,
        ...data,
      };
      store.put('hr_records', e);
      return e;
    };
    const target = (type, targetId, permission = 'read') => {
      const r = byType(s, actor, type).find((r) => r.id === targetId);
      if (!r || !full(s, actor, r, permission)) fail(403, '关联业务不存在或没有办理权限');
      return r;
    };
    const user = (uid) => {
      const u = s.users.find((u) => u.id === uid && own(actor, u) && u.enabled);
      if (!u) fail(400, '人员已停用');
      return u;
    };
    const requireCreate = (type, deptId = row.deptId) => {
      if (
        !full(
          s,
          actor,
          { type: 'biz_' + type, tenantId: actor.tenantId, ownerId: actor.id, deptId },
          'create',
        )
      )
        fail(403, '没有创建关联单据的权限');
    };
    const create = (type, values) => {
      requireCreate(type, values.deptId || row.deptId);
      const r = {
        id: nextId(),
        type: 'biz_' + type,
        tenantId: actor.tenantId,
        ownerId: actor.id,
        deptId: row.deptId,
        status: 'draft',
        version: 0,
        createdAt: now,
        files: [],
        memberIds: [],
        ...values,
      };
      return append(r, '关联生成', note);
    };
    const attach = () => {
      if (!body.files?.length) return [];
      const seen = new Set();
      return body.files.map((file) => {
        if (
          !file ||
          Object.keys(file).some((k) => k !== 'uploadId') ||
          typeof file.uploadId !== 'string' ||
          seen.has(file.uploadId)
        )
          fail(400, '附件参数无效');
        seen.add(file.uploadId);
        const uploaded = uploadedMaterial(file.uploadId, actor);
        const fileRow = { ...uploaded, id: nextId() };
        store.put('attachments', {
          ...fileRow,
          tenantId: actor.tenantId,
          businessId: id,
          uploadedAt: now,
        });
        row.files = [...(row.files || []), fileRow];
        return { id: fileRow.id, name: fileRow.name, size: fileRow.size, mimeType: fileRow.mimeType };
      });
    };
    const is = (name) => body.action === name;
    if(is('draftNotice')) {const notice=draftDocumentNotice(store,s,actor,row,body);event({noticeId:notice.id});}
    else if (applyOfficeWorkflow({s,actor,row,key,body,store,append,event,target,user,create,attach,balance})) { /* handled by the linked workflow */ }
    else if (is('activate')) row.status = 'active';
    else if (is('deactivate')) {
      if (
        key === 'rooms' &&
        byType(s, actor, 'meetings').some(
          (b) => b.roomId === id && b.status === 'approved' && Date.parse(b.endAt) > Date.now(),
        )
      )
        fail(409, '会议室仍有未结束的预约');
      if (
        key === 'sealregister' &&
        byType(s, actor, 'seals').some((b) => b.sealId === id && b.status === 'in_use')
      )
        fail(409, '印章尚未归还');
      if (key === 'supplies' && balance(s, actor, id) !== 0)
        fail(409, '物资仍有库存，请先处理库存');
      row.status = 'inactive';
    } else if (is('submit')) {
      if (key === 'purchases' && (!row.supplierId || !row.buyerId || row.stage !== '确认下单'))
        fail(400, '请先选择供应商、采购经办人，补充询价依据并确认下单');
      if (key === 'purchases') text(row.comparison, '询价与选型依据');
      if (key === 'seals' && (!row.sealId || !row.files?.length))
        fail(400, '请关联实物印章并上传待用印文件');
      validateOfficeRecord(s, actor, module, row, current);
      row.reviewerId = body.reviewerId;
      row.status = 'pending';
    } else if (is('approve')) {
      validateOfficeRecord(s, actor, module, row, current);
      row.status = 'approved';
      row.reviewedBy = actor.id;
    } else if (is('reject') || is('withdraw')) row.status = 'draft';
    else if (is('cancel')) row.status = 'cancelled';
    else if (is('receive')) {
      const index = Number(body.lineIndex),
        item = row.items[index];
      const received = events(s, actor)
        .filter((e) => e.purchaseId === id && e.lineIndex === index)
        .reduce(
          (n, e) =>
            n + (e.kind === 'receive' ? e.quantity : e.kind === 'returnPurchase' ? -e.quantity : 0),
          0,
        );
      if (received + body.quantity > item.quantity) fail(409, '本次收货超过剩余采购数量');
      const assets = [];
      let stock;
      if (body.disposition === 'supply') {
        stock = target('supplies', body.stockId, 'update');
        if (stock.status !== 'active') fail(400, '物资已停用');
      }
      if (body.disposition === 'asset') {
        number(body.quantity, '本次资产数量', 1, 100);
        for (let i = 0; i < body.quantity; i++)
          assets.push(
            create('assets', {
              name: item.name,
              code: 'AST-' + randomUUID().slice(0, 12).toUpperCase(),
              category: '其他',
              amount: item.price,
              location: body.location,
              custodianId: actor.id,
              holderId: '',
              status: 'approved',
              purchaseId: id,
              notes: `采购验收入库：${body.reference}`,
            }).id,
          );
      }
      const receipt = event({
        purchaseId: id,
        lineIndex: index,
        itemName: item.name,
        quantity: body.quantity,
        unitPrice: item.price,
        disposition: body.disposition,
        stockId: stock?.id,
        delta: stock ? body.quantity : 0,
        assetIds: assets,
        reference: body.reference,
        location: body.location,
        files: attach(),
      });
      if (stock) append(stock, '采购入库', `${item.name} +${body.quantity}；${body.reference}`);
      const all = [...events(s, actor), receipt];
      row.status = row.items.every(
        (x, i) =>
          all
            .filter((e) => e.purchaseId === id && e.lineIndex === i)
            .reduce(
              (n, e) =>
                n +
                (e.kind === 'receive' ? e.quantity : e.kind === 'returnPurchase' ? -e.quantity : 0),
              0,
            ) === x.quantity,
      )
        ? 'completed'
        : 'partial';
    } else if (is('returnPurchase')) {
      const receipt = events(s, actor).find(
        (e) => e.id === body.receiptId && e.purchaseId === id && e.kind === 'receive',
      );
      if (!receipt) fail(400, '原验收记录不存在');
      const prior = events(s, actor).filter(
        (e) => e.receiptId === receipt.id && e.kind === 'returnPurchase',
      );
      if (prior.reduce((n, e) => n + e.quantity, 0) + body.quantity > receipt.quantity)
        fail(409, '退货数量超过可退数量');
      const totalAccepted = events(s, actor)
        .filter((e) => e.purchaseId === id)
        .reduce(
          (n, e) =>
            n +
            (e.kind === 'receive' ? 1 : e.kind === 'returnPurchase' ? -1 : 0) *
              (e.quantity || 0) *
              Math.round((e.unitPrice || 0) * 100),
          0,
        );
      const committed = Math.round(officeFinanceSummary(s,row).committed * 100);
      if (committed > totalAccepted - body.quantity * Math.round(receipt.unitPrice * 100))
        fail(409, '退货后金额低于已申请付款金额，请先处理付款申请或退款');
      if (receipt.stockId) {
        const stock = target('supplies', receipt.stockId, 'update');
        if (balance(s, actor, stock.id) < body.quantity) fail(409, '库存不足，无法退货');
        append(stock, '采购退货', note);
      }
      const returned = new Set(prior.flatMap((e) => e.assetIds || []));
      const available = (receipt.assetIds || [])
        .filter((x) => !returned.has(x))
        .map((x) => target('assets', x, 'update'))
        .filter((x) => x.status === 'approved' && !x.holderId);
      if (receipt.disposition === 'asset' && available.length < body.quantity)
        fail(409, '待退资产正在领用或维修，须先归还');
      const assets = available.slice(0, body.quantity);
      for (const asset of assets) append({ ...asset, status: 'cancelled' }, '采购退回', note);
      event({
        purchaseId: id,
        lineIndex: receipt.lineIndex,
        itemName: receipt.itemName,
        unitPrice: receipt.unitPrice,
        receiptId: receipt.id,
        quantity: body.quantity,
        stockId: receipt.stockId,
        delta: receipt.stockId ? -body.quantity : 0,
        assetIds: assets.map((a) => a.id),
        reference: body.reference,
      });
      row.status = 'partial';
    } else if (['opening', 'issue', 'returnStock', 'count'].includes(body.action)) {
      const before = balance(s, actor, id);
      let delta = body.quantity,
        extra = {};
      if (is('issue')) {
        const u = user(body.userId);
        delta = -body.quantity;
        extra = { userId: u.id, person: u.realName };
      }
      if (is('returnStock')) {
        const original = events(s, actor).find(
          (e) => e.id === body.issueId && e.stockId === id && ['issue','fulfillRequest'].includes(e.kind),
        );
        if (!original) fail(400, '领用记录不存在');
        const returned = events(s, actor)
          .filter((e) => e.issueId === original.id)
          .reduce((n, e) => n + e.quantity, 0);
        if (returned + body.quantity > original.quantity) fail(409, '退回数量超过领用数量');
        extra = { issueId: original.id, userId: original.userId, person: original.person };
      }
      if (is('count')) delta = body.quantity - before;
      if (before + delta < 0) fail(409, '库存不足');
      event({
        stockId: id,
        quantity: body.quantity,
        delta,
        before,
        after: before + delta,
        reference: body.reference || '',
        ...extra,
      });
    } else if (is('activateAsset')) {
      row.status = 'approved';
      row.custodianId = body.custodianId;
      row.location = body.location;
    } else if (is('checkout') || is('transfer')) {
      const u = user(body.userId);
      row.holderId = u.id;
      row.memberIds = [u.id];
      row.location = body.location;
      row.returnDueDate = body.dueDate || '';
      row.status = 'in_use';
      event({
        assetId: id,
        userId: u.id,
        person: u.realName,
        previousHolder: current.holderId || '',
        location: body.location,
      });
    } else if (is('returnAsset')) {
      event({ assetId: id, userId: row.holderId || row.memberIds?.[0], location: body.location });
      row.holderId = '';
      row.memberIds = [];
      row.location = body.location;
      row.returnDueDate = '';
      row.status = 'approved';
    } else if (is('retire')) {
      if (row.holderId || row.memberIds?.length) fail(409, '资产尚未归还');
      row.status = 'completed';
      event({ assetId: id });
    } else if (is('repair')) {
      row.beforeRepair = row.status;
      row.status = 'repairing';
      event({ assetId: id });
    } else if (is('repairDone')) {
      row.status = row.beforeRepair === 'in_use' ? 'in_use' : 'approved';
      event({ assetId: id, amount: body.amount, reference: body.reference });
    } else if (is('countAsset')) {
      event({
        assetId: id,
        condition: body.condition,
        previousLocation: row.location,
        location: body.location,
      });
      row.lastCountAt = now;
      row.lastCountResult = body.condition;
      if (body.condition !== '待查缺失') row.location = body.location;
    } else if (is('assign')) {
      row.handlerId = user(body.handlerId).id;
      row.dueDate = body.dueDate;
      row.status = 'active';
      event({ person: user(body.handlerId).realName });
    } else if (is('resolve')) {
      row.status = 'review';
      row.result = note;
      event({ files: attach() });
    } else if (is('confirm')) row.status = 'completed';
    else if (is('reopen')) row.status = 'active';
    else if (is('reserve')) {
      if (Date.parse(row.startAt) <= Date.now()) fail(400, '只能预约未来时段');
      const room = target('rooms', row.roomId);
      if (room.status !== 'active') fail(409, '会议室已停用');
      if (!row.attendeeCount || row.attendeeCount > room.capacity)
        fail(400, '参会人数超过会议室容量或未填写');
      const day = (v) => new Date(v).toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
      if (
        day(row.startAt) !== day(row.endAt) ||
        localTime(row.startAt) < room.openTime ||
        localTime(row.endAt) > room.closeTime
      )
        fail(400, '预约须在同一天的会议室开放时间内');
      if (
        byType(s, actor, 'meetings').some(
          (b) =>
            b.id !== id &&
            (b.roomId === room.id || (!b.roomId && b.room === room.name)) &&
            b.status === 'approved' &&
            Date.parse(b.startAt) < Date.parse(row.endAt) &&
            Date.parse(b.endAt) > Date.parse(row.startAt),
        )
      )
        fail(409, '该时段会议室已被预约');
      row.room = room.name;
      row.status = 'approved';
    } else if (is('finishMeeting')) {
      if (Date.parse(row.startAt) > Date.now()) fail(400, '会议尚未开始');
      row.status = 'completed';
    } else if (['stamp', 'borrowSeal', 'returnSeal'].includes(body.action)) {
      const seal = target('sealregister', row.sealId);
      if (
        !is('returnSeal') &&
        (seal.status !== 'active' ||
          byType(s, actor, 'seals').some(
            (r) => r.id !== id && r.sealId === seal.id && r.status === 'in_use',
          ))
      )
        fail(409, '印章已停用或正在外借');
      if (is('borrowSeal')) {
        row.borrowerId = user(body.userId).id;
        row.returnDate = body.dueDate;
        row.status = 'in_use';
        event({ person: user(body.userId).realName, dueDate: body.dueDate });
      } else {
        row.reference = body.reference;
        row.status = 'completed';
        event({ reference: body.reference, files: attach() });
      }
    } else if (is('publishDocument')) {
      if (!row.files?.length) fail(400, '发布前请上传文件正文');
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
      if (row.startDate > today) fail(400, '尚未到生效日期，请在生效日发布');
      if (row.endDate && row.endDate < today) fail(400, '文件已经过期');
      for (const previous of byType(s, actor, 'officedocuments').filter(
        (d) => d.id !== id && d.code === row.code && d.status === 'published',
      )) {
        if (!full(s, actor, previous, 'update')) fail(403, '无权替换原有效版本');
        append({ ...previous, status: 'archived' }, '新版本替代', row.edition);
      }
      row.status = 'published';
      row.publishedAt = now;
    } else if (is('archiveDocument')) row.status = 'archived';
    else if (is('reviseDocument')) {
      if (
        byType(s, actor, 'officedocuments').some(
          (d) => d.code === row.code && d.edition === body.edition,
        )
      )
        fail(409, '版本号已存在');
      const next = create('officedocuments', {
        name: row.name,
        code: row.code,
        category: row.category,
        edition: body.edition,
        startDate: body.startDate,
        notes: `基于${row.edition}修订；请上传新版文件。`,
        previousId: id,
      });
      event({ newRecordId: next.id, edition: body.edition });
    } else if (is('renewContract')) {
      if (body.endDate < body.startDate) fail(400, '合同结束日期不能早于开始日期');
      if (byType(s, actor, 'officecontracts').some((c) => c.code === body.code))
        fail(409, '合同编号已存在');
      const next = create('officecontracts', {
        name: row.name + '（续签）',
        code: body.code,
        category: row.category,
        supplierId: row.supplierId,
        startDate: body.startDate,
        endDate: body.endDate,
        amount: body.amount,
        remindDays: row.remindDays ?? 30,
        handlerId: row.handlerId,
        renewalOf: id,
        notes: `续签原合同${row.code}；${note}`,
      });
      event({ newRecordId: next.id });
    } else if (is('closeContract')) {
      const plans=(row.paymentPlans||[]).filter(p=>p.status!=='cancelled');
      if (!plans.length || plans.some(p=>p.status!=='accepted') || Math.round(plans.reduce((n,p)=>n+p.amount,0)*100)!==Math.round(row.amount*100) || Math.round(officeFinanceSummary(s,row).paid*100)!==Math.round(row.amount*100)) fail(409,'请先完成全部履约计划及付款核销');
      row.status='completed';
    }
    else if (is('startHandover')) {
      date(row.dueDate,'交接办理期限');
      if (!s.employees.some((e) => own(actor, e) && e.ownerId === row.employeeUserId) && !s.hr_records.some(r=>own(actor,r)&&r.type==='oa_onboarding'&&r.ownerId===row.employeeUserId) && !s.hr_records.some(r=>own(actor,r)&&r.type==='oa_recruitment'&&r.stage==='offered'&&row.sourceKey===`candidate:${r.id}`))
        fail(400, '关联员工档案不存在');
      text(row.checklist, '准备或交接清单');
      row.tasks = handoverTasks(row);
      row.status = 'active';
    } else if (is('completeHandover')) {
      if (!handoverTasks(row).length || handoverTasks(row).some(t=>t.status!=='completed')) fail(409,'请先逐项完成交接事项');
      if (row.category === '离职交接') {
        if (
          byType(s, actor, 'assets').some(
            (a) =>
              (a.holderId === row.employeeUserId || a.memberIds?.includes(row.employeeUserId)) &&
              ['in_use', 'repairing'].includes(a.status),
          )
        )
          fail(409, '员工名下仍有未归还资产，请先办理归还');
        if (
          byType(s, actor, 'seals').some(
            (a) => a.borrowerId === row.employeeUserId && a.status === 'in_use',
          )
        )
          fail(409, '员工还有未归还印章');
      }
      row.status = 'completed';
      row.completedAt = now;
      event({ employeeUserId: row.employeeUserId, checklist: row.checklist });
    } else fail(400, '未知办理操作');
    if (key==='seals' && row.contractId && ['stamp','returnSeal'].includes(body.action)) {
      const contract=byType(s,actor,'officecontracts').find(r=>r.id===row.contractId);
      if(contract) {
        const files=(row.files||[]).filter(f=>!current.files?.some(old=>old.id===f.id)).map(f=>{const file={...f,id:nextId()};store.put('attachments',{...file,tenantId:actor.tenantId,businessId:contract.id,uploadedAt:now});return file;});
        append({...contract,files:[...(contract.files||[]),...files]},'用印结果回传',row.name);
      }
    }
    if(key==='handovers' && row.sourceKey) {
      const sourceId=row.sourceKey.startsWith('leave:')?row.sourceKey.slice(6):row.sourceKey.startsWith('onboard:')?row.sourceKey.slice(8):row.sourceKey.startsWith('candidate:')?row.sourceKey.slice(10):'';
      const source=s.hr_records.find(r=>r.id===sourceId&&own(actor,r));
      if(source)store.put('hr_records',{...source,adminHandoverId:row.id,adminHandoverStatus:row.status==='completed'?'已完成':'办理中'});
    }
    row = append(row, action.label);
    if(key==='meetings'&&body.action==='cancel')meetingCancelled(store,s,actor,row);
    store.audit(actor, '行政办理:' + action.label, id, note);
    result = read(store.load(), row);
  });
  send(result);
  return true;
}

// Called from normal finance processing as well as office-generated payment requests.
export function checkPurchasePayment(state, actor, row) {
  if (!row.purchaseId) return;
  const purchase = byType(state, actor, 'purchases').find((p) => p.id === row.purchaseId);
  if (!purchase || !['partial', 'completed'].includes(purchase.status) || row.direction !== '付款')
    fail(400, '付款须关联已验收采购单');
  const accepted = events(state, actor)
    .filter((e) => e.purchaseId === purchase.id)
    .reduce(
      (n, e) =>
        n +
        (e.kind === 'receive' ? 1 : e.kind === 'returnPurchase' ? -1 : 0) *
          (e.quantity || 0) *
          Math.round((e.unitPrice || 0) * 100),
      0,
    );
  const others = Math.round(officeFinanceSummary({...state,hr_records:state.hr_records.filter(p=>p.id!==row.id)},purchase).committed*100);
  if (Math.round(row.amount * 100) + others > accepted) fail(409, '累计付款申请超过采购净验收金额');
}

export function officePending(state, actor, row) {
  if (!OFFICE_KEYS.has(row.type?.replace('biz_', '')) || !full(state, actor, row)) return false;
  return (
    (row.status === 'pending' &&
      row.ownerId !== actor.id &&
      row.reviewerId === actor.id &&
      !!full(state, actor, row, 'approve')) ||
    (['biz_services','biz_requisitions'].includes(row.type) && row.status === 'review' && row.ownerId === actor.id) ||
    (row.type === 'biz_handovers' && row.status === 'active' && handoverTasks(row).some(t=>t.handlerId===actor.id&&t.status!=='completed'))
  );
}
