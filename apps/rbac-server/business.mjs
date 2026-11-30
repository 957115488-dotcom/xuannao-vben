import {validateResearch,checkResearchTransition} from './research-rules.mjs';
import {inferredProducts,validateResearchProduct,researchReferenceExists} from './research-products.mjs';
import {releaseProductIds, iterationMonth, sortIterationsByDate} from './iteration-products.mjs';
import {validateDelivery,checkDeliveryTransition,applyDeliveryTransition,deliveryStatusLabel} from './delivery-rules.mjs';
import {validateProduct,checkProductTransition} from './product-rules.mjs';
import {comparisonRows} from './competitor-comparison.mjs';
import {productStatusLabels} from './product-flows.mjs';
import { prepareSalesRecord, checkSalesTransition, filterSalesWorklist } from './sales-rules.mjs';
import { nextId } from './snowflake.mjs';
import { validateCrm, checkCrmTransition } from './crm-rules.mjs';
import { syncCrmActivity } from './crm.mjs';
import { businessHub, businessShortcuts, filterBusinessRows, captureProductArchive } from './business-hub.mjs';
import { departmentFilter } from './list-options.mjs';
import { validateCommercialRelations } from './commercial-rules.mjs';
import { validateExecution, checkExecutionTransition, TERMINAL_STATUSES } from './execution-rules.mjs';
import { validateQualityRelations, applyQualityTransition } from './quality-rules.mjs';
import { validateCollectionPlan } from './receivable-rules.mjs';
import { applyReceivableTransition } from './receivable-service.mjs';
import { sortTableRows } from './table-sort.mjs';
import { uploadedMaterial, attachmentData } from './material-files.mjs';
import { filterTableRows } from './table-filters.mjs';
import { createHash } from 'node:crypto';
import { validateOfficeRecord, officeStatusLabels, OFFICE_MASTERS, officeOperator } from './office-rules.mjs';
import { checkPurchasePayment, officePending } from './office.mjs';
import {
  matchesScope,
  projectResource,
  isAdmin,
  userRoles,
} from './engine.mjs';
import {
  BUSINESS_MODULES,
  BUSINESS_FIELDS,
  FLOWS,
  STATUS_LABELS,
  businessRules,
  fieldModes,
  writable,
  transitions,
  projectBusiness,
  contractSupplementFields,
} from './business-model.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const requiredText = (value, label, max = 2000) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    fail(400, `${label}不能为空且长度不能超过 ${max}`);
  return value.trim();
};
const amount = (value) => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1e10 ||
    Math.abs(value * 100 - Math.round(value * 100)) > 0.0001
  )
    fail(400, '金额必须是非负数，最多两位小数');
  return Math.round(value * 100);
};
const sameTenant = (state, actor) =>
  state.hr_records.filter(
    (row) => row.tenantId === actor.tenantId && row.type?.startsWith('biz_'),
  );
