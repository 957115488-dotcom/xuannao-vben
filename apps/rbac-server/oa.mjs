import { stableId } from './snowflake.mjs';
import { randomBytes } from 'node:crypto';
import { saveOffboarding } from './offboarding.mjs';
import { nextId } from './snowflake.mjs';
import { listPageSize, departmentFilter } from './list-options.mjs';
import { employeeGrades, planGradeSalary } from './salary-standards.mjs';
import { handlePayroll } from './payroll.mjs';
import { handleSelfService } from './self-service.mjs';
import { prepareNoticeMaterials, persistNoticeMaterials, noticeMaterialMetadata } from './notice-materials.mjs';
import { sortTableRows } from './table-sort.mjs';
import { noticeRecipients, validateNotice } from './notice.mjs';
import { handlePerformance } from './performance.mjs';
import { validateTraining, parseTrainingParticipants, resolveTrainingParticipants, trainingStatus } from './training.mjs';
import { handleTrainingLearning, validateAssessmentChange, trainingExamScores, settleTrainingAttempts } from './training-learning.mjs';
import { linkedTrainingExam, preparePlanExam, persistPlanExam } from './training-plan-exams.mjs';
import { filterTableRows } from './table-filters.mjs';
import { prepareTrainingMaterials, persistTrainingMaterials, trainingMaterialMetadata } from './training-materials.mjs';
import { contractAttachmentRows, effectiveContractStatus } from './contract-rows.mjs';
import { isAdmin, rulesFor } from './engine.mjs';
import { hashPassword } from './store.mjs';
import { attachmentData, MAX_MATERIAL_SIZE, removeMaterialFile, uploadedMaterial } from './material-files.mjs';
import {
  OA_FIELDS,
  OA_ACTIONS,
  OA_TABLES,
  OA_TYPES,
  EDITABLE_FIELDS,
  employeeEditable,
  oaFields,
} from './oa-model.mjs';
import { HR_EDITABLE, HR_FIELDS, HR_KINDS, HR_MODULES, JOB_GRADE_CATEGORIES } from './hr-model.mjs';
import { CONTRACT_TYPE_DICTIONARY, dictionaryItems, hasDictionaryValue } from './dictionary-model.mjs';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};

const COMPANY_CODE = (process.env.RBAC_COMPANY_CODE || 'xn').toLowerCase();

export function nextEmployeeNumber(state, tenantId) {
  let maximum = 0n;
  for (const employee of state.employees) {
    if (employee.tenantId !== tenantId) continue;
    const match = /^EMP(\d+)$/i.exec(String(employee.employeeNo || '').trim());
    if (match && BigInt(match[1]) > maximum) maximum = BigInt(match[1]);
  }
  const usernames = new Set(state.users.map((user) => user.username.toLowerCase()));
  let employeeNo;
  do {
    maximum += 1n;
    employeeNo = `EMP${String(maximum).padStart(4, '0')}`;
  } while (usernames.has(`${COMPANY_CODE}${employeeNo.toLowerCase()}`));
  return employeeNo;
}

function generatedInitialPassword() {
  return `Aa1!${randomBytes(18).toString('base64url')}`;
}

function compareValues(valueA, valueB) {
  if (valueA == null) return valueB == null ? 0 : -1;
  if (valueB == null) return 1;
  if (typeof valueA === 'number' && typeof valueB === 'number')
    return valueA - valueB;
  const numberA = Number(valueA);
  const numberB = Number(valueB);
  if (
    valueA !== '' &&
    valueB !== '' &&
    Number.isFinite(numberA) &&
    Number.isFinite(numberB)
  )
    return numberA - numberB;
  return String(valueA).localeCompare(String(valueB), 'zh-CN', {
    numeric: true,
  });
}

function applyServerSort(rows, url) {
  if (url.searchParams.get('columnSort')) return sortTableRows(rows, url);
  const field = url.searchParams.get('sortField') || '';
  const order = url.searchParams.get('sortOrder') || '';
  if (!field || !['asc', 'desc'].includes(order)) return rows;
  if (!rows.some((row) => Object.hasOwn(row, field))) return rows;
  const direction = order === 'asc' ? 1 : -1;
  return [...rows].sort(
    (rowA, rowB) => direction * compareValues(rowA[field], rowB[field]),
  );
}

function filterHrRows(rows, url, type) {
  const q = (url.searchParams.get('q') || '').toLowerCase();
  const status = url.searchParams.get('status');
  if (q) {
    rows = rows.filter((row) =>
      Object.entries(row).some(
        ([key, value]) =>
          key !== '_access' &&
          typeof value === 'string' &&
          value.toLowerCase().includes(q),
      ),
    );
  }
  if (status) {
    rows = rows.filter((row) =>
      type === 'oa_contract' && row.attachmentCategory && row.attachmentCategory !== 'contract'
        ? true
        : type === 'oa_training' && ['archived', 'unarchived'].includes(status)
          ? row.status === 'ended' && row._archived === (status === 'archived')
          : row.status === status,
    );
  }
  return rows;
}

function cleanupUnreferencedMaterials(store, fileIds) {
  const referenced = new Set(store.load().attachments.map((attachment) => attachment.fileId).filter(Boolean));
  for (const fileId of new Set(fileIds.filter(Boolean))) {
    if (!referenced.has(fileId)) {
      try { removeMaterialFile(fileId); } catch { continue; }
    }
  }
}

const RECRUITMENT_STAGE_TRANSITIONS = {
  open: new Set(['interviewing', 'rejected']),
  interviewing: new Set(['offered', 'rejected']),
  offered: new Set(['hired', 'rejected']),
  hired: new Set(),
  rejected: new Set(),
};
const ONBOARDING_ATTACHMENT_CATEGORIES = new Set([
  'contract',
  'idPhoto',
  'certificate',
  'other',
]);
const ONBOARDING_ATTACHMENT_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const MAX_ONBOARDING_ATTACHMENT_SIZE = MAX_MATERIAL_SIZE;
export const effectiveOaRow = (state, row) => {
  const derivedNameTypes = new Set(['oa_employee', 'oa_attendance', 'oa_leave']);
  if (!derivedNameTypes.has(row.type)) return row;
  const user = state.users.find(
    (u) => u.id === row.ownerId && u.tenantId === row.tenantId,
  );
  return user ? { ...row, name: user.realName, deptId: user.deptId } : row;
};
function rules(state, actor, row, action) {
  if (row.tenantId !== actor.tenantId || !actor.enabled) return [];
  if (isAdmin(state, actor))
    return [
      {
        fields: oaFields(row.type, [], EDITABLE_FIELDS[row.type] || []),
      },
    ];
  return rulesFor(state, actor, row, action);
}
function writable(policies) {
  return [
    ...new Set(
      policies.flatMap((p) =>
        Object.entries(p.fields || {})
          .filter(([, v]) => v.read === 'full' && v.write)
          .map(([k]) => k),
      ),
    ),
  ];
}
function mask(value, field) {
  if (!value) return value;
  const text = String(value);
  if (field === 'phone' && text.length >= 7)
    return `${text.slice(0, 3)}****${text.slice(-4)}`;
  if (field === 'email' && text.includes('@'))
    return `${text[0]}***@${text.split('@')[1]}`;
  return '***';
}
export function projectOa(state, actor, raw, action = 'read') {
  const row = effectiveOaRow(state, raw);
  const policies = rules(state, actor, row, action);
  if (!policies.length) return null;
  const result = { id: row.id, type: row.type };
  const modes = {};
  for (const f of Object.keys(OA_FIELDS[row.type])) {
    const reads = policies.map((p) => p.fields?.[f]?.read);
    let mode = reads.includes('full')
      ? 'full'
      : reads.includes('mask')
        ? 'mask'
        : 'hidden';
    if (row.type === 'oa_performance' && f === 'indicators' && !policies.some(policy => policy.fields?.score?.read === 'full')) mode = 'hidden';
    modes[f] = mode;
    if (mode === 'full') result[f] = row[f] ?? '';
    if (mode === 'mask') result[f] = mask(row[f] ?? '', f);
  }
  if (action === 'read')
    result._access = {
      fields: modes,
      writable:
        writable(rules(state, actor, row, 'update')).filter((f) =>
          (EDITABLE_FIELDS[row.type] || []).includes(f),
        ),
      canApprove:
        row.type === 'oa_leave' &&
        row.status === 'pending' &&
        row.ownerId !== actor.id &&
        rules(state, actor, row, 'approve').length > 0,
      canCancel:
        row.type === 'oa_leave' &&
        row.status === 'pending' &&
        row.ownerId === actor.id,
      canEdit:
        row.type === 'oa_leave' &&
        row.status === 'pending' &&
        row.ownerId === actor.id,
      canExport: rules(state, actor, row, 'export').length > 0,
    };
  if (action === 'read' && (row.type === 'oa_training' && row.status === 'cancelled' || row.type === 'oa_offboarding' && ['completed','cancelled'].includes(row.status))) result._access.writable = [];
  if (row.type === 'oa_self_service' && modes.history === 'full' && modes.result !== 'full') {
    try { result.history = JSON.stringify(JSON.parse(row.history || '[]').map(({ note: _note, ...event }) => event)); }
    catch { result.history = '[]'; }
  }
  if (row.type === 'oa_training' && action === 'read') result._revision = row.revision || 0;
  if (row.type === 'oa_training' && modes.status === 'full') {
    result.status = trainingStatus(row);
    result._archived = row.status === 'completed' || row.status === 'archived';
    if (modes.startAt === 'full') result._actualStartedAt = row.actualStartedAt || '';
  }
  if (row.type === 'oa_training' && modes.assessmentType === 'full') result.assessmentType = row.assessmentType || 'none';
  if (row.type === 'oa_training' && modes.examConfig === 'full') result._linkedExam = linkedTrainingExam(state,row);
  if (row.type === 'oa_training' && modes.participants === 'full' && row.assessmentType === 'exam') result._examScores = trainingExamScores(state,row.id);
  if (row.type === 'oa_employee' && action === 'read') {
    result._attachments = (state.attachments || [])
      .filter(
        (attachment) =>
          attachment.tenantId === row.tenantId &&
          attachment.employeeId === row.id,
      )
      .map(({ data: _data, ...metadata }) => metadata);
    result._attachments = result._attachments.map((attachment) => {
      const contract = state.hr_records.find((item) => item.id === attachment.contractId && item.tenantId === row.tenantId && item.type === 'oa_contract');
      const visible = contract && projectOa(state, actor, contract);
      return {
        ...attachment,
        canEditContract: !!visible && ['contractNo', 'contractType', 'startDate', 'endDate', 'remindAt'].every((key) => visible._access.writable.includes(key)),
        ...(visible ? { contract: {
          contractNo: visible.contractNo,
          contractType: visible.contractType,
          contractStartDate: visible.startDate,
          contractEndDate: visible.endDate,
          contractRemindAt: visible.remindAt,
        } } : {}),
      };
    });
  }
  if (row.type === 'oa_contract' && ['read', 'export'].includes(action)) {
    if (Object.hasOwn(result, 'status'))
      result.status = effectiveContractStatus(row, dayInShanghai(new Date()));
    result._attachments = (state.attachments || [])
      .filter(
        (attachment) =>
          attachment.tenantId === row.tenantId && attachment.employeeId === row.employeeId &&
          (!attachment.contractId || attachment.contractId === row.id),
      )
      .map(({ data: _data, ...metadata }) => metadata);
  }
  return result;
}
const dayInShanghai = (date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
const secondsInShanghai = (value) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type) =>
    Number(parts.find((item) => item.type === type)?.value);
  const hour = part('hour');
  const minute = part('minute');
  const second = part('second');
  if (![hour, minute, second].every(Number.isFinite)) return null;
  return hour * 3600 + minute * 60 + second;
};
const isLateCheckIn = (value) => {
  const seconds = secondsInShanghai(value);
  return seconds !== null && seconds > 9 * 3600 + 30 * 60;
};
const isEarlierTimestamp = (value, previous) => {
  const current = Date.parse(value);
  if (!Number.isFinite(current)) return false;
  if (!previous) return true;
  const prior = Date.parse(previous);
  return !Number.isFinite(prior) || current < prior;
};
const isLaterTimestamp = (value, previous) => {
  const current = Date.parse(value);
  if (!Number.isFinite(current)) return false;
  if (!previous) return true;
  const prior = Date.parse(previous);
  return !Number.isFinite(prior) || current > prior;
};
function strictKeys(body, allowed) {
  const unexpected = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unexpected.length)
    fail(400, `包含不允许写入的字段：${unexpected.join('、')}`);
}
function text(value, label, max = 200, required = false) {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    (required && !value.trim())
  )
    fail(400, `${label}格式无效`);
  return value.trim();
}
function dateOnly(value) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
function attendanceQuery(url, required = true) {
  const startDate = url.searchParams.get('startDate') || '';
  const endDate = url.searchParams.get('endDate') || '';
  if (required || startDate || endDate) {
    if (!dateOnly(startDate) || !dateOnly(endDate))
      fail(400, '请选择有效的考勤日期范围');
    if (startDate > endDate) fail(400, '考勤开始日期不能晚于结束日期');
    if (Date.parse(endDate) - Date.parse(startDate) > 366 * 86_400_000)
      fail(400, '考勤日期范围不能超过一年');
  }
  const ownerId = (url.searchParams.get('ownerId') || '').trim();
  if (ownerId.length > 128) fail(400, '员工筛选条件无效');
  return { startDate, endDate, ownerId };
}
function attendanceWorkedMs(row) {
  if (!row.checkIn || !row.checkOut) return 0;
  const duration = Date.parse(row.checkOut) - Date.parse(row.checkIn);
  return Number.isFinite(duration) ? Math.max(0, duration) : 0;
}
function withAttendanceWorkedMs(row) {
  if (!Object.hasOwn(row, 'checkIn') || !Object.hasOwn(row, 'checkOut'))
    return row;
  return { ...row, workedMs: attendanceWorkedMs(row) };
}
function attachmentMetadata(attachment) {
  return {
    id: attachment.id,
    employeeId: attachment.employeeId,
    contractId: attachment.contractId || '',
    category: attachment.category,
    name: attachment.name,
    mimeType: attachment.mimeType,
    size: attachment.size,
    uploadedAt: attachment.uploadedAt,
  };
}
function hasAttachmentSignature(buffer, mimeType) {
  const startsWith = (offset, bytes) =>
    buffer.length >= offset + bytes.length && buffer.subarray(offset, offset + bytes.length).every(
      (byte, index) => byte === bytes[index],
    );
  if (mimeType === 'application/pdf') return startsWith(0, [0x25, 0x50, 0x44, 0x46, 0x2d]);
  if (mimeType === 'image/jpeg') return startsWith(0, [0xff, 0xd8, 0xff]);
  if (mimeType === 'image/png')
    return startsWith(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return startsWith(0, [0x52, 0x49, 0x46, 0x46]) && startsWith(8, [0x57, 0x45, 0x42, 0x50]);
}
function validateOnboardingAttachments(value, perFileContract = false, actor, existingFileId = '') {
  if (value === undefined) return [];
  if (!Array.isArray(value))
    fail(400, '入职资料数量无效');
  return value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      fail(400, '入职资料格式无效');
    strictKeys(item, ['category', 'name', 'mimeType', 'size', 'data', 'uploadId', ...(perFileContract ? ['contract'] : [])]);
    if (item.contract !== undefined && (item.category !== 'contract' || !item.contract || typeof item.contract !== 'object' || Array.isArray(item.contract)))
      fail(400, '合同资料格式无效');
    if (item.contract) strictKeys(item.contract, ['contractNo', 'contractType', 'contractStartDate', 'contractEndDate', 'contractRemindAt']);
    const category = text(item.category, '资料类型', 20, true);
    if (!ONBOARDING_ATTACHMENT_CATEGORIES.has(category)) fail(400, '入职资料类型无效');
    if (item.uploadId) {
      if (Object.hasOwn(item, 'data')) fail(400, '请勿重复提交资料内容');
      const file = uploadedMaterial(item.uploadId, actor, item.uploadId === existingFileId);
      if (category === 'idPhoto' && !file.mimeType.startsWith('image/')) fail(400, '证件照仅支持 JPG、PNG 或 WEBP 图片');
      return { category, ...file, ...(item.contract ? { contract: item.contract } : {}) };
    }
    const name = text(item.name, '资料名称', 200, true);
    const mimeType = text(item.mimeType, '资料格式', 50, true);
    if (!ONBOARDING_ATTACHMENT_CATEGORIES.has(category))
      fail(400, '入职资料类型无效');
    if (category === 'idPhoto' && !mimeType.startsWith('image/'))
      fail(400, '证件照仅支持 JPG、PNG 或 WEBP 图片');
    if (/[\\\/]/.test(name) || name.includes('\0')) fail(400, '资料名称不能包含路径');
    if (!ONBOARDING_ATTACHMENT_TYPES.has(mimeType)) fail(400, '入职资料仅支持 PDF、JPG、PNG 或 WEBP');
    if (!Number.isSafeInteger(item.size) || item.size <= 0 || item.size > MAX_ONBOARDING_ATTACHMENT_SIZE)
      fail(400, '单个入职资料不能超过 50MB');
    if (typeof item.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(item.data) || item.data.length % 4 === 1)
      fail(400, '入职资料内容无效');
    const buffer = Buffer.from(item.data, 'base64');
    if (buffer.length !== item.size || !hasAttachmentSignature(buffer, mimeType))
      fail(400, '入职资料内容与格式不匹配');
    return { category, name, mimeType, size: item.size, data: item.data, ...(item.contract ? { contract: item.contract } : {}) };
  });
}

function assertContractType(store, tenantId, contractType) {
  if (!hasDictionaryValue(store, tenantId, CONTRACT_TYPE_DICTIONARY, contractType))
    fail(400, '合同类型无效，请从数据字典中选择');
}

function validateOnboardingContract(values, required, store, tenantId) {
  const contractNo = text(values.contractNo, '合同编号', 64, required);
  const contractType = text(values.contractType, '合同类型', 50, required);
  assertContractType(store, tenantId, contractType);
  const startDate = text(values.contractStartDate, '合同开始日期', 10, required);
  const endDate = text(values.contractEndDate, '合同结束日期', 10, required);
  const remindAt = text(values.contractRemindAt, '合同提醒日期', 10, false);
  if (!dateOnly(startDate)) fail(400, '合同开始日期无效');
  if (!dateOnly(endDate)) fail(400, '合同结束日期无效');
  if (Date.parse(endDate) <= Date.parse(startDate)) fail(400, '合同结束日期必须晚于开始日期');
  if (remindAt && !dateOnly(remindAt)) fail(400, '合同提醒日期无效');
  if (remindAt && (Date.parse(remindAt) < Date.parse(startDate) || Date.parse(remindAt) > Date.parse(endDate)))
    fail(400, '合同提醒日期必须在合同期限内');
  return { contractNo, contractType, startDate, endDate, remindAt };
}

function validateContractAttachments(value, actor) {
  const attachments = validateOnboardingAttachments(value, false, actor);
  if (attachments.filter((item) => item.category === 'contract').length > 1)
    fail(400, '每条记录只能上传一份合同，不同合同请分别新增并填写日期');
  return attachments;
}

function planEmployeeAttachments(state, actor, employee, input, store) {
  if (input === undefined) return { attachments: [], contracts: [] };
  if (!Array.isArray(input))
    fail(400, '入职资料数量无效');
  const existing = state.attachments.filter((item) => item.tenantId === actor.tenantId && item.employeeId === employee.id);
  const attachments = [], contracts = new Map(), seenIds = new Set();
  for (const item of input) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) fail(400, '入职资料格式无效');
    strictKeys(item, ['id', 'category', 'name', 'mimeType', 'size', 'data', 'uploadId', 'contract']);
    const previous = item.id ? existing.find((row) => row.id === item.id) : undefined;
    if (item.id && !previous) fail(404, '入职资料不存在');
    if (item.id && seenIds.has(item.id)) fail(400, '入职资料重复');
    if (item.id) seenIds.add(item.id);
    if (previous && previous.category === 'contract' && item.category && item.category !== 'contract')
      fail(400, '已有合同资料不能改为其他类型');
    const replacing = Object.hasOwn(item, 'data') || Object.hasOwn(item, 'uploadId');
    if (previous && !replacing && ['name', 'mimeType', 'size'].some((key) => Object.hasOwn(item, key)))
      fail(400, '替换资料时请同时上传文件内容');
    const source = previous && !replacing ? {
      category: item.category ?? previous.category, name: previous.name,
      mimeType: previous.mimeType, size: previous.size,
      ...(previous.fileId ? { uploadId: previous.fileId } : { data: previous.data }),
      ...(Object.hasOwn(item, 'contract') ? { contract: item.contract } : {}),
    } : Object.fromEntries(Object.entries(item).filter(([key]) => key !== 'id'));
    const [validated] = validateOnboardingAttachments([source], true, actor, previous?.fileId);
    const { contract: contractInput, ...file } = validated;
    let contractId = previous?.contractId || '';
    if (file.category === 'contract') {
      const oldContract = contractId && state.hr_records.find((row) => row.id === contractId && row.tenantId === actor.tenantId && row.type === 'oa_contract' && row.employeeId === employee.id);
      if (contractId && !oldContract) fail(400, '关联合同档案不存在');
      if (oldContract && replacing && !rules(state, actor, oldContract, 'update').length)
        fail(403, '没有替换合同资料的权限');
      if (!oldContract && !contractInput) fail(400, '请为每个合同文件填写合同信息');
      if (contractInput) {
        const values = validateOnboardingContract(contractInput, true, store, actor.tenantId);
        const contract = oldContract ? { ...oldContract, ...values } : {
          id: nextId(), type: 'oa_contract', tenantId: actor.tenantId,
          ownerId: '', deptId: employee.deptId, name: `${employee.name}的${values.contractType}`,
          employeeId: employee.id, ...values, status: 'active',
        };
        const changed = oldContract ? Object.keys(values).filter((key) => oldContract[key] !== values[key]) : ['employeeId', ...Object.keys(values)];
        if (changed.length) {
          const allowed = rules(state, actor, oldContract || contract, oldContract ? 'update' : 'create');
          if (!allowed.length || changed.some((key) => !writable(allowed).includes(key)))
            fail(403, '没有维护关联合同档案的权限');
        }
        if (state.hr_records.some((row) => row.tenantId === actor.tenantId && row.type === 'oa_contract' && row.id !== contract.id && row.contractNo === contract.contractNo) ||
          [...contracts.values()].some((row) => row.id !== contract.id && row.contractNo === contract.contractNo))
          fail(409, '合同编号已存在');
        const planned = contracts.get(contract.id);
        if (planned && JSON.stringify(planned) !== JSON.stringify(contract)) fail(400, '同一合同的资料信息不一致');
        if (!oldContract || changed.length) contracts.set(contract.id, contract);
        contractId = contract.id;
      }
    }
    attachments.push({ ...previous, data: undefined, fileId: undefined, ...file, id: previous?.id || nextId(), tenantId: actor.tenantId,
      employeeId: employee.id, contractId, uploadedAt: replacing ? new Date().toISOString() : previous?.uploadedAt || new Date().toISOString() });
  }
  return { attachments, contracts: [...contracts.values()] };
}