function visibleRelation(state, actor, target, id) {
  const module = BUSINESS_MODULES.find((item) => item.key === target);
  const row = (module ? state.hr_records : state.resources).find(
    (item) =>
      item.id === id &&
      item.tenantId === actor.tenantId &&
      item.type === (module?.type || target),
  );
  return (
    row &&
    (module
      ? projectBusiness(state, actor, row, module)
      : projectResource(state, actor, row))
  );
}
function searchBusinessRows(rows, query, module, state, actor) {
  const normalize = (value) => String(value).normalize('NFKC').trim().toLowerCase();
  const keyword = normalize(query || '');
  if (!keyword) return rows;
  const relations = module.fields.filter(field => ['relation', 'relations'].includes(field.kind));
  const names = new Map();
  return rows.filter(row => {
    if (Object.entries(row).some(([key, value]) =>
      !key.startsWith('_') && !['history', 'files'].includes(key) &&
      typeof value === 'string' && value !== '***' && normalize(value).includes(keyword),
    )) return true;
    // Join only projected references to authorized names. Never search raw related content.
    return relations.some(field => {
      const ids = Array.isArray(row[field.key]) ? row[field.key] : [row[field.key]];
      return ids.some(id => {
        if (!id || id === '***') return false;
        const key = `${field.target}:${id}`;
        if (!names.has(key)) {
          const related = visibleRelation(state, actor, field.target, id);
          names.set(key, related?.name && related.name !== '***' ? normalize(related.name) : '');
        }
        return names.get(key).includes(keyword);
      });
    });
  });
}
function validate(state, actor, module, input, existing) {
  for (const key of Object.keys(input))
    if (!module.fields.some((field) => field.key === key))
      fail(400, `不允许写入字段 ${key}`);
  const values = { ...input };
  for (const field of module.fields) {
    const value = input[field.key];
    if (value === undefined) continue;
    if (field.kind === 'comparisonRows') {
      values[field.key]=comparisonRows(value);
      continue;
    }
    if (existing && ['department','member','members'].includes(field.kind) && JSON.stringify(value) === JSON.stringify(existing[field.key])) continue;
    if (value === '' || value === null) {
      if (field.required) fail(400, `${field.label}不能为空`);
      values[field.key] = '';
      continue;
    }
    switch (field.kind) {
      case 'hours':
      case 'percent':
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > (field.kind === 'percent' ? 100 : 1000000) || Math.abs(value * 100 - Math.round(value * 100)) > 0.0001) fail(400, `${field.label}必须是有效非负数，最多两位小数`);
        break;
      case 'money':
        amount(value);
        break;
      case 'signedmoney':
        if (typeof value !== 'number' || !Number.isFinite(value)) fail(400,'费用变化必须是有效数字');
        amount(Math.abs(value));
        break;
      case 'relations':
        if (!Array.isArray(value) || value.length > 200 || new Set(value).size !== value.length || value.some(id => typeof id !== 'string' || !visibleRelation(state,actor,field.target,id))) fail(400,`${field.label}包含无效或不可访问的关联项`);
        break;
      case 'acceptanceItems':
        if (!Array.isArray(value) || value.length > 100) fail(400,'验收清单最多 100 项');
        values[field.key] = value.map(item => {
          if (!item || typeof item !== 'object' || Object.keys(item).some(k=>!['name','criteria','result','rectification'].includes(k))) fail(400,'验收事项格式无效');
          if (!['待验收','通过','不通过'].includes(item.result)) fail(400,'验收结果无效');
          const result = {name:requiredText(item.name,'验收项目',200), criteria:requiredText(item.criteria,'验收标准',2000), result:item.result, rectification:typeof item.rectification === 'string' ? item.rectification.trim() : ''};
          if (result.rectification.length > 2000) fail(400,'整改要求过长');
          if (result.result === '不通过') requiredText(result.rectification,'整改要求');
          return result;
        });
        break;
      case 'number':
        if (!Number.isInteger(value) || value < 1 || value > 1000000)
          fail(400, `${field.label}必须为正整数`);
        break;
      case 'quantity':
        if (!Number.isSafeInteger(value) || value < 0 || value > 1000000) fail(400, `${field.label}必须为非负整数`);
        break;
      case 'time':
        if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) fail(400, '时间格式应为 HH:mm');
        break;
      case 'member':
        if (!memberOptions(state, actor, module).some(u => u.id === value)) fail(400, `${field.label}不在可选人员范围内`);
        break;
      case 'select':
        if (!field.options.includes(value)) fail(400, `${field.label}选项无效`);
        break;
      case 'date':
        if (
          typeof value !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
          !Number.isFinite(Date.parse(value)) ||
          new Date(value).toISOString().slice(0, 10) !== value
        )
          fail(400, `${field.label}日期无效`);
        break;
      case 'datetime':
        if (
          typeof value !== 'string' ||
          !/([+-]\d{2}:\d{2}|Z)$/.test(value) ||
          !Number.isFinite(Date.parse(value))
        )
          fail(400, `${field.label}必须含时区`);
        break;
      case 'department': {
        if (
          !state.depts.some(
            (dept) => dept.id === value && dept.tenantId === actor.tenantId,
          )
        )
          fail(400, '部门无效');
        if (
          value !== actor.deptId &&
          !isAdmin(state, actor) &&
          !userRoles(state, actor).some((role) => {
            const policy = role.policies?.[module.type];
            return (
              policy?.actions?.some((action) =>
                ['create', 'update'].includes(action),
              ) &&
              matchesScope(state, actor, policy, { ownerId: '', deptId: value })
            );
          })
        )
          fail(403, '不能将单据分配到授权范围外的部门');
        break;
      }
      case 'relation':
        if (!visibleRelation(state, actor, field.target, value))
          fail(400, `${field.label}不存在或无权访问`);
        break;
      case 'members': {
        if (
          !Array.isArray(value) ||
          value.length > 200 ||
          new Set(value).size !== value.length
        )
          fail(400, '成员列表无效');
        const allowed = memberOptions(state, actor, module).map(
          (user) => user.id,
        );
        if (value.some((id) => !allowed.includes(id)))
          fail(403, '成员不在可分配范围内');
        break;
      }
      case 'items': {
        if (!Array.isArray(value) || !value.length || value.length > 100)
          fail(400, '明细需为 1–100 行');
        let total = 0;
        values.items = value.map((item) => {
          if (!item || typeof item !== 'object' || Array.isArray(item))
            fail(400, '明细格式无效');
          requiredText(item.name, '明细名称', 200);
          if (
            !Number.isInteger(item.quantity) ||
            item.quantity <= 0 ||
            item.quantity > 1000000
          )
            fail(400, '明细数量必须为正整数');
          const cents = amount(item.price) * item.quantity;
          if (!Number.isSafeInteger(cents)) fail(400, '明细金额超限');
          total += cents;
          return {
            name: item.name.trim(),
            quantity: item.quantity,
            price: item.price,
            total: cents / 100,
          };
        });
        if (total > 1e12) fail(400, '合计金额超限');
        values.amount = total / 100;
        break;
      }
      case 'files': {
        if (!Array.isArray(value) || value.length > 100)
          fail(400, '单据最多保存 100 个附件');
        const used = new Set();
        values.files = value.map((file) => {
          if (!file || typeof file !== 'object' || Array.isArray(file))
            fail(400, '附件格式无效');
          if (file.id) {
            const saved = existing?.files?.find((item) => item.id === file.id);
            if (!saved || used.has(file.id)) fail(400, '附件引用无效');
            used.add(file.id);
            return saved;
          }
          if (file.uploadId) {
            // MIME metadata is retained by material storage. Business attachment
            // tables persist the shared file reference, name and size only.
            const { name, size, fileId } = uploadedMaterial(file.uploadId, actor);
            return { id: nextId(), name, size, fileId };
          }
          const name = requiredText(file.name, '文件名', 150);
          if (
            !/\.(pdf|png|jpe?g|docx|xlsx|txt|csv)$/i.test(name) ||
            /[\\/]/.test(name)
          )
            fail(400, '附件类型不支持');
          if (
            typeof file.data !== 'string' ||
            !/^[A-Za-z0-9+/]*={0,2}$/.test(file.data)
          )
            fail(400, '附件内容无效');
          const size = Buffer.from(file.data, 'base64').length;
          if (!size || size > 1024 * 1024) fail(400, '单个附件需在 1MB 以内');
          return { id: nextId(), name, size, data: file.data };
        });
        break;
      }
      default:
        requiredText(
          value,
          field.label,
          field.kind === 'textarea' ? 10000 : 200,
        );
    }
  }
  return values;
}
function validateRow(state, actor, module, row) {
  validateDelivery(state,row,state.hr_records.find(r=>r.id===row.id&&r.tenantId===row.tenantId));
  validateProduct(state,actor,row,state.hr_records.find(r=>r.id===row.id&&r.tenantId===row.tenantId));
  validateCrm(state,row);
  validateCommercialRelations(state, row);
  validateExecution(state, row);
  validateQualityRelations(state, row);
  validateCollectionPlan(state,row);
  for (const field of module.fields)
    if (
      field.required &&
      (row[field.key] === undefined ||
        row[field.key] === '' ||
        row[field.key] === null)
    )
      fail(400, `${field.label}不能为空`);
  if (
    ['payment', 'invoice', 'quote', 'purchase'].includes(module.flow) &&
    !(row.amount > 0)
  )
    fail(400, '单据金额必须大于零');
  if (row.startDate && row.endDate && row.startDate > row.endDate)
    fail(400, '结束日期不能早于开始日期');
  if (
    row.startAt &&
    row.endAt &&
    Date.parse(row.startAt) >= Date.parse(row.endAt)
  )
    fail(400, '结束时间必须晚于开始时间');
  if (
    row.code && module.key !== 'officedocuments' &&
    sameTenant(state, actor).some(
      (item) =>
        item.type === row.type &&
        item.id !== row.id &&
        item.code === row.code &&
        item.status !== 'cancelled',
    )
  )
    fail(409, '编号已存在');
  // Revalidate references on submission; access can have changed after a draft was saved.
  for (const field of module.fields.filter(
    (field) => ['relation','relations'].includes(field.kind),
  ))
    if (
      row[field.key] &&
      !(field.kind === 'relations' ? row[field.key].every(id => visibleRelation(state,actor,field.target,id)) : visibleRelation(state, actor, field.target, row[field.key]))
    )
      fail(400, `${field.label}已不可访问，请重新选择`);
}
function memberOptions(state, actor, module) {
  return state.users
    .filter(
      (user) =>
        user.enabled &&
        user.tenantId === actor.tenantId &&
        (isAdmin(state, actor) ||
          user.id === actor.id ||
          userRoles(state, actor).some((role) => {
            const policy = role.policies?.[module.type];
            return (
              policy?.actions?.includes('read') &&
              matchesScope(state, actor, policy, {
                ownerId: user.id,
                deptId: user.deptId,
              })
            );
          })),
    )
    .map((user) => ({
      id: user.id,
      name: user.realName,
      deptId: user.deptId,
      department:
        state.depts.find((dept) => dept.id === user.deptId)?.name || '',
      employeeNo:
        state.employees.find(
          (employee) =>
            employee.ownerId === user.id &&
            employee.tenantId === actor.tenantId,
        )?.employeeNo || '',
    }));
}
function contextMemberOptions(state, actor, module) {
  const selectable = memberOptions(state, actor, module);
  const known = new Set(selectable.map(user => user.id));
  const referenced = new Set();
  for (const row of sameTenant(state, actor).filter(row => row.type === module.type)) {
    const visible = projectBusiness(state, actor, row, module);
    if (!visible) continue;
    for (const field of module.fields.filter(field => ['member','members'].includes(field.kind))) {
      const value = visible[field.key];
      for (const id of Array.isArray(value) ? value : typeof value === 'string' ? [value] : []) referenced.add(id);
    }
  }
  // Names for already-visible record references are display-only. Validation
  // continues to use memberOptions, so this does not expand assignment rights.
  return [...selectable, ...state.users.filter(user => user.tenantId === actor.tenantId && referenced.has(user.id) && !known.has(user.id)).map(user => ({
    id:user.id, name:user.realName, deptId:user.deptId,
    department:state.depts.find(dept => dept.id === user.deptId)?.name || '',
    employeeNo:state.employees.find(employee => employee.ownerId === user.id && employee.tenantId === actor.tenantId)?.employeeNo || '',
    disabled:true,
  }))];
}
function businessChecks(state, actor, module, row, step) {
  checkProductTransition(state,actor,row,step);
  checkCrmTransition(row,step);
  checkSalesTransition(state,actor,row,step);
  checkExecutionTransition(state, row, step);
  if (module.key === 'opportunities' && step.key === 'lose') requiredText(row.lostReason, '输单原因');
  if (module.key === 'contracts' && step.key === 'sign') {
    requiredText(row.signedDate, '客户签署日期');
    if (!row.files?.length) fail(409, '请先上传合同签署材料');
  }
  if (module.key === 'contracts' && step.key === 'activate') {
    requiredText(row.scope, '履约与交付范围');
    if (row.quoteId) {
      const quote = state.hr_records.find(r => r.id === row.quoteId && r.tenantId === actor.tenantId);
      if (quote?.status !== 'completed') fail(409, '关联报价尚未登记客户接受');
    }
  }
  if (module.key === 'payments') checkPurchasePayment(state, actor, row);
  if (['settle', 'issue', 'stamp', 'receive'].includes(step.key))
    requiredText(row.reference, '办理凭证号', 200);
  if (module.key === 'meetings' && step.key === 'reserve') {
    if (Date.parse(row.startAt) <= Date.now()) fail(400, '只能预约未来时段');
    if (
      row.room !== '线上会议' &&
      sameTenant(state, actor).some(
        (item) =>
          item.id !== row.id &&
          item.type === row.type &&
          item.room === row.room &&
          item.status === 'approved' &&
          Date.parse(item.startAt) < Date.parse(row.endAt) &&
          Date.parse(item.endAt) > Date.parse(row.startAt),
      )
    )
      fail(409, '该会议室在所选时间已被预约');
  }
  if (
    module.key === 'assets' &&
    step.key === 'checkout' &&
    !row.memberIds?.length
  )
    fail(400, '请在草稿中选择领用人员');
  if (module.key === 'collections' && step.key === 'settle') {
    const contract = state.hr_records.find(
      (item) => item.id === row.contractId && item.tenantId === actor.tenantId,
    );
    if (!contract || !['effective', 'completed'].includes(contract.status))
      fail(409, '销售合同尚未生效');
    const received = sameTenant(state, actor)
      .filter(
        (item) =>
          item.type === row.type &&
          item.contractId === row.contractId &&
          item.status === 'completed',
      )
      .reduce((sum, item) => sum + amount(item.amount), 0);
    if (received + amount(row.amount) > amount(contract.amount))
      fail(409, '累计回款不能超过合同金额');
  }
  if (
    module.key === 'invoices' &&
    step.key === 'issue' &&
    sameTenant(state, actor).some(
      (item) =>
        item.id !== row.id &&
        item.type === row.type &&
        item.reference === row.reference &&
        item.status === 'completed',
    )
  )
    fail(409, '发票号码已登记');
}