function validateContractRecord(state, tenantId, values, currentId = '') {
  if (!state.employees.some((employee) => employee.tenantId === tenantId && employee.id === values.employeeId))
    fail(400, '请选择有效员工');
  if (
    state.hr_records.some(
      (row) =>
        row.tenantId === tenantId &&
        row.type === 'oa_contract' &&
        row.id !== currentId &&
        row.contractNo === values.contractNo,
    )
  )
    fail(409, '合同编号已存在');
  if (Date.parse(values.endDate) <= Date.parse(values.startDate))
    fail(400, '合同结束日期必须晚于开始日期');
  if (
    values.remindAt &&
    (Date.parse(values.remindAt) < Date.parse(values.startDate) ||
      Date.parse(values.remindAt) > Date.parse(values.endDate))
  )
    fail(400, '合同提醒日期必须在合同期限内');
}
function timestamp(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !dateOnly(value.slice(0, 10)) ||
    !Number.isFinite(Date.parse(value))
  )
    fail(400, '请选择有效的开始和结束时间');
  return new Date(value).toISOString();
}

export function handleOa({
  path,
  method,
  body,
  url,
  state,
  actor,
  store,
  send,
  readOnly = false,
}) {
  if (!path.startsWith('/api/oa/')) return false;
  // Settle expired answers before projecting training grades or accepting late submissions.
  if (!readOnly) settleTrainingAttempts(state, actor, store);
  const candidate = (type) => ({
    type,
    tenantId: actor.tenantId,
    ownerId: actor.id,
    deptId: actor.deptId,
    name: actor.realName,
  });
  const departmentKey = value => {
    if (store.layout !== 'relational' || !value) return value;
    const department = state.depts.find(d => d.tenantId === actor.tenantId && (d.id === value || d.name === value));
    if (!department) fail(400, '部门无效');
    return department.id;
  };
  const own = (table, id) => {
    const row = state[table].find(
      (r) => r.id === id && r.tenantId === actor.tenantId,
    );
    if (!row) fail(404, '记录不存在');
    return effectiveOaRow(state, row);
  };
  const save = (table, row, action) =>
    store.transaction(() => {
      store.put(table, row);
      store.audit(actor, action, row.id);
    });
  const dictionaryMatch = /^\/api\/oa\/dictionaries\/([a-z][a-z0-9_]{0,63})$/.exec(path);
  if (dictionaryMatch && method === 'GET') {
    const type = dictionaryMatch[1];
    send({ type, items: dictionaryItems(store, actor.tenantId, type) });
    return true;
  }
  if (path === '/api/oa/context' && method === 'GET') {
    const canCreateEmployee = state.users.some(
      (u) =>
        u.tenantId === actor.tenantId &&
        rules(
          state,
          actor,
          { ...candidate('oa_employee'), ownerId: u.id, deptId: u.deptId },
          'create',
        ).length,
    );
    const today = dayInShanghai(new Date());
    const employee = state.employees.find(
      (e) => e.tenantId === actor.tenantId && e.ownerId === actor.id,
    );
    const todayRecords = state.attendance.filter(
      (r) =>
        r.tenantId === actor.tenantId &&
        r.ownerId === actor.id &&
        r.workDate === today,
    );
    const todayRecord =
      todayRecords.find((r) => r.checkIn && !r.checkOut) ||
      todayRecords[todayRecords.length - 1] ||
      null;
    const activeEmployee = !!employee && employee.status !== 'left';
    const checkInWritable = writable(
      rules(state, actor, candidate('oa_attendance'), 'create'),
    );
    const checkOutWritable = writable(
      rules(state, actor, candidate('oa_attendance'), 'update'),
    );
    send({
      me: { id: actor.id, realName: actor.realName },
      nextEmployeeNo: canCreateEmployee ? nextEmployeeNumber(state, actor.tenantId) : '',
      fields: OA_FIELDS,
      dictionaries: {
        [CONTRACT_TYPE_DICTIONARY]: dictionaryItems(store, actor.tenantId, CONTRACT_TYPE_DICTIONARY),
      },
      create: Object.fromEntries(
        OA_TYPES.map((type) => [
          type,
          {
            allowed: rules(state, actor, candidate(type), 'create').length > 0,
            writable: writable(rules(state, actor, candidate(type), 'create')),
          },
        ]),
      ),
      depts: state.depts
        .filter((d) => d.tenantId === actor.tenantId)
        .map((d) => ({ id: d.id, name: d.name, parentId: d.parentId || '' })),
      employeeGrades: employeeGrades(state, actor),
      employeePositions: [
        ...state.hr_records
          .filter((row) => row.type === 'oa_job_grade' && row.status === 'active')
          .map((row) => projectOa(state, actor, row))
          .filter((row) => row?.name && row?.deptId)
          .map((row) => ({ name: row.name, deptId: row.deptId })),
        ...state.employees
          .filter((row) => row.status !== 'left')
          .map((row) => projectOa(state, actor, row))
          .filter((row) => row?.position && row?.deptId)
          .map((row) => ({ name: row.position, deptId: row.deptId })),
      ],
      employeeCandidates: canCreateEmployee
        ? state.users
            .filter(
              (u) =>
                u.tenantId === actor.tenantId &&
                u.enabled &&
                !state.employees.some((e) => e.ownerId === u.id) &&
                rules(
                  state,
                  actor,
                  {
                    ...candidate('oa_employee'),
                    ownerId: u.id,
                    deptId: u.deptId,
                  },
                  'create',
                ).length,
            )
            .map((u) => ({
              id: u.id,
              name: u.realName,
              deptId: u.deptId,
              writable: writable(
                rules(
                  state,
                  actor,
                  {
                    ...candidate('oa_employee'),
                    ownerId: u.id,
                    deptId: u.deptId,
                  },
                  'create',
                ),
              ),
            }))
        : [],
      today,
      todayRecord: todayRecord
        ? {
            workDate: todayRecord.workDate,
            checkIn: todayRecord.checkIn,
            checkOut: todayRecord.checkOut,
            status: todayRecord.status,
          }
        : null,
      canCheckIn:
        activeEmployee &&
        ['checkIn', 'status'].every((field) =>
          checkInWritable.includes(field),
        ),
      canCheckOut:
        activeEmployee &&
        ['checkOut', 'status'].every((field) =>
          checkOutWritable.includes(field),
        ),
    });
    return true;
  }
  if (path === '/api/oa/attendance/overview' && method === 'GET') {
    const { startDate, endDate, ownerId } = attendanceQuery(url);
    const visibleRows = state.attendance
      .filter(
        (row) =>
          row.tenantId === actor.tenantId &&
          row.workDate >= startDate &&
          row.workDate <= endDate,
      )
      .map((row) => projectOa(state, actor, row, 'read'))
      .filter(Boolean);
    const employeeMap = new Map();
    for (const row of visibleRows) {
      if (!row.ownerId || employeeMap.has(row.ownerId)) continue;
      employeeMap.set(row.ownerId, {
        ownerId: row.ownerId,
        name: row.name || '员工',
        deptId: row.deptId || '',
      });
    }
    const rows = ownerId
      ? visibleRows.filter((row) => row.ownerId === ownerId)
      : visibleRows;
    const days = new Map();
    const employeeIds = new Set();
    let totalWorkedMs = 0;
    let openCount = 0;
    let recordCount = 0;
    for (const row of rows) {
      if (!row.workDate) continue;
      const checkInVisible = Object.hasOwn(row, 'checkIn');
      const checkOutVisible = Object.hasOwn(row, 'checkOut');
      const open =
        checkInVisible &&
        checkOutVisible &&
        !!row.checkIn &&
        !row.checkOut;
      const workedMs = attendanceWorkedMs(row);
      const day = days.get(row.workDate) || {
        workDate: row.workDate,
        employeeIds: new Set(),
        checkIns: new Map(),
        recordCount: 0,
        workedMs: 0,
        openCount: 0,
        firstCheckIn: '',
        lastCheckOut: '',
      };
      const employeeKey = row.ownerId || row.id;
      day.employeeIds.add(employeeKey);
      day.recordCount += 1;
      day.workedMs += workedMs;
      if (open) day.openCount += 1;
      if (
        checkInVisible &&
        row.checkIn &&
        isEarlierTimestamp(row.checkIn, day.firstCheckIn)
      )
        day.firstCheckIn = row.checkIn;
      if (checkInVisible && row.checkIn) {
        const previousCheckIn = day.checkIns.get(employeeKey);
        if (isEarlierTimestamp(row.checkIn, previousCheckIn))
          day.checkIns.set(employeeKey, row.checkIn);
      }
      if (
        checkOutVisible &&
        row.checkOut &&
        isLaterTimestamp(row.checkOut, day.lastCheckOut)
      )
        day.lastCheckOut = row.checkOut;
      days.set(row.workDate, day);
      employeeIds.add(employeeKey);
      recordCount += 1;
      totalWorkedMs += workedMs;
      if (open) openCount += 1;
    }
    send({
      startDate,
      endDate,
      employees: [...employeeMap.values()].toSorted((a, b) =>
        a.name.localeCompare(b.name, 'zh-CN'),
      ),
      days: [...days.values()]
        .map(({ checkIns, employeeIds: ids, ...day }) => ({
          ...day,
          employeeCount: ids.size,
          checkedInCount: checkIns.size,
          lateCount: [...checkIns.values()].filter(isLateCheckIn).length,
        }))
        .toSorted((a, b) => a.workDate.localeCompare(b.workDate)),
      summary: {
        attendedDays: days.size,
        employeeCount: employeeIds.size,
        recordCount,
        totalWorkedMs,
        openCount,
      },
    });
    return true;
  }
  const listMatch =
    /^\/api\/oa\/(employees|attendance|leaves|approvals)(\/export)?$/.exec(
      path,
    );
  if (listMatch && method === 'GET') {
    const [, table, exporting] = listMatch;
    const attendance = table === 'attendance' ? attendanceQuery(url, false) : null;
    let source = state[table === 'approvals' ? 'leaves' : table];
    if (table === 'approvals')
      source = source.filter(
        (r) =>
          r.ownerId !== actor.id &&
          rules(state, actor, effectiveOaRow(state, r), 'approve').length,
      );
    if (attendance)
      source = source.filter(
        (r) =>
          r.tenantId === actor.tenantId &&
          (!attendance.startDate ||
            (r.workDate >= attendance.startDate &&
              r.workDate <= attendance.endDate)) &&
          (!attendance.ownerId || r.ownerId === attendance.ownerId),
      );
    let rows = source
      .map((r) => projectOa(state, actor, r, exporting ? 'export' : 'read'))
      .filter(Boolean);
    if (table === 'attendance') rows = rows.map(withAttendanceWorkedMs);
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const status = url.searchParams.get('status');
    // Search and count only visible values, never raw hidden fields.
    if (q)
      rows = rows.filter((r) =>
        Object.entries(r).some(
          ([k, v]) =>
            k !== '_access' &&
            typeof v === 'string' &&
            v.toLowerCase().includes(q),
        ),
      );
    if (status) rows = rows.filter((r) => r.status === status);
    rows = applyServerSort(filterTableRows(departmentFilter(rows, url, state.depts.filter(d => d.tenantId === actor.tenantId)),url), url);
    if (exporting) {
      store.audit(actor, 'OA导出', table, `${rows.length} 条`);
      send(rows);
    } else {
      const page = Math.max(
        1,
        Math.min(100000, Math.trunc(Number(url.searchParams.get('page')) || 1)),
      );
      send({
        total: rows.length,
        items: rows.slice((page - 1) * listPageSize(url), page * listPageSize(url)),
      });
    }
    return true;
  }
  if (handlePerformance({ path, method, body, url, state, store, actor, send,
    admin: isAdmin(state, actor), writable,
    project: (row, action = 'read') => projectOa(state, actor, row, action),
    rules: (row, action) => rules(state, actor, row, action),
    rulesForActor: (user, row, action) => rules(state, user, row, action),
    projectForActor: (user, row) => projectOa(state, user, row),
  })) return true;
  if (handleTrainingLearning({path,url,method,body,state,actor,store,send,project:row=>projectOa(state,actor,row)})) return true;
  const noticeFileMatch = /^\/api\/oa\/notice\/([^/]+)\/materials\/([^/]+)$/.exec(path);
  if (noticeFileMatch && method === 'GET') {
    const row = state.hr_records.find(r => r.id === noticeFileMatch[1] && r.type === 'oa_notice' && r.tenantId === actor.tenantId);
    if (!row || projectOa(state, actor, row)?._access.fields.materials !== 'full') fail(404, '通知附件不存在或无权查看');
    const file = state.attachments.find(a => a.id === noticeFileMatch[2] && a.noticeId === row.id && a.tenantId === actor.tenantId);
    if (!file) fail(404, '通知附件不存在');
    send({ ...noticeMaterialMetadata(file), data: attachmentData(file) });
    return true;
  }
  const trainingFileMatch = /^\/api\/oa\/training\/([^/]+)\/materials\/([^/]+)$/.exec(path);
  if (trainingFileMatch && method === 'GET') {
    const row=state.hr_records.find(r=>r.id===trainingFileMatch[1]&&r.type==='oa_training'&&r.tenantId===actor.tenantId);
    const visible=row&&projectOa(state,actor,row);
    if(visible?._access.fields.materials!=='full')fail(404,'培训资料不存在或无权查看');
    const file=state.attachments.find(a=>a.id===trainingFileMatch[2]&&a.trainingId===row.id&&a.tenantId===actor.tenantId);
    if(!file)fail(404,'培训资料不存在');
    send({...trainingMaterialMetadata(file),data:attachmentData(file)});
    return true;
  }
  if (path === '/api/oa/hr/training/exam-options' && method === 'GET') {
    const allowed = writable(rules(state, actor, candidate('oa_training'), 'create')).includes('examConfig') || state.hr_records.some(r=>r.type==='oa_training' && r.tenantId===actor.tenantId && writable(rules(state,actor,r,'update')).includes('examConfig'));
    if (!allowed) fail(403, '没有关联考试的权限');
    send({items:state.hr_records.filter(r=>r.type==='training_paper' && r.tenantId===actor.tenantId && r.status==='published' && (isAdmin(state,actor)||r.ownerId===actor.id)).map(r=>({id:r.id,name:r.name,questionCount:r.questions.length}))});
    return true;
  }
  if (path === '/api/oa/hr/training/options' && method === 'GET') {
    const canSelect = writable(rules(state, actor, candidate('oa_training'), 'create')).includes('participants') ||
      state.hr_records.some(row => row.type === 'oa_training' && row.tenantId === actor.tenantId && writable(rules(state, actor, row, 'update')).includes('participants'));
    const employees = canSelect ? state.employees.filter(row => row.tenantId === actor.tenantId && row.status !== 'left').flatMap(row => {
      const visible = projectOa(state, actor, row);
      return visible?._access.fields.name === 'full' && visible._access.fields.deptId === 'full'
        ? [{id:row.id, name:visible.name, department:visible.deptId, employeeNo:visible._access.fields.employeeNo === 'full' ? visible.employeeNo : ''}]
        : [];
    }) : [];
    send({employees});
    return true;
  }
  if (handlePayroll({ path, method, body, url, state, store, actor, send, project: (row, action = 'read', user = actor) => projectOa(state, user, row, action) })) return true;
  if (handleSelfService({ path, method, body, url, state, store, actor, send,
    project: (row, action = 'read', user = actor) => projectOa(state, user, row, action),
    rules: (row, action) => rules(state, actor, row, action),
  })) return true;
  const hrMatch = /^\/api\/oa\/hr\/([^/]+)(?:\/([^/]+)(?:\/([^/]+))?)?$/.exec(
    path,
  );
  if (hrMatch) {
    const kind = hrMatch[1];
    const type = HR_KINDS[kind];
    if (!type) fail(404, '人事模块不存在');
    const module = HR_MODULES[kind];
    if (['POST', 'PUT'].includes(method)) {
      body = { ...body };
      if (Object.hasOwn(body, 'deptId')) body.deptId = departmentKey(body.deptId);
      if (kind === 'organization' && body.parentId && body.parentId !== '无') body.parentId = departmentKey(body.parentId);
    }
    const recordId = hrMatch[3] ? hrMatch[2] : undefined;
    const action = hrMatch[3] || hrMatch[2];
    if (kind === 'notice' && action === 'options' && method === 'GET') {
      const canManage = rules(state, actor, candidate(type), 'create').length || state.hr_records.some(r => r.type === type && rules(state, actor, r, 'update').length);
      if (!canManage) fail(403, '没有通知管理权限');
      send({
        items: state.employees.filter(e => e.tenantId === actor.tenantId && e.status !== 'left' && state.users.some(u => u.id === e.ownerId && u.tenantId === actor.tenantId && u.enabled)).map(e => ({ id: e.id, name: e.name, department: e.deptId })),
        departments: state.hr_records.filter(row => row.type === 'oa_organization' && row.tenantId === actor.tenantId).map(row => ({ id: state.depts.find(d => d.tenantId === actor.tenantId && d.name === row.name)?.id || row.name, name: row.name, parentId: state.depts.find(d => d.tenantId === actor.tenantId && d.name === row.parentId)?.id || row.parentId || '', status: row.status })),
      });
      return true;
    }
    if (kind === 'notice' && recordId && action === 'push' && method === 'POST') {
      strictKeys(body, []);
      const row = state.hr_records.find(r => r.id === recordId && r.type === type && r.tenantId === actor.tenantId);
      if (!row || !projectOa(state, actor, row)) fail(404, '通知不存在');
      if (!writable(rules(state, actor, row, 'update')).includes('status')) fail(403, '没有推送通知的权限');
      if (row.status !== 'draft') fail(409, '仅草稿可以推送，请勿重复推送');
      if(row.officeDocumentId) {
        const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
        if(!state.hr_records.some(d=>d.id===row.officeDocumentId&&d.tenantId===actor.tenantId&&d.type==='biz_officedocuments'&&d.status==='published'&&d.startDate<=today&&(!d.endDate||d.endDate>=today)))fail(409,'来源制度版本已失效，请从当前生效版本重新生成通知');
      }
      validateNotice(row, state);
      const recipients = noticeRecipients(row, state);
      if (!recipients.length) fail(400, '所选范围没有可接收消息的在职员工');
      const publishAt = new Date().toISOString();
      store.transaction(() => {
        for (const ownerId of recipients) store.put('hr_records', {
          id: stableId(store, 'oa-notice:' + row.id + ':' + ownerId), type: 'user_notification', tenantId: actor.tenantId, ownerId,
          noticeId: row.id, title: row.name, message: row.content, createdAt: publishAt, isRead: false, dismissed: false,
          officeDocumentId: row.officeDocumentId || '', documentEdition: row.documentEdition || '', acknowledgementRequired: !!row.acknowledgementRequired,
        });
        store.put('hr_records', { ...row, status: 'published', publishAt });
        store.audit(actor, '推送通知', row.id, '接收人数 ' + recipients.length);
      });
      send({ count: recipients.length });
      return true;
    }
    if (kind === 'notice' && recordId && action === 'archive' && method === 'POST') {
      strictKeys(body, ['expectedStatus']);
      const row = state.hr_records.find(r => r.id === recordId && r.type === type && r.tenantId === actor.tenantId);
      if (!row || !projectOa(state, actor, row)) fail(404, '通知不存在');
      if (!writable(rules(state, actor, row, 'update')).includes('status')) fail(403, '没有归档通知的权限');
      if (!['draft','published'].includes(row.status) || body.expectedStatus !== row.status) fail(409, '通知状态已更新，请刷新后重试');
      save('hr_records', {...row, status:'archived'}, row.status === 'draft' ? '作废通知草稿' : '归档通知');
      send({id:row.id});return true;
    }
    const isExport = action === 'export';
    const isCreate = method === 'POST' && !action;
    const isUpdate = method === 'PUT' && action && !isExport;
    const isPositionCreate = kind === 'job-grade' && action === 'position' && method === 'POST';
    const isOnboard = kind === 'recruitment' && action === 'onboard' && method === 'POST';
    if (kind === 'offboarding' && (isCreate || isUpdate)) {
      send(saveOffboarding({ state, actor, store, body, id: isUpdate ? action : '',
        project: row => projectOa(state, actor, row), writable: (row, operation) => writable(rules(state, actor, row, operation)) }));
      return true;
    }
    if (
      !isExport &&
      !isCreate &&
      !isUpdate &&
      !isPositionCreate &&
      !isOnboard &&
      !(method === 'GET' && !action)
    )
      fail(405, '不支持的操作');

    if (method === 'GET' && !action) {
      let rows = state.hr_records
        .filter((row) => row.type === type)
        .map((row) => projectOa(state, actor, row, 'read'))
        .filter(Boolean);
      if (type === 'oa_contract') rows = contractAttachmentRows(rows);
      rows = filterTableRows(filterHrRows(departmentFilter(rows, url, state.depts.filter(d => d.tenantId === actor.tenantId)), url, type),url);
      rows = applyServerSort(rows, url);
      const page = Math.max(
        1,
        Math.min(100000, Math.trunc(Number(url.searchParams.get('page')) || 1)),
      );
      send({
        total: rows.length,
        items: rows.slice((page - 1) * listPageSize(url), page * listPageSize(url)),
      });
      return true;
    }

    if (method === 'GET' && isExport) {
      let rows = state.hr_records
        .filter((row) => row.type === type)
        .map((row) => projectOa(state, actor, row, 'export'))
        .filter(Boolean);
      if (type === 'oa_contract') rows = contractAttachmentRows(rows);
      rows = filterTableRows(filterHrRows(departmentFilter(rows, url, state.depts.filter(d => d.tenantId === actor.tenantId)), url, type),url);
      rows = applyServerSort(rows, url);
      store.audit(actor, '人事模块导出', kind, `${rows.length} 条`);
      send(rows);
      return true;
    }

    const dateOnlyFields = new Set(['startDate', 'lastDate', 'endDate', 'remindAt']);
    const datetimeFields = new Set(['scheduledAt', 'startAt', 'endAt', 'submittedAt', 'publishAt']);
    const numberFields = new Set([
      'baseSalary',
      'bonus',
      'deduction',
      'socialInsurance',
      'tax',
      'netPay',
      'score',
      'headcount',
      'value',
    ]);
    const validate = (values, requireAllFields = true) => {
      const required = new Set(['name', ...module.required]);
      for (const field of required) {
        const provided = Object.hasOwn(values, field);
        if ((requireAllFields && !provided) || (provided && String(values[field] ?? '').trim() === ''))
          fail(400, `${HR_FIELDS[type][field]}不能为空`);
      }
      if (type === 'oa_job_grade' && 'category' in values && !JOB_GRADE_CATEGORIES.includes(values.category))
        fail(400, '类型必须是管理岗或技术岗');
      for (const [key, value] of Object.entries(values)) {
        if (type === 'oa_training' && key === 'examConfig') {
          if (value !== null && (typeof value !== 'object' || Array.isArray(value))) fail(400, '考试配置格式无效');
        } else if (['oa_training', 'oa_notice'].includes(type) && key === 'materials') {
          if (!Array.isArray(value)) fail(400, '培训资料列表格式无效');
        } else if (type === 'oa_notice' && key === 'audienceIds') {
          text(value, '接收对象', 100000);
        } else if (type === 'oa_training' && key === 'participants') {
          parseTrainingParticipants(value);
        } else if (type === 'oa_training' && ['objective', 'summary'].includes(key)) {
          text(value, HR_FIELDS[type][key], 2000);
        } else if (type === 'oa_contract' && key === 'contractType') {
          assertContractType(store, actor.tenantId, text(value, '合同类型', 50));
        } else if (key === 'status') {
          if (!Object.hasOwn(module.statusOptions, value))
            fail(400, '状态无效');
        } else if (type === 'oa_performance' && key === 'score' && (value === '' || value === null)) {
          values[key] = '';
        } else if (numberFields.has(key)) {
          if (typeof value !== 'number' || !Number.isFinite(value))
            fail(400, `${HR_FIELDS[type][key]}必须是数字`);
        } else if (dateOnlyFields.has(key)) {
          if (value === '' || value === null) values[key] = '';
          else if (!dateOnly(value)) fail(400, `${HR_FIELDS[type][key]}格式无效`);
        } else if (datetimeFields.has(key)) {
          timestamp(value);
        } else {
          text(value, HR_FIELDS[type][key], key === 'content' || key === 'description' || key === 'feedback' || key === 'materials' || key === 'goal' || key === 'reason' ? 2000 : 200);
        }
      }
      return values;
    };

    if (isPositionCreate) {
      strictKeys(body, ['deptId', 'name', 'category']);
      const departmentId = text(body.deptId, '部门', 100, true);
      const departmentName = state.depts.find(d => d.tenantId === actor.tenantId && d.id === departmentId)?.name || departmentId;
      const positionName = text(body.name, '岗位名称', 100, true);
      const category = text(body.category, '类型', 20, true);
      if (!JOB_GRADE_CATEGORIES.includes(category))
        fail(400, '类型必须是管理岗或技术岗');
      if (
        !state.hr_records.some(
          (row) =>
            row.tenantId === actor.tenantId &&
            row.type === 'oa_organization' &&
            row.name === departmentName &&
            row.status !== 'inactive',
        )
      )
        fail(400, '部门无效');
      if (
        state.hr_records.some(
          (row) =>
            row.tenantId === actor.tenantId &&
            row.type === type &&
            row.deptId === departmentId &&
            row.name === positionName,
        )
      )
        fail(409, '该部门下已存在同名岗位');

      const target = {
        ...candidate(type),
        deptId: departmentId,
        name: positionName,
      };
      const allowed = rules(state, actor, target, 'create');
      const editable = writable(allowed);
      if (
        !allowed.length ||
        ['name', 'deptId', 'code', 'category', 'status'].some(
          (field) => !editable.includes(field),
        )
      )
        fail(403, '没有该人事模块的创建权限');

      const gradeTemplates =
        category === '管理岗'
          ? [
              {
                code: 'M3',
                salaryBand: '20K-35K',
                requirements: '负责团队目标管理、跨部门协同和关键结果达成。',
              },
              {
                code: 'M4',
                salaryBand: '28K-48K',
                requirements: '负责经营计划、资源协调和团队辅导。',
              },
              {
                code: 'M5',
                salaryBand: '38K-65K',
                requirements: '负责组织目标拆解、核心决策和团队建设。',
              },
            ]
          : [
              {
                code: 'P3',
                salaryBand: '15K-25K',
                requirements: '独立完成专业任务，保障交付质量。',
              },
              {
                code: 'P4',
                salaryBand: '22K-35K',
                requirements: '负责模块设计和关键问题解决。',
              },
              {
                code: 'P5',
                salaryBand: '30K-50K',
                requirements: '负责专业方案设计、复杂问题攻关和经验沉淀。',
              },
            ];
      const createdIds = store.transaction(() => {
        const ids = [];
        for (const template of gradeTemplates) {
          const row = {
            id: nextId(),
            type,
            tenantId: actor.tenantId,
            ownerId: actor.id,
            deptId: departmentId,
            name: positionName,
            category,
            ...template,
            salaryBand: '',
            requirements: '',
            status: 'active',
          };
          store.put('hr_records', row);
          ids.push(row.id);
        }
        store.audit(
          actor,
          '人事创建岗位',
          `${departmentName}/${positionName}`,
          gradeTemplates.map((template) => template.code).join(', '),
        );
        return ids;
      });
      send({ deptId: departmentId, name: positionName, category, grades: createdIds });
      return true;
    }

    const planContractRecords = (inputs, recordState = state) => {
      if (!Array.isArray(inputs) || !inputs.length) fail(400, '请至少添加一份合同证照');
      const planned = [];
      for (const input of inputs) {
        if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, '资料格式无效');
        strictKeys(input, [...HR_EDITABLE[type], 'attachments']);
        const attachments = validateContractAttachments(input.attachments, actor);
        if (attachments.length !== 1) fail(400, '每份资料必须对应一个文件');
        const file = attachments[0];
        const isContractFile = file.category === 'contract';
        const values = Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'attachments'));
        if (isContractFile) validate(values);
        else {
          strictKeys(values, ['name', 'employeeId']);
          text(values.name, '资料名称', 200, true);
          text(values.employeeId, '员工', 100, true);
        }
        const row = { ...Object.fromEntries(Object.keys(HR_FIELDS[type]).map((field) => [field, ''])),
          ...candidate(type), id: nextId(),
          ...values, status: isContractFile ? (values.status || 'active') : '',
        };
        const editable = writable(rules(state, actor, row, 'create'));
        const required = isContractFile ? ['name', ...module.required] : ['name', 'employeeId'];
        if ([...new Set([...required, ...Object.keys(values)])].some((key) => !editable.includes(key)))
          fail(403, '没有该人事模块的创建权限');
        if (isContractFile) {
          validateContractRecord({ ...recordState, hr_records: [...recordState.hr_records, ...planned.map((item) => item.row)] }, actor.tenantId, row);
        } else if (!state.employees.some((employee) => employee.tenantId === actor.tenantId && employee.id === row.employeeId)) {
          fail(400, '请选择有效员工');
        }
        planned.push({ row, attachment: { ...file, id: nextId(), tenantId: actor.tenantId,
          employeeId: row.employeeId, contractId: row.id, uploadedAt: new Date().toISOString() } });
      }
      return planned;
    };

    if (isCreate && type === 'oa_contract' && Object.hasOwn(body, 'records')) {
      strictKeys(body, ['records']);
      const planned = planContractRecords(body.records);
      store.transaction(() => {
        for (const { row, attachment } of planned) {
          store.put('hr_records', row);
          store.put('attachments', attachment);
          store.audit(actor, `人事创建${module.title}`, row.id, '独立资料 1 份');
        }
      });
      send({ ids: planned.map(({ row }) => row.id) });
      return true;
    }

    if (isCreate) {
      strictKeys(body, [
        ...HR_EDITABLE[type],
        ...(type === 'oa_contract' ? ['attachments'] : []),
      ]);
      const allowed = rules(state, actor, candidate(type), 'create');
      const editable = writable(allowed);
      if (!allowed.length || [...new Set(['name', ...module.required])].some((field) => !editable.includes(field)))
        fail(403, '没有该人事模块的创建权限');
      const attachments =
        type === 'oa_contract' ? validateContractAttachments(body.attachments, actor) : [];
      if (type === 'oa_contract' && !attachments.some((attachment) => attachment.category === 'contract'))
        fail(400, '请上传合同附件');
      const values = validate(
        Object.fromEntries(
          Object.entries(body).filter(([key]) => key !== 'attachments'),
        ),
      );
      const row = {
        id: nextId(),
        type,
        ...Object.fromEntries(Object.keys(HR_FIELDS[type]).map((field) => [field, ''])),
        ...candidate(type),
        ...values,
      };
      if (type === 'oa_notice') {
        if (Object.keys(body).some(key => !editable.includes(key))) fail(403, '没有该字段的创建权限');
        if (body.status && body.status !== 'draft' || body.publishAt) fail(400, '请保存草稿后使用推送操作');
        row.status = 'draft'; row.publishAt = ''; validateNotice(row, state);
      }
      if (!row.status) row.status = Object.keys(module.statusOptions)[0];
      if(type==='oa_offboarding' && row.status==='completed')fail(409,'请先建立离职申请并完成行政交接，不能直接创建已完成的离职记录');
      if (type === 'oa_performance' && Object.keys(body).some((key) => !editable.includes(key))) fail(403, '没有该字段的创建权限');
      if (type === 'oa_training') {
        if (Object.keys(body).some((key) => !editable.includes(key))) fail(403, '没有该字段的创建权限');
        if (Object.hasOwn(body, 'participants')) row.participants = resolveTrainingParticipants(body.participants, '', state.employees.filter(e => e.tenantId === actor.tenantId), e => projectOa(state, actor, e));
        validateTraining(row);
        validateAssessmentChange(state,row);
        row.revision = 1;
      }
      const noticeFiles = type === 'oa_notice' && Object.hasOwn(body, 'materials') ? prepareNoticeMaterials(state, actor, row, body.materials) : null;
      if (noticeFiles) row.materials = JSON.stringify(noticeFiles.attachments.map(noticeMaterialMetadata));
      const examPlan = type === 'oa_training' ? preparePlanExam(state,actor,row) : null;
      const trainingFiles = type === 'oa_training' && Object.hasOwn(body,'materials') ? prepareTrainingMaterials(state,actor,row,body.materials) : null;
      if(trainingFiles) row.materials=JSON.stringify(trainingFiles.attachments.map(trainingMaterialMetadata));
      if (type === 'oa_contract') validateContractRecord(state, actor.tenantId, row);
      const attachmentRows = attachments.map((attachment) => ({
        ...attachment,
        id: nextId(),
        tenantId: actor.tenantId,
        employeeId: row.employeeId,
        contractId: attachment.category === 'contract' ? row.id : '',
        uploadedAt: new Date().toISOString(),
      }));
      if (noticeFiles) {
        persistNoticeMaterials(store, actor, row, noticeFiles, '保存通知附件');
      } else if (type === 'oa_training') {
        persistTrainingMaterials(store,actor,row,trainingFiles || {attachments:[],removed:[]},'创建培训及资料',()=>persistPlanExam(store,examPlan));
      } else if (type === 'oa_contract') {
        store.transaction(() => {
          store.put('hr_records', row);
          attachmentRows.forEach((attachment) => store.put('attachments', attachment));
          store.audit(actor, `人事创建${module.title}`, row.id, `附件 ${attachmentRows.length} 个`);
        });
      } else {
        save('hr_records', row, `人事创建${module.title}`);
      }
      send({ id: row.id });
      return true;
    }

    if (isUpdate) {
      const row = state.hr_records.find(
        (item) =>
          item.id === action && item.tenantId === actor.tenantId && item.type === type,
      );
      if (!row || !projectOa(state, actor, row)) fail(404, '记录不存在');
      if (type === 'oa_notice') {
        if (row.status !== 'draft') fail(409, '已推送或归档的通知不可编辑');
        if(row.officeDocumentId && body.materials && (body.materials.some(f=>!f.id||!state.attachments.some(a=>a.id===f.id&&a.noticeId===row.id))||body.materials.length!==state.attachments.filter(a=>a.noticeId===row.id).length))fail(400,'制度通知附件由具体文件版本生成，不能更换；请从制度文件重新生成');
        if (body.status && body.status !== 'draft' || body.publishAt) fail(400, '请使用推送操作发布通知');
        validateNotice({ ...row, ...body }, state);
      }
      if (type === 'oa_training') {
        if (['completed','cancelled'].includes(row.status)) fail(409, '已归档或已取消培训不可修改');
        if (body.revision !== (row.revision || 0)) fail(409, '培训已更新，请刷新后重新编辑');
        if (body.operation === 'cancel') {
          strictKeys(body, ['operation', 'revision']);
          const fields = writable(rules(state, actor, row, 'update'));
          if (!fields.includes('status')) fail(403, '没有取消培训的权限');
          if (trainingStatus(row) !== 'planned') fail(409, '仅未开始的培训可以取消');
          const exams = state.hr_records.filter(e => e.tenantId === actor.tenantId && e.type === 'training_exam' && e.trainingId === row.id && e.status !== 'cancelled');
          if (exams.length && (!fields.includes('examConfig') || exams.some(e => e.source !== 'training-plan') && !isAdmin(state, actor))) fail(403, '没有取消关联考试的权限');
          if (state.hr_records.some(r => r.tenantId === actor.tenantId && r.type === 'training_attempt' && exams.some(e => e.id === r.examId))) fail(409, '已有考试答卷，不能取消培训');
          store.transaction(() => {
            store.put('hr_records', {...row, status:'cancelled', revision:(row.revision || 0)+1});
            for (const exam of exams) store.put('hr_records', {...exam,status:'cancelled',revision:(exam.revision || 0)+1});
            store.audit(actor, '取消培训计划', row.id, '同步取消尚无答卷的关联考试');
          });
          send({id:row.id});return true;
        }
        if (body.operation === 'start-early') {
          strictKeys(body, ['operation', 'revision']);
          if (!writable(rules(state, actor, row, 'update')).includes('status')) fail(403, '没有开始培训的权限');
          if (trainingStatus(row) !== 'planned') fail(409, '仅未开始的培训可以提前开始，请刷新后重试');
          if (!parseTrainingParticipants(row.participants).length) fail(400, '请先在培训计划中添加参训人员');
          const updated = { ...row, status: 'ongoing', actualStartedAt: new Date().toISOString(), revision: (row.revision || 0) + 1 };
          validateTraining(updated, row);
          save('hr_records', updated, '提前开始培训');
          send({ id: row.id });
          return true;
        }
        const { revision: _revision, ...values } = body;
        body = values;
      }
      if (type === 'oa_contract' && (Object.hasOwn(body, 'attachmentId') || Object.hasOwn(body, 'records'))) {
        strictKeys(body, [...HR_EDITABLE[type], 'attachments', 'attachmentId', 'records']);
        let attachment = state.attachments.find((item) => item.id === body.attachmentId &&
          item.tenantId === actor.tenantId && item.employeeId === row.employeeId &&
          (!item.contractId || item.contractId === row.id));
        if (!Object.hasOwn(body, 'attachmentId') && !state.attachments.some((item) => item.tenantId === actor.tenantId && item.contractId === row.id)) {
          attachment = { id: nextId(), tenantId: actor.tenantId, employeeId: row.employeeId, contractId: row.id, category: 'contract' };
        }
        if (!attachment) fail(404, '当前资料不存在');
        const values = Object.fromEntries(Object.entries(body).filter(([key]) => !['attachments', 'attachmentId', 'records'].includes(key)));
        const editable = writable(rules(state, actor, row, 'update'));
        if (!editable.length || Object.keys(values).some((key) => !editable.includes(key))) fail(403, '没有该人事模块的编辑权限');
        if (values.employeeId && values.employeeId !== row.employeeId) fail(400, '编辑资料不能变更所属员工');
        const files = validateContractAttachments(body.attachments, actor);
        if (files.length > 1) fail(400, '编辑时只能替换当前一个文件');
        if (Object.hasOwn(body, 'records') && files.length !== 1) fail(400, '请指定用于替换当前资料的文件');
        if (files[0]) {
          const wasContract = attachment.category === 'contract';
          const willBeContract = files[0].category === 'contract';
          if (wasContract !== willBeContract)
            fail(400, wasContract
              ? '合同资料不能更改为其他资料类型'
              : '其他资料不能直接更改为合同资料，请新增合同');
        }
        let updated = { ...row, ...values };
        if (attachment.category === 'contract') {
          validate(values, false);
          updated = { ...updated, ...values };
          // Legacy grouped contracts are separated when this file is edited.
          const siblings = state.attachments.filter((item) => item.tenantId === actor.tenantId &&
            item.employeeId === row.employeeId && item.category === 'contract' &&
            (item.contractId === row.id || (!item.contractId && !attachment.contractId)));
          if (siblings.length > 1) {
            updated = { ...updated, id: nextId() };
            if (updated.contractNo === row.contractNo) fail(400, '该历史记录共用合同编号，请为当前文件填写独立合同编号');
            const createFields = writable(rules(state, actor, updated, 'create'));
            if (['name', ...module.required].some((key) => !createFields.includes(key))) fail(403, '没有拆分合同的创建权限');
          }
          validateContractRecord(state, actor.tenantId, updated, updated.id);
        } else {
          strictKeys(values, ['name', 'employeeId']);
          if (Object.hasOwn(values, 'name')) {
            text(values.name, '资料名称', 200, true);
            if (/[\\/]/.test(values.name) || values.name.includes('\0')) fail(400, '资料名称不能包含路径');
          }
        }
        const replacement = files[0];
        const savedAttachment = { ...attachment, ...(replacement || {}),
          ...(replacement ? { data: replacement.data, fileId: replacement.fileId, uploadedAt: new Date().toISOString() } : {}),
          ...(attachment.category === 'contract' ? { contractId: updated.id } : { name: values.name || replacement?.name || attachment.name }),
        };
        const additional = Object.hasOwn(body, 'records')
          ? planContractRecords(body.records, { ...state, hr_records: [
            ...state.hr_records.filter((item) => item.id !== updated.id), updated,
          ] }) : [];
        if (additional.some((item) => item.row.employeeId !== row.employeeId)) fail(400, '拆分资料必须属于当前员工');
        store.transaction(() => {
          if (attachment.category === 'contract') store.put('hr_records', updated);
          store.put('attachments', savedAttachment);
          store.audit(actor, `人事更新${module.title}`, attachment.id, '仅修改当前资料');
          for (const item of additional) {
            store.put('hr_records', item.row);
            store.put('attachments', item.attachment);
            store.audit(actor, `人事创建${module.title}`, item.row.id, '上传资料自动拆分');
          }
        });
        if (replacement && replacement.fileId !== attachment.fileId)
          cleanupUnreferencedMaterials(store, [attachment.fileId]);
        send({ id: updated.id, ids: [updated.id, ...additional.map((item) => item.row.id)] });
        return true;
      }
      if (type === 'oa_contract' && state.attachments.filter((item) =>
        item.tenantId === actor.tenantId && item.contractId === row.id && item.category === 'contract').length > 1)
        fail(400, '请指定当前资料，不能同时修改多份合同');
      strictKeys(body, [
        ...HR_EDITABLE[type],
        ...(type === 'oa_contract' ? ['attachments'] : []),
      ]);
      const allowed = rules(state, actor, row, 'update');
      const editable = writable(allowed);
      if (
        !allowed.length ||
        Object.keys(body)
          .filter((key) => key !== 'attachments')
          .some((key) => !editable.includes(key))
      )
        fail(403, '没有该人事模块的编辑权限');
      if (type === 'oa_recruitment' && row.stage === 'hired')
        fail(409, '已录用数据不可修改');
      validate(
        Object.fromEntries(
          Object.entries(body).filter(([key]) => key !== 'attachments'),
        ),
        false,
      );
      const { attachments: _bodyAttachments, ...fieldBody } = body;
      const updated = { ...row, ...fieldBody };
      if(type==='oa_offboarding' && updated.status==='completed' && row.status!=='completed') {
        const handover=state.hr_records.find(r=>r.type==='biz_handovers'&&r.tenantId===actor.tenantId&&r.sourceKey===`leave:${row.id}`);
        if(!handover || handover.status!=='completed') fail(409,'请先生成并完成行政离职交接单，再完成人事离职办理');
      }
      if (type === 'oa_training') {
        if (Object.hasOwn(body, 'participants')) updated.participants = resolveTrainingParticipants(body.participants, row.participants, state.employees.filter(e => e.tenantId === actor.tenantId), e => projectOa(state, actor, e));
        validateTraining(updated, row);
        validateAssessmentChange(state,updated,row);
        updated.revision = (row.revision || 0) + 1;
      }
      const noticeFiles = type === 'oa_notice' && Object.hasOwn(body, 'materials') ? prepareNoticeMaterials(state, actor, updated, body.materials) : null;
      if (noticeFiles) updated.materials = JSON.stringify(noticeFiles.attachments.map(noticeMaterialMetadata));
      const examPlan = type === 'oa_training' ? preparePlanExam(state,actor,updated,row) : null;
      const trainingFiles = type === 'oa_training' && Object.hasOwn(body,'materials') ? prepareTrainingMaterials(state,actor,updated,body.materials) : null;
      if(trainingFiles) updated.materials=JSON.stringify(trainingFiles.attachments.map(trainingMaterialMetadata));
      if (type === 'oa_contract') validateContractRecord(state, actor.tenantId, updated, row.id);
      const newAttachments =
        type === 'oa_contract' && Object.hasOwn(body, 'attachments')
          ? validateContractAttachments(body.attachments, actor)
          : [];
      if (type === 'oa_contract' && newAttachments.length && state.attachments.some((item) =>
        item.tenantId === actor.tenantId && item.contractId === row.id))
        fail(400, '编辑时请指定当前资料，只能替换单个文件');
      if (type === 'oa_contract' && newAttachments.length > 1) fail(400, '编辑时只能操作一份资料');
      if (type === 'oa_contract' && newAttachments.some((item) => item.category === 'contract') &&
          state.attachments.some((item) => item.tenantId === actor.tenantId && item.contractId === row.id && item.category === 'contract'))
        fail(400, '该记录已有合同附件，新合同请单独新增并填写日期');
      const attachmentRows = newAttachments.map((attachment) => ({
        ...attachment,
        id: nextId(),
        tenantId: actor.tenantId,
        employeeId: updated.employeeId,
        contractId: attachment.category === 'contract' ? row.id : '',
        uploadedAt: new Date().toISOString(),
      }));
      if (type === 'oa_recruitment' && Object.hasOwn(body, 'stage') && row.stage !== body.stage) {
        if (body.stage === 'hired') fail(400, '请通过确认入职流程录用候选人');
        if (!RECRUITMENT_STAGE_TRANSITIONS[row.stage]?.has(body.stage))
          fail(400, '招聘阶段流转无效');
        const requiredFields = new Set(
          body.stage === 'interviewing'
            ? ['scheduledAt', 'interviewer']
            : body.stage === 'offered'
              ? ['interviewer', 'feedback']
              : body.stage === 'rejected'
                ? ['feedback']
                : [],
        );
        for (const field of requiredFields) {
          if (!Object.hasOwn(body, field) || String(body[field] ?? '').trim() === '')
            fail(400, `${HR_FIELDS[type][field]}不能为空`);
        }
      }
      if (noticeFiles) {
        persistNoticeMaterials(store, actor, updated, noticeFiles, '更新通知附件');
      } else if (type === 'oa_training') {
        persistTrainingMaterials(store,actor,updated,trainingFiles || {attachments:[],removed:[]},'更新培训及资料',()=>persistPlanExam(store,examPlan));
      } else if (type === 'oa_contract') {
        store.transaction(() => {
          store.put('hr_records', updated);
          attachmentRows.forEach((attachment) => store.put('attachments', attachment));
          store.audit(actor, `人事更新${module.title}`, row.id, `新增附件 ${attachmentRows.length} 个`);
        });
      } else {
        save('hr_records', updated, `人事更新${module.title}`);
      }
      send({ id: row.id });
      return true;
    }

    if (isOnboard) {
      const row = state.hr_records.find(
        (item) =>
          item.id === recordId && item.tenantId === actor.tenantId && item.type === type,
      );
      if (!row || !projectOa(state, actor, row, 'update')) fail(404, '记录不存在');
      if (row.stage === 'hired' || row.employeeId) fail(409, '该候选人已入职');
      if (row.stage !== 'offered') fail(400, '请先完成面试并发送 offer');

      strictKeys(body, [
        ...employeeEditable.filter((field) => !['name', 'deptId'].includes(field)),
        'attachments',
        'contractNo',
        'contractType',
        'contractStartDate',
        'contractEndDate',
        'contractRemindAt',
      ]);
      const recruitmentAllowed = rules(state, actor, row, 'update');
      if (!recruitmentAllowed.length || !writable(recruitmentAllowed).includes('stage'))
        fail(403, '没有确认入职权限');
      const department = state.depts.find(
        (item) =>
          item.tenantId === actor.tenantId &&
          (item.id === row.deptId || item.name === row.deptId),
      );
      const employeeCandidate = {
        ...candidate('oa_employee'),
        ownerId: '',
        deptId: department?.id || row.deptId,
        name: row.name,
      };
      const employeeAllowed = rules(state, actor, employeeCandidate, 'create');
      if (
        !employeeAllowed.length ||
        Object.keys(body)
          .filter((key) => !['attachments', 'contractNo', 'contractType', 'contractStartDate', 'contractEndDate', 'contractRemindAt'].includes(key))
          .some((key) => !writable(employeeAllowed).includes(key))
      )
        fail(403, '没有创建员工档案权限');
      const attachments = validateOnboardingAttachments(body.attachments, true, actor);
      const hasContractAttachment = attachments.some(
        (attachment) => attachment.category === 'contract',
      );
      const contractAttachments = attachments.filter((item) => item.category === 'contract');
      if (contractAttachments.length > 1 && contractAttachments.some((item) => !item.contract))
        fail(400, '请为每个合同文件分别填写合同信息');
      const contracts = contractAttachments.map((item) => ({
        ...validateOnboardingContract(item.contract || body, true, store, actor.tenantId),
        id: nextId(),
      }));
      if (new Set(contracts.map((item) => item.contractNo)).size !== contracts.length)
        fail(409, '合同编号重复');
      if (hasContractAttachment) {
        const contractAllowed = rules(
          state,
          actor,
          { ...candidate('oa_contract'), employeeId: '' },
          'create',
        );
        const contractEditable = writable(contractAllowed);
        if (
          !contractAllowed.length ||
          ['employeeId', 'contractNo', 'contractType', 'startDate', 'endDate'].some(
            (field) => !contractEditable.includes(field),
          )
        )
          fail(403, '没有创建合同证照权限');
        if (
          state.hr_records.some(
            (row) =>
              row.tenantId === actor.tenantId &&
              row.type === 'oa_contract' &&
              contracts.some((contract) => row.contractNo === contract.contractNo),
          )
        )
          fail(409, '合同编号已存在');
      }

      const requiredOnboardingFields = new Set([
        'employeeNo',
        'position',
        'joinDate',
        'status',
        'phone',
        'gender',
        'birthDate',
        'idNumber',
        'education',
        'emergencyContact',
        'emergencyContactPhone',
      ]);
      for (const field of requiredOnboardingFields) {
        if (!Object.hasOwn(body, field) || String(body[field] ?? '').trim() === '')
          fail(400, `${OA_FIELDS.oa_employee[field]}不能为空`);
      }
      for (const [key, value] of Object.entries(body)) {
        if (key === 'attachments') continue;
        if (key === 'status') {
          if (!['active', 'probation'].includes(value))
            fail(400, '新员工在职状态无效');
        } else if (key === 'birthDate') {
          if (!dateOnly(value)) fail(400, '出生日期无效');
        } else {
          text(value, OA_FIELDS.oa_employee[key], key === 'notes' ? 2000 : 200);
        }
      }
      body.employeeNo = text(body.employeeNo, '工号', 64, true).toUpperCase();
      if (row.joinDate && !dateOnly(row.joinDate)) fail(400, '入职日期无效');
      if (
        state.employees.some(
          (employee) =>
            employee.tenantId === actor.tenantId &&
            String(employee.employeeNo || '').trim().toUpperCase() === body.employeeNo,
        )
      )
        fail(409, '工号已存在');

      const employeeId = nextId();
      const username = `${COMPANY_CODE}${String(body.employeeNo).toLowerCase()}`;
      if (!/^[a-zA-Z0-9_.-]+$/.test(username) || username.length > 64) {
        fail(400, '工号需仅包含字母、数字、点、横线或下划线，且不能超过 64 个字符');
      }
      if (state.users.some((user) => user.username === username)) {
        fail(409, '登录账号已存在');
      }
      const initialPassword = generatedInitialPassword();
      const user = {
        id: nextId(),
        tenantId: actor.tenantId,
        username,
        realName: row.name,
        deptId: employeeCandidate.deptId,
        roleIds: [state.roles.find(role => (role.code || role.id) === 'staff' && role.tenantId === actor.tenantId).id],
        enabled: true,
        passwordHash: hashPassword(initialPassword),
      };
      let contractIndex = 0;
      const attachmentRows = attachments.map(({ contract: _contract, ...attachment }) => ({
        ...attachment,
        id: nextId(),
        tenantId: actor.tenantId,
        employeeId,
        contractId: attachment.category === 'contract' ? contracts[contractIndex++].id : '',
        uploadedAt: new Date().toISOString(),
      }));
      const employee = {
        id: employeeId,
        type: 'oa_employee',
        tenantId: actor.tenantId,
        ownerId: user.id,
        deptId: employeeCandidate.deptId,
        name: row.name,
        employeeNo: body.employeeNo,
        position: body.position,
        gradeId: body.gradeId || '',
        joinDate: body.joinDate,
        status: body.status,
        phone: body.phone,
        email: body.email || row.email || '',
        gender: body.gender,
        birthDate: body.birthDate,
        idNumber: body.idNumber,
        education: body.education,
        residence: body.residence || '',
        bankCard: body.bankCard || '',
        emergencyContact: body.emergencyContact,
        emergencyContactPhone: body.emergencyContactPhone,
        notes: body.notes || '',
      };
      const salaryProfile = planGradeSalary(state, actor, employee);
      const contractRows = contracts.map((contract) => ({
            id: contract.id,
            type: 'oa_contract',
            tenantId: actor.tenantId,
            ownerId: '',
            deptId: employee.deptId,
            name: `${row.name || '员工'}的${contract.contractType}`,
            employeeId,
            contractNo: contract.contractNo,
            contractType: contract.contractType,
            startDate: contract.startDate,
            endDate: contract.endDate,
            remindAt: contract.remindAt,
            status: 'active',
          }));
      store.transaction(() => {
        store.put('users', user);
        store.put('employees', employee);
        if (salaryProfile) store.put('hr_records', salaryProfile);
        store.put('hr_records', { ...row, stage: 'hired', employeeId });
        for(const handover of state.hr_records.filter(h=>h.type==='biz_handovers'&&h.tenantId===actor.tenantId&&h.sourceKey===`candidate:${row.id}`))
          store.put('hr_records',{...handover,employeeUserId:user.id,dueDate:handover.dueDate||employee.joinDate,version:(handover.version||0)+1});
        contractRows.forEach((contract) => store.put('hr_records', contract));
        attachmentRows.forEach((attachment) => store.put('attachments', attachment));
        store.audit(
          actor,
          '招聘确认入职',
          row.id,
          `${employee.employeeNo}；附件 ${attachmentRows.length} 个`,
        );
      });
      send({
        id: employeeId,
        username,
        initialPassword,
        recruitmentId: row.id,
        contractId: contractRows[0]?.id || '',
        contractIds: contractRows.map((contract) => contract.id),
        attachments: attachmentRows.map(attachmentMetadata),
      });
      return true;
    }
  }
  if (path === '/api/oa/attendance/clock' && method === 'POST') {
    strictKeys(body, ['action']);
    if (!['in', 'out'].includes(body.action)) fail(400, '考勤操作无效');
    const employee = state.employees.find(
      (e) => e.tenantId === actor.tenantId && e.ownerId === actor.id,
    );
    if (!employee || employee.status === 'left')
      fail(403, '需要在职员工档案才能打卡');
    const now = new Date();
    const workDate = dayInShanghai(now);
    const todayRecords = state.attendance.filter(
      (r) =>
        r.tenantId === actor.tenantId &&
        r.ownerId === actor.id &&
        r.workDate === workDate,
    );
    const openRecord = todayRecords.find((r) => r.checkIn && !r.checkOut);
    const allowed = rules(
      state,
      actor,
      candidate('oa_attendance'),
      body.action === 'in' ? 'create' : 'update',
    );
    if (!allowed.length) fail(403, '没有打卡权限');
    const editable = writable(allowed);
    const changedFields = body.action === 'in' ? ['checkIn', 'status'] : ['checkOut', 'status'];
    if (changedFields.some((field) => !editable.includes(field)))
      fail(403, '没有打卡字段写入权限');
    if (body.action === 'in' && openRecord) fail(409, '今天已签到');
    if (body.action === 'out' && !openRecord) fail(409, '请先签到');
    const row =
      body.action === 'in'
        ? {
            ...candidate('oa_attendance'),
            id: nextId(),
            workDate,
            checkIn: now.toISOString(),
            checkOut: '',
            status: 'checked_in',
          }
        : { ...openRecord, checkOut: now.toISOString(), status: 'checked_out' };
    save('attendance', row, body.action === 'in' ? 'OA签到' : 'OA签退');
    const todayWorkedMs = [...todayRecords.filter((r) => r.id !== row.id), row]
      .reduce((total, record) => {
        const duration = Date.parse(record.checkOut) - Date.parse(record.checkIn);
        return total + (Number.isFinite(duration) ? Math.max(0, duration) : 0);
      }, 0);
    send({ id: row.id, checkIn: row.checkIn, checkOut: row.checkOut, todayWorkedMs });
    return true;
  }
  const employeeAttachmentMatch =
    /^\/api\/oa\/employees\/([^/]+)\/attachments(?:\/([^/]+))?$/.exec(path);
  if (employeeAttachmentMatch && method === 'GET') {
    const employee = state.employees.find(
      (item) =>
        item.id === employeeAttachmentMatch[1] &&
        item.tenantId === actor.tenantId,
    );
    const employeeVisible = employee && projectOa(state, actor, employee, 'read');
    const visibleContracts = employee
      ? state.hr_records.filter((item) =>
          item.tenantId === actor.tenantId && item.type === 'oa_contract' && item.employeeId === employee.id &&
          projectOa(state, actor, item, 'read'))
      : [];
    if (!employee || (!employeeVisible && !visibleContracts.length))
      fail(404, '记录不存在');
    const visibleContractIds = new Set(visibleContracts.map((item) => item.id));
    const attachments = state.attachments.filter(
      (item) =>
        item.tenantId === actor.tenantId && item.employeeId === employee.id &&
        (employeeVisible || !item.contractId || visibleContractIds.has(item.contractId)),
    );
    if (!employeeAttachmentMatch[2]) {
      send(attachments.map(attachmentMetadata));
      return true;
    }
    const attachment = attachments.find(
      (item) => item.id === employeeAttachmentMatch[2],
    );
    if (!attachment) fail(404, '入职资料不存在');
    send({ ...attachment, data: attachmentData(attachment) });
    return true;
  }
  const employeeDepartmentMatch =
    /^\/api\/oa\/employees\/([^/]+)\/department$/.exec(path);
  if (employeeDepartmentMatch && method === 'PUT') {
    const employee = state.employees.find(
      (item) =>
        item.id === employeeDepartmentMatch[1] &&
        item.tenantId === actor.tenantId,
    );
    if (!employee || !projectOa(state, actor, employee))
      fail(404, '记录不存在');
    strictKeys(body, ['department']);
    const allowed = rules(state, actor, employee, 'update');
    if (!allowed.length) fail(403, '无权维护该员工档案');
    const department = departmentKey(text(body.department, '部门', 100, true));
    if (employee.ownerId) {
      const user = state.users.find(
        (item) =>
          item.id === employee.ownerId && item.tenantId === actor.tenantId,
      );
      if (!user) fail(404, '关联账号不存在');
      save('users', { ...user, deptId: department }, 'OA分配部门');
    } else {
      save(
        'employees',
        { ...employee, deptId: department },
        'OA分配部门',
      );
    }
    send(true);
    return true;
  }
  const confirmationMatch = /^\/api\/oa\/employees\/([^/]+)\/confirm$/.exec(path);
  if (confirmationMatch && method === 'POST') {
    strictKeys(body, []);
    const row = own('employees', confirmationMatch[1]);
    if (!projectOa(state, actor, row)) fail(404, '员工不存在');
    const allowed = rules(state, actor, row, 'update');
    if (!allowed.length || !writable(allowed).includes('status')) fail(403, '没有员工转正权限');
    if (row.status !== 'probation') fail(409, '只能办理试用期员工转正，请刷新列表');
    save('employees', { ...row, status: 'active' }, '员工转正');
    send({ id: row.id });
    return true;
  }
  const employeeMatch = /^\/api\/oa\/employees(?:\/([^/]+))?$/.exec(path);
  if (employeeMatch && ['POST', 'PUT'].includes(method)) {
    const id = employeeMatch[1];
    if ((method === 'PUT') !== !!id) fail(405, '不支持的操作');
    strictKeys(body, [...employeeEditable, 'attachments', ...(id ? [] : ['ownerId'])]);
    if (Object.hasOwn(body, 'employeeNo'))
      body.employeeNo = text(body.employeeNo, '工号', 64, true).toUpperCase();
    let row;
    let generatedUser;
    if (id) {
      row = own('employees', id);
      if (!projectOa(state, actor, row)) fail(404, '记录不存在');
    } else {
      let user = state.users.find(
        (u) =>
          u.id === body.ownerId && u.tenantId === actor.tenantId && u.enabled,
      );
      if (!body.ownerId) {
        const name = text(body.name, '姓名', 200, true);
        const deptId = text(body.deptId, '部门', 100, true);
        const employeeNo = text(body.employeeNo, '工号', 64, true);
        const username = COMPANY_CODE + employeeNo.toLowerCase();
        if (!/^[a-z0-9_.-]+$/.test(username) || username.length > 64)
          fail(400, '工号格式无效或生成的账号超过 64 个字符');
        if (state.users.some((u) => u.username === username))
          fail(409, '登录账号已存在');
        generatedUser = user = {
          id: nextId(), tenantId: actor.tenantId, username,
          realName: name, deptId, roleIds: [state.roles.find(role => (role.code || role.id) === 'staff' && role.tenantId === actor.tenantId).id], enabled: true,
        };
      }
      if (!user) fail(400, '请选择有效的关联账号');
      if (state.employees.some((e) => e.ownerId === user.id))
        fail(409, '该账号已有员工档案');
      row = {
        id: nextId(),
        type: 'oa_employee',
        tenantId: actor.tenantId,
        ownerId: user.id,
        deptId: user.deptId,
        name: user.realName,
        employeeNo: '',
        position: '',
        joinDate: '',
        status: 'active',
        phone: '',
        email: '',
        emergencyContact: '',
        notes: '',
      };
    }
    const allowed = rules(state, actor, row, id ? 'update' : 'create');
    if (!allowed.length) fail(403, '无权维护该员工档案');
    const values = Object.fromEntries(
      Object.entries(body).filter(([k]) => !['ownerId', 'attachments'].includes(k)),
    );
    if (Object.keys(values).some((k) => !writable(allowed).includes(k)))
      fail(403, '包含只读或隐藏字段');
    for (const [key, value] of Object.entries(values))
      text(value, OA_FIELDS.oa_employee[key], key === 'notes' ? 2000 : 200);
    const previousEmployee = id ? { ...row } : undefined;
    row = { ...row, ...values };
    text(row.employeeNo, '工号', 64, true);
    if (
      state.employees.some(
        (e) =>
          e.tenantId === actor.tenantId &&
          String(e.employeeNo || '').trim().toUpperCase() === row.employeeNo.trim().toUpperCase() &&
          e.id !== row.id,
      )
    )
      fail(409, '工号已存在');
    if (row.joinDate && !dateOnly(row.joinDate)) fail(400, '入职日期无效');
    if (row.birthDate && !dateOnly(row.birthDate)) fail(400, '出生日期无效');
    if (!['active', 'probation', 'left'].includes(row.status))
      fail(400, '在职状态无效');
    if (Object.hasOwn(values, 'deptId') && !state.depts.some(
      (dept) => dept.tenantId === actor.tenantId && dept.id === row.deptId,
    )) fail(400, '请选择有效的部门');
    if (Object.hasOwn(values, 'name')) text(row.name, '姓名', 200, true);
    if (!rules(state, actor, row, id ? 'update' : 'create').length)
      fail(403, '无权维护目标部门的员工档案');
    const linkedUser = generatedUser || state.users.find(
      (user) => user.id === row.ownerId && user.tenantId === actor.tenantId,
    );
    if (row.status === 'left' && linkedUser && (linkedUser.id === actor.id || isAdmin(state, linkedUser)))
      fail(409, '不能将当前账号或系统管理员设为离职，请先调整账号权限');
    const salaryProfile = planGradeSalary(state, actor, row, previousEmployee);
    const materials = planEmployeeAttachments(state, actor, row, body.attachments, store);
    const initialPassword = generatedUser ? generatedInitialPassword() : undefined;
    store.transaction(() => {
      if (linkedUser) store.put('users', {
        ...linkedUser, realName: row.name, deptId: row.deptId,
        ...(row.status === 'left' ? { enabled: false } : {}),
        ...(generatedUser ? { passwordHash: hashPassword(initialPassword) } : {}),
      });
      store.put('employees', row);
      if (row.status === 'left' && linkedUser) store.db.prepare('DELETE FROM sessions WHERE userId=?').run(linkedUser.id);
      if (salaryProfile) store.put('hr_records', salaryProfile);
      materials.contracts.forEach((contract) => store.put('hr_records', contract));
      materials.attachments.forEach((attachment) => store.put('attachments', attachment));
      store.audit(actor, id ? 'OA更新员工档案' : 'OA创建员工档案', row.id);
    });
    send({ id: row.id, ...(generatedUser ? {
      username: generatedUser.username, initialPassword,
    } : {}) });
    return true;
  }
  if (path === '/api/oa/leaves' && method === 'POST') {
    strictKeys(body, ['leaveType', 'startAt', 'endAt', 'reason']);
    const employee = state.employees.find(
      (e) => e.tenantId === actor.tenantId && e.ownerId === actor.id,
    );
    if (!employee || employee.status === 'left')
      fail(403, '需要在职员工档案才能申请请假');
    const allowed = rules(state, actor, candidate('oa_leave'), 'create');
    if (
      !allowed.length ||
      ['leaveType', 'startAt', 'endAt', 'reason'].some(
        (f) => !writable(allowed).includes(f),
      )
    )
      fail(403, '没有请假申请权限');
    if (!['annual', 'personal', 'sick', 'other'].includes(body.leaveType))
      fail(400, '请假类型无效');
    const startAt = timestamp(body.startAt),
      endAt = timestamp(body.endAt);
    if (
      Date.parse(endAt) <= Date.parse(startAt) ||
      Date.parse(endAt) - Date.parse(startAt) > 366 * 86400000
    )
      fail(400, '结束时间必须晚于开始时间，且时长不超过一年');
    const reason = text(body.reason, '请假事由', 2000, true);
    if (
      state.leaves.some(
        (r) =>
          r.tenantId === actor.tenantId &&
          r.ownerId === actor.id &&
          ['pending', 'approved'].includes(r.status) &&
          r.startAt < endAt &&
          r.endAt > startAt,
      )
    )
      fail(409, '与现有待审批或已通过的请假时间重叠');
    const row = {
      ...candidate('oa_leave'),
      id: nextId(),
      leaveType: body.leaveType,
      startAt,
      endAt,
      reason,
      status: 'pending',
      reviewer: '',
      reviewedAt: '',
      reviewNote: '',
    };
    save('leaves', row, 'OA提交请假');
    send({ id: row.id });
    return true;
  }
  const editLeave = /^\/api\/oa\/leaves\/([^/]+)$/.exec(path);
  if (editLeave && method === 'PUT') {
    const row = own('leaves', editLeave[1]);
    if (!projectOa(state, actor, row)) fail(404, '记录不存在');
    if (row.ownerId !== actor.id) fail(403, '只能修改本人申请');
    if (row.status !== 'pending') fail(409, '只有待审批申请可以修改');
    strictKeys(body, ['leaveType', 'startAt', 'endAt', 'reason']);
    if (!['annual', 'personal', 'sick', 'other'].includes(body.leaveType))
      fail(400, '请假类型无效');
    const startAt = timestamp(body.startAt),
      endAt = timestamp(body.endAt);
    if (
      Date.parse(endAt) <= Date.parse(startAt) ||
      Date.parse(endAt) - Date.parse(startAt) > 366 * 86400000
    )
      fail(400, '结束时间必须晚于开始时间，且时长不超过一年');
    const reason = text(body.reason, '请假事由', 2000, true);
    if (
      state.leaves.some(
        (r) =>
          r.tenantId === actor.tenantId &&
          r.ownerId === actor.id &&
          r.id !== row.id &&
          ['pending', 'approved'].includes(r.status) &&
          r.startAt < endAt &&
          r.endAt > startAt,
      )
    )
      fail(409, '与现有待审批或已通过的请假时间重叠');
    save(
      'leaves',
      { ...row, leaveType: body.leaveType, startAt, endAt, reason },
      'OA修改请假',
    );
    send({ id: row.id });
    return true;
  }
  const transition = /^\/api\/oa\/leaves\/([^/]+)\/(cancel|review)$/.exec(path);
  if (transition && method === 'POST') {
    const row = own('leaves', transition[1]);
    if (!projectOa(state, actor, row)) fail(404, '记录不存在');
    if (transition[2] === 'cancel') {
      strictKeys(body, []);
      if (row.ownerId !== actor.id) fail(403, '只能撤回本人申请');
      if (row.status !== 'pending') fail(409, '只有待审批申请可以撤回');
      save('leaves', { ...row, status: 'cancelled' }, 'OA撤回请假');
    } else {
      strictKeys(body, ['decision', 'reviewNote']);
      if (row.ownerId === actor.id) fail(403, '不能审批本人申请');
      if (!rules(state, actor, row, 'approve').length)
        fail(403, '没有该申请的审批权限');
      if (row.status !== 'pending') fail(409, '该申请已处理，请刷新');
      if (!['approved', 'rejected'].includes(body.decision))
        fail(400, '审批结果无效');
      const reviewNote = text(
        body.reviewNote ?? '',
        '审批意见',
        1000,
        body.decision === 'rejected',
      );
      save(
        'leaves',
        {
          ...row,
          status: body.decision,
          reviewer: actor.realName,
          reviewedAt: new Date().toISOString(),
          reviewNote,
        },
        body.decision === 'approved' ? 'OA通过请假' : 'OA驳回请假',
      );
    }
    send(true);
    return true;
  }
  fail(404, 'OA 接口不存在');
}