export function handleBusiness({
  path,
  method,
  body,
  url,
  state,
  actor,
  store,
  send,
}) {
  const hubMatch = /^\/api\/business-hub\/([a-z]+)\/([^/]+)$/.exec(path);
  if (hubMatch && method === 'GET') {
    send(businessHub(state, actor, hubMatch[1], decodeURIComponent(hubMatch[2]),store));
    return true;
  }
  if (path === '/api/business-workbench' && method === 'GET') {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
    }).format(new Date());
    const accessible = sameTenant(state, actor).flatMap((row) => {
      const module = BUSINESS_MODULES.find(
        (module) => module.type === row.type,
      );
      if (!module) return [];
      const visible = projectBusiness(state, actor, row, module);
      return visible
        ? [
            {
              ...visible,
              officePending: officePending(state, actor, row),
              module: module.title,
              path: `/business/${module.area}/${module.key}`,
            },
          ]
        : [];
    });
    const pending = accessible.filter((row) =>
      row.type==='biz_operationhandovers'&&row._access.transitions.some(step=>step.key==='accept') ||
      row.officePending || row._access.transitions.some((step) => step.permission === 'approve') ||
      row.assigneeId === actor.id && !TERMINAL_STATUSES.includes(row.status) && row._access.transitions.some(step => step.permission === 'update'),
    );
    const mine = accessible.filter(
      (row) =>
        (row.assigneeId || row.ownerId) === actor.id &&
        !TERMINAL_STATUSES.includes(row.status),
    );
    const overdue = accessible.filter(
      (row) =>
        !TERMINAL_STATUSES.includes(row.status) &&
        typeof row.dueDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(row.dueDate) &&
        row.dueDate < today,
    );
    const soonDate = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0,10);
    const soon = accessible.filter(row => !TERMINAL_STATUSES.includes(row.status) && typeof row.dueDate === 'string' && row.dueDate >= today && row.dueDate <= soonDate);
    const receivableReady=accessible.filter(row=>row.type==='biz_collections' && row.settlementSummary?.ready && !row.settlementSummary.generated);
    const compact = (rows) =>
      rows
        .sort((a,b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')))
        .map((row) => ({
          id: row.id,
          name: row.name || '授权记录',
          module: row.module,
          path: row.path,
          status: deliveryStatusLabel(row.type,row.status) || (BUSINESS_MODULES.find(m=>m.type===row.type)?.area==='product' ? productStatusLabels(BUSINESS_MODULES.find(m=>m.type===row.type))[row.status] : undefined) || STATUS_LABELS[row.status] || '—',
        }));
    send({
      counts: {
        pending: pending.length,
        mine: mine.length,
        overdue: overdue.length,
        soon: soon.length,
        receivableReady:receivableReady.length,
      },
      pending: compact(pending),
      mine: compact(mine),
      overdue: compact(overdue),
      soon: compact(soon),
      receivableReady:compact(receivableReady),
      shortcuts:businessShortcuts(state, actor),
    });
    return true;
  }
  const match =
    /^\/api\/business\/([a-z]+)(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(
      path,
    );
  if (!match) return false;
  const [, key, encodedId, operation, fileId] = match;
  const id = encodedId && decodeURIComponent(encodedId);
  const module = BUSINESS_MODULES.find((item) => item.key === key);
  if (!module) fail(404, '业务模块不存在');
  const candidate = {
    type: module.type,
    tenantId: actor.tenantId,
    ownerId: actor.id,
    deptId: actor.deptId,
  };
  if (id === 'context' && method === 'GET') {
    const rules = businessRules(state, actor, candidate, 'create');
    const relations = Object.fromEntries(
      module.fields
        .filter((field) => ['relation','relations'].includes(field.kind))
        .map((field) => {
          const target = BUSINESS_MODULES.find(
            (item) => item.key === field.target,
          );
          const rows = (target ? state.hr_records : state.resources).filter(
            (row) => row.type === (target?.type || field.target),
          );
          return [
            field.key,
            rows
              .map((row) => visibleRelation(state, actor, field.target, row.id))
              .filter((row) => row && row.name && row.name !== '***')
              .map((row) => ({ id: row.id, name: row.name,
                ...(module.area==='research' ? {productIds:inferredProducts(state,{...row,tenantId:actor.tenantId},new Set(),r=>visibleRelation(state,actor,BUSINESS_MODULES.find(m=>m.type===r.type)?.key,r.id)),} : {}),
                ...(['research','product'].includes(module.area)?{editable:!!row._access?.writable.length}:{}),
                ...(['customer','sales','product','research','delivery'].includes(module.area) ? { defaults: Object.fromEntries(({
                  opportunities:['customerId'], quotes:['customerId','opportunityId','amount'],
                  contracts:['customerId'], project:['customerId','contractId'], requirements:['productId','projectId'], productdocs:['productId','requirementId'], productprototypes:['productId','requirementId'], productreviews:['productId','requirementId'], productexperiments:['productId'],
                  milestones:module.key==='acceptances'?['projectId','deliverables']:['projectId'],
                  acceptances:['projectId','milestoneId'], tasks:['projectId'], deliverytasks:['projectId','milestoneId'], risks:['projectId'], releases:['projectId'], testcases:['projectId'], testruns:['projectId'],
                }[field.target] || []).filter(key=>row[key]!==undefined && row[key]!=='***').map(key=>[key,row[key]])) } : {}),
                ...(module.area === 'office' ? { description: [row.code, typeof row.capacity === 'number' ? `${row.capacity}人` : '', row.location].filter(v => v && v !== '***').join(' · ') } : {}),
                ...(OFFICE_MASTERS.has(field.target) ? {disabled:row.status!=='active'} : {}),
                ...(field.target==='productportfolio' ? {disabled:!['draft','active','review'].includes(row.status)} : {}) })),
          ];
        }),
    );
    let iterationProductCounts;
    if (module.area === 'research' || module.key === 'producthandoffs') {
      iterationProductCounts = Object.fromEntries((relations.productId || []).map(product => [product.id, 0]));
      for (const row of state.hr_records.filter(row => row.type === module.type)) {
        const visible = projectBusiness(state, actor, row, module);
        if (visible && Object.hasOwn(iterationProductCounts, visible.productId)) iterationProductCounts[visible.productId]++;
      }
      for (const option of module.key==='iterations' ? relations.releaseId || [] : []) {
        const release = visibleRelation(state, actor, 'releases', option.id);
        option.productIds = releaseProductIds(state, {...release, tenantId: actor.tenantId})
          .filter(id => Object.hasOwn(iterationProductCounts, id));
      }
    }
    send({
      ...(iterationProductCounts ? {productCounts:iterationProductCounts,...(module.key==='iterations'?{iterationProductCounts}:{})} : {}),
      me: { id: actor.id, name: actor.realName, deptId: actor.deptId },
      departments: state.depts
        .filter((dept) => dept.tenantId === actor.tenantId)
        .map(({ id, name, parentId }) => ({ id, name, parentId })),
      members: contextMemberOptions(state, actor, module),
      relations,
      ...(module.key==='competitoranalyses'?{comparisonVersions:state.hr_records.filter(row=>row.type===module.type).map(row=>projectBusiness(state,actor,row,module)).filter(row=>row?.ourVersion&&row.ourVersion!=='***'&&row.productId&&row.productId!=='***').map(row=>({productId:row.productId,version:row.ourVersion}))}:{}),
      create: { allowed: !!rules.length, writable: writable(rules, module) },
      officeManagement: officeOperator(state,actor),
      statuses: module.area==='product' ? productStatusLabels(module) : module.key==='invoices' || ['customer','sales','product','research','delivery'].includes(module.area)
        ? Object.fromEntries([...new Set(['draft',...(FLOWS[module.flow]||[]).flatMap(s=>[s.from,s.to]),'cancelled',...(module.key==='leads'?['converted']:[])])].map(key=>[key,deliveryStatusLabel(module.type,key)||(module.flow==='salescatalog'?({draft:'待维护',active:'已启用',inactive:'已停用',cancelled:'已取消'}[key]||STATUS_LABELS[key]):module.key==='saleshandoffs'?({draft:'待提交',pending:'待接收',completed:'已接收',cancelled:'已取消'}[key]||STATUS_LABELS[key]):module.key==='leads'&&key==='inactive'?'无效线索':module.key==='customercare'&&key==='review'?'待确认处理结果':STATUS_LABELS[key])]))
        : officeStatusLabels(module.key, STATUS_LABELS),
    });
    return true;
  }
  if ((!id || id === 'export') && method === 'GET') {
    const exporting = id === 'export';
    let rows = sameTenant(state, actor)
      .filter((row) => row.type === module.type)
      .map((row) =>
        projectBusiness(
          state,
          actor,
          row,
          module,
          exporting ? 'export' : 'read',
        ),
      )
      .filter(Boolean);
    const q = url.searchParams.get('q');
    const status = url.searchParams.get('status');
    rows = departmentFilter(rows, url, state.depts.filter(d => d.tenantId === actor.tenantId));
    rows = searchBusinessRows(rows, q, module, state, actor);
    rows = filterBusinessRows(filterTableRows(rows,url),url);
    rows = filterSalesWorklist(rows,module,url.searchParams.get('salesView'));
    // Count only authorized, projected records matching the other filters.
    // Keep these counts stable when switching status tabs.
    const statusCounts = ['office','sales','product','research'].includes(module.area) || module.key === 'requirements' || module.key === 'invoices' || module.key === 'customercare' ? rows.reduce((counts, row) => {
      counts.all += 1;
      if (row.status) counts[row.status] = (counts[row.status] || 0) + 1;
      return counts;
    }, { all: 0 }) : undefined;
    rows = rows.filter((row) => !status || row.status === status);
    rows.sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')),
    );
    rows = sortTableRows(rows,url);
    if (module.key === 'iterations' && (url.searchParams.get('groupBy') === 'month' || url.searchParams.has('iterationMonth'))) {
      // Group and order projected dates only; a hidden date must never reveal its month.
      const month = url.searchParams.get('iterationMonth');
      if (month !== null && !/^(\d{4}-(0[1-9]|1[0-2])|undated)$/.test(month)) fail(400, '迭代月份无效');
      rows = sortIterationsByDate(month === null ? rows : rows.filter(row => iterationMonth(row) === month));
    }
    if (exporting) {
      store.audit(actor, '导出业务', module.type, `${rows.length} 条`);
      send(rows);
      return true;
    }
    const total = rows.length;
    const page = Math.max(
      1,
      Math.min(1000000, Number(url.searchParams.get('page')) || 1),
    );
    const size = Math.max(
      1,
      Math.min(100, Number(url.searchParams.get('size')) || 20),
    );
    // Totals derive only from projected rows; hidden amounts cannot leak through statistics.
    const summary = {
      total,
      pending: rows.filter((row) => (['leads','salesactivities'].includes(module.key) ? ['draft','active'] : OFFICE_MASTERS.has(module.key) || ['assets','officedocuments'].includes(module.key) ? ['draft'] : ['pending', 'review']).includes(row.status))
        .length,
      completed: rows.filter((row) => row.status === (module.key==='leads' ? 'converted' : module.key==='salestargets' ? 'approved' : OFFICE_MASTERS.has(module.key) ? 'inactive' : module.key === 'officedocuments' ? 'published' : 'completed')).length,
      amount:
        rows.reduce(
          (sum, row) =>
            sum + (typeof row[module.key==='salestargets'?'targetAmount':'amount'] === 'number' ? amount(row[module.key==='salestargets'?'targetAmount':'amount']) : 0),
          0,
        ) / 100,
    };
    if (module.key === 'iterations' && url.searchParams.get('groupBy') === 'month') {
      const grouped = new Map();
      for (const row of rows) {
        const month = iterationMonth(row);
        if (!grouped.has(month)) grouped.set(month, []);
        grouped.get(month).push(row);
      }
      const iterationMonths = [...grouped].map(([id, records]) => ({id, count: records.length, items: records.slice((page - 1) * size, page * size)}));
      send({items: iterationMonths.flatMap(group => group.items), total, summary, iterationMonths});
      return true;
    }
    if (module.key === 'productroadmaps' && url.searchParams.get('groupBy') === 'product') {
      // Group only after permission projection and all filters. A product's
      // stages must stay together, even when it has more than one list page.
      const grouped = new Map();
      for (const row of rows) {
        const id = row.productId || '';
        if (!grouped.has(id)) grouped.set(id, []);
        grouped.get(id).push(row);
      }
      const productGroups = [...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([id, stages]) => ({ id, count: stages.length }));
      const selected = productGroups[Math.min(page, productGroups.length) - 1];
      const stages = selected ? grouped.get(selected.id) : [];
      stages.sort((a,b) => String(a.startDate || '').localeCompare(String(b.startDate || '')) || String(a.dueDate || '').localeCompare(String(b.dueDate || '')) || a.id.localeCompare(b.id));
      send({ items: stages, total, summary, statusCounts, productGroups });
      return true;
    }
    send({ items: rows.slice((page - 1) * size, page * size), total, summary, statusCounts, salesView: url.searchParams.get('salesView') || undefined });
    return true;
  }
  const existing =
    id &&
    sameTenant(state, actor).find(
      (row) => row.id === id && row.type === module.type,
    );
  if (
    id &&
    (!existing || !businessRules(state, actor, existing, 'read').length)
  )
    fail(404, '记录不存在');
  if (existing && method === 'GET') {
    if (operation === 'files') {
      if (
        fieldModes(businessRules(state, actor, existing, 'read'), module.type)
          .files !== 'full'
      )
        fail(403, '无权下载附件');
      const file = [...(existing.files || []), ...(existing.acceptanceRounds || []).flatMap(round=>round.files || [])].find((file) => file.id === fileId);
      if (!file) fail(404, '附件不存在');
      store.audit(actor, '下载业务附件', existing.id, file.name);
      send({ ...file, data: attachmentData(file) });
      return true;
    }
    const result = projectBusiness(state, actor, existing, module);
    if (module.key === 'budgets' && typeof result.amount === 'number') {
      const expenses = BUSINESS_MODULES.find((item) => item.key === 'expenses');
      const spent =
        sameTenant(state, actor)
          .filter(
            (row) =>
              row.type === expenses.type &&
              row.status === 'completed' &&
              row.deptId === existing.deptId &&
              row.category === existing.category &&
              row.dueDate >= existing.startDate &&
              row.dueDate <= existing.endDate,
          )
          .map((row) => projectBusiness(state, actor, row, expenses))
          .filter(Boolean)
          .reduce(
            (sum, row) =>
              sum + (typeof row[module.key==='salestargets'?'targetAmount':'amount'] === 'number' ? amount(row[module.key==='salestargets'?'targetAmount':'amount']) : 0),
            0,
          ) / 100;
      result.execution = {
        spent,
        remaining: Math.round((result.amount - spent) * 100) / 100,
        scope: '按当前账号可见的已支付报销计算',
      };
    }
    send(result);
    return true;
  }
  if (existing && method==='DELETE' && !operation && module.area==='research') {
    store.transaction(()=>{
      if(store.storage==='mysql')store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(state.users.filter(u=>u.tenantId===actor.tenantId).map(u=>u.id).sort()[0]);
      const current=store.load(),row=current.hr_records.find(r=>r.id===id&&r.tenantId===actor.tenantId&&r.type===module.type);
      if(!row||!businessRules(current,actor,row,'read').length)fail(404,'记录不存在');
      if(!businessRules(current,actor,row,'delete').length)fail(403,'没有删除权限');
      if(row.version!==body.version)fail(409,'记录已更新，请刷新后重试');
      if(row.status!=='draft')fail(409,'仅未提交的草稿可以删除，已办理记录请使用取消流程');
      if(researchReferenceExists(current,row))fail(409,'已有业务记录引用，不能删除');
      store.remove('hr_records',row.id);
      store.audit(actor,'删除研发草稿',row.id,row.name||module.title);
    });
    send({deleted:true});return true;
  }
  if (
    !(method === 'POST' && (!id || operation === 'transition')) &&
    !(method === 'PUT' && existing && !operation)
  )
    fail(405, '不支持的操作');
  let result;
  store.transaction(() => {
    // Lock before reloading so multi-process MySQL writers cannot bypass version checks.
    if (store.storage === 'mysql')
      store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(
        state.users
          .filter((user) => user.tenantId === actor.tenantId)
          .map((user) => user.id)
          .sort()[0],
      );
    const current = store.load();
    if (!existing && body.requestId) {
      if (
        typeof body.requestId !== 'string' ||
        !/^[a-f0-9-]{36}$/.test(body.requestId)
      )
        fail(400, '请求标识无效');
      const prior = sameTenant(current, actor).find(
        (item) =>
          item.type === module.type &&
          item.ownerId === actor.id &&
          item.requestId === body.requestId,
      );
      if (prior) {
        if (
          prior.requestHash !==
          createHash('sha256').update(JSON.stringify(body)).digest('hex')
        )
          fail(409, '重复请求的内容不一致，请重新打开新增窗口');
        result = projectBusiness(current, actor, prior, module);
        if (!result) fail(403, '当前已无权访问该记录');
        return;
      }
    }
    const row = existing
      ? current.hr_records.find((row) => row.id === existing.id)
      : null;
    if (row && current.hr_records.some(item => item.type === 'fin_bill' && item.tenantId === actor.tenantId && item.sourceId === row.id && !['cancelled','reversed'].includes(item.status)))
      fail(409, '该业务已生成财务单据，请在财务管理办理，避免重复结算');
    if (
      row &&
      (body.version !== row.version || !Number.isInteger(body.version))
    )
      fail(409, '记录已更新，请刷新后重试');
    let updated;
    let action;
    if (operation === 'transition') {
      const researchSubmission = ['userresearch', 'competitoranalyses', 'productreviews', 'productexperiments'].includes(module.key) && body.action === 'submit';
      if (
        Object.keys(body).some(
          (key) =>
            !['version', 'action', 'note', 'reference', 'memberIds', ...(researchSubmission ? ['conclusion'] : []), ...(module.key==='productportfolio'&&body.action==='archive'?['deliveryConfirmed']:[])].includes(
              key,
            ),
        )
      )
        fail(400, '流程参数无效');
      const step = transitions(current, actor, row, module).find(
        (step) => step.key === body.action,
      );
      if (!step) fail(403, '当前状态或权限不允许此操作，且不能审批本人单据');
      const note = requiredText(body.note, '办理说明', 2000);
      if (module.key==='productportfolio' && step.key==='archive' && body.deliveryConfirmed!==true)
        fail(409,'请确认产品已通过验收并完成客户交付后再归档');
      updated = { ...row, status: step.to };
      // Save the conclusion and advance the workflow in the same transaction.
      if (researchSubmission && body.conclusion !== undefined) {
        const input = body.conclusion;
        const allowed = module.key==='productexperiments' ? ['actualValue','sampleSize','result','findings'] : module.key==='productreviews' ? ['conclusion','actionItems'] : ['findings', 'evidence', 'recommendations', ...(module.key === 'userresearch' ? ['sampleSize'] : ['ourVersion','competitorVersion','comparisonRows'])];
        if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !allowed.includes(key)))
          fail(400, '研究结论字段无效');
        const fields = writable(businessRules(current, actor, row, 'update'), module);
        if (Object.keys(input).some(key => !fields.includes(key))) fail(403, '研究结论字段超出编辑权限');
        Object.assign(updated, validate(current, actor, module, input, row));
      }
      if (body.memberIds !== undefined) {
        if (module.key !== 'assets' || step.key !== 'checkout')
          fail(400, '当前流程不接受领用人员');
        updated.memberIds = validate(
          current,
          actor,
          module,
          { memberIds: body.memberIds },
          row,
        ).memberIds;
      }
      if (['settle', 'issue', 'stamp', 'receive'].includes(step.key))
        updated.reference = requiredText(body.reference, '办理凭证号', 200);
      validateRow(current, actor, module, updated);
      businessChecks(current, actor, module, updated, step);
      checkResearchTransition(current,updated,step);
      checkDeliveryTransition(current,actor,updated,step,row);
      applyQualityTransition(current,actor,row,updated,step,store);
      applyDeliveryTransition(current,actor,updated,step,store);
      applyReceivableTransition(current,actor,row,updated,step,store);
      syncCrmActivity(current,actor,updated,step,store);
      updated.history = [
        ...(row.history || []),
        {
          at: new Date().toISOString(),
          actor: actor.realName,
          action: step.label,
          note: module.key==='productportfolio'&&step.key==='archive' ? `已确认验收通过并交付客户。\n${note}` : note,
        },
      ];
      action = step.label;
    } else {
      const { version, requestId, ...input } = body;
      if (row && requestId !== undefined) fail(400, '编辑不能更改请求标识');
      if (row && module.key==='productportfolio' && row.status!=='draft')
        fail(409,'只有规划中的产品档案允许编辑');
      if(row&&module.key==='projectinitiations'&&row.status!=='draft')fail(409,'立项内容已受控，仅草稿允许编辑；执行中请办理项目变更');
      const values = validate(current, actor, module, input, row);
      const signingEdit = row && contractSupplementFields(row).length && Object.keys(input).every(key => contractSupplementFields(row).includes(key));
      if (row && !['draft', 'active'].includes(row.status) && !signingEdit)
        fail(409, '当前状态不可编辑，请先退回或撤回');
      updated = row
        ? { ...row, ...values }
        : {
            ...candidate,
            id: nextId(),
            status: 'draft',
            createdAt: new Date().toISOString(),
            createdBy: actor.id,
            ...(module.key === 'collections' ? {settlementMode:'finance'} : {}),
            ...(['customer','sales','product','research','delivery'].includes(module.area) ? { assigneeId: actor.id } : {}),
            files: [],
            memberIds: [],
            ...values,
          };
      const operation = row ? 'update' : 'create';
      for (const target of [row || updated, updated]) {
        const rules = businessRules(current, actor, target, operation);
        if (
          !rules.length ||
          Object.keys(input).some(
            (key) => !writable(rules, module).includes(key),
          )
        )
          fail(403, '字段或数据范围超出权限');
      }
      prepareSalesRecord(current, actor, updated, row);
      validateRow(current, actor, module, updated);
      validateResearch(current,updated,row);
      validateResearchProduct(current,updated,module);
      action = row ? '编辑' : '创建';
      validateOfficeRecord(current, actor, module, updated, row);
      if (module.key === 'payments') checkPurchasePayment(current, actor, updated);
      updated.history = [
        ...(row?.history || []),
        {
          at: new Date().toISOString(),
          actor: actor.realName,
          action,
          ...(typeof input.notes === 'string' &&
          input.notes.trim() &&
          input.notes !== row?.notes
            ? { note: input.notes.trim() }
            : {}),
        },
      ];
      if (module.fields.some(f => f.key === 'assigneeId') && updated.assigneeId !== row?.assigneeId) {
        updated.assignmentHistory = [...(row?.assignmentHistory || []), {
          at: new Date().toISOString(), actor: actor.realName,
          from: row?.assigneeId || '', to: updated.assigneeId || '',
          fromName: current.users.find(u => u.id === row?.assigneeId)?.realName || '未指派',
          toName: current.users.find(u => u.id === updated.assigneeId)?.realName || '未指派',
        }];
      }
    }
    if (!row && body.requestId) {
      updated.requestId = body.requestId;
      updated.requestHash = createHash('sha256')
        .update(JSON.stringify(body))
        .digest('hex');
    }
    updated.version = (row?.version || 0) + 1;
    if (['tasks','deliverytasks'].includes(module.key) && updated.status === 'completed') updated.progress = 100;
    updated.updatedAt = new Date().toISOString();
    if(module.key==='productportfolio'&&operation==='transition'&&body.action==='archive')captureProductArchive(current,actor,updated,store);
    store.put('hr_records', updated);
    for (const file of updated.files || [])
      if (file.fileId)
        store.put('attachments', {
          ...file,
          tenantId: actor.tenantId,
          businessId: updated.id,
          uploadedAt: updated.updatedAt,
        });
    for (const file of row?.files || [])
      if (file.fileId && !updated.files.some((item) => item.id === file.id) && !(updated.acceptanceRounds || []).some(round=>round.files?.some(item=>item.id===file.id)))
        store.remove('attachments', file.id);
    store.audit(actor, `${action}${module.title}`, updated.id);
    result = projectBusiness(current, actor, updated, module);
  });
  send(result);
  return true;
}
