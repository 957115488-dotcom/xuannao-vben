// Explicit build-time inventory -> versioned schema. Never run from the server.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import modules from '../../apps/web-ele/src/views/business/modules.json' with { type: 'json' };
import { HR_FIELDS } from '../../apps/rbac-server/hr-model.mjs';
import { FINANCE_DEFINITIONS } from '../../apps/rbac-server/finance-model.mjs';
const entities = {};
function merge(a, b) {
  for (const [k, v] of Object.entries(b)) {
    if (Array.isArray(v)) a[k] = [...new Set([...(a[k] || []), ...v])];
    else if (v && typeof v === 'object') merge(a[k] ||= {}, v);
    else if (typeof v === 'number') a[k] = Math.max(a[k] || 0, v);
    else a[k] = v;
  }
}
for (const name of readdirSync('.rbac-runtime/relational-profile').filter(n => n.endsWith('.json') && n !== 'merged.json'))
  merge(entities, JSON.parse(readFileSync('.rbac-runtime/relational-profile/' + name)));
const string = () => ({ types: ['string'], formats: ['text'] });
for (const module of [...modules, ...Object.values(FINANCE_DEFINITIONS)]) {
  const entity = entities[module.type];
  if (!entity) throw new Error('Missing profile for ' + module.type);
  for (const field of module.fields || []) {
    if (entity.shape.properties[field.key]) continue;
    const kind = field.kind;
    entity.shape.properties[field.key] = ['money', 'number'].includes(kind) ? { types: ['number'] }
      : kind === 'date' ? { types: ['string'], formats: ['date'], empty: true }
      : kind === 'members' ? { types: ['array'], items: string() } : string();
  }
}
for (const [type, fields] of Object.entries(HR_FIELDS)) {
  const entity = entities[type];
  if (!entity) continue;
  for (const key of Object.keys(fields)) entity.shape.properties[key] ||= string();
}
const snake = s => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9_]/g, '_');
const shorten = s => s.length <= 60 ? s : s.slice(0, 49) + '_' + createHash('sha256').update(s).digest('hex').slice(0, 10);
const names = { users: 'users', roles: 'roles', depts: 'departments', grants: 'resource_grants', document: 'documents', customer: 'customers', project: 'projects', employees: 'employees', attendance: 'attendance', leaves: 'leave_requests', attachments: 'attachments' };
const relationNames = { 'users.roleIds': 'user_roles', 'roles.policies': 'role_permissions', 'roles.policies.fields': 'role_permission_fields', 'roles.policies.actions': 'role_permission_actions', 'roles.policies.deptIds': 'role_permission_departments', 'grants.fields': 'resource_grant_fields', 'grants.actions': 'resource_grant_actions' };
const tables = [];
const defaultFile = entities.attachments.shape;
function fieldSchema(shape, path, column) {
  const types = (shape.types || ['string']).filter(t => t !== 'null');
  const formats = shape.formats || [];
  const name = path.split('.').at(-1);
  let kind = types.includes('boolean') ? 'boolean' : types.includes('number') ? 'number' : 'string';
  if (/^(baseSalary|bonus|deduction|socialInsurance|housingFund|netPay|tax|allowance|performanceBase|headcount|score|standardVersion)$/.test(name) && !types.includes('object')) kind = 'number';
  if (kind === 'string' && formats.length === 1 && ['date', 'iso', 'local-minute'].includes(formats[0])) kind = formats[0];
  const sql = kind === 'boolean' ? 'TINYINT(1)' : kind === 'number' ? 'DECIMAL(24,6)' : kind === 'date' ? 'DATE' : ['iso', 'local-minute'].includes(kind) ? 'DATETIME(3)' : /(?:^id$|Id$|^tenantId$|^username$|^status$|^code$|^type$|^category$|^employeeNo$)/.test(name) ? 'VARCHAR(191)' : /(?:amount|salary|bonus|deduction|netPay|socialInsurance|housingFund|tax)$/.test(name) && formats.every(f => f === 'text') && types.length === 1 ? 'TEXT' : 'TEXT';
  return { name, column, kind, sql: name === 'data' ? 'LONGTEXT' : sql === 'TEXT' && /^(name|realName|title|email|phone|passwordHash|employeeNo|mimeType)$/.test(name) ? 'VARCHAR(255)' : sql, ...(/Id$/.test(name) ? { emptyAsNull: true } : {}), ...(shape.types?.includes('null') ? { nullable: true } : {}), ...(shape.empty ? { empty: true } : {}) };
}
function build(shape, path, tableName, parent = null, collection = null) {
  const table = { name: relationNames[path] || shorten(tableName), path, ...(parent ? { parent, collection } : {}), fields: [], children: [] };
  if (collection === 'map') table.mapColumn = path.endsWith('.policies') ? 'resource_type' : path.endsWith('.fields') ? 'field_name' : path.endsWith('.answers') ? 'question_id' : 'item_key';
  tables.push(table);
  const properties = shape.properties || { value: shape };
  if (properties.data && properties.name && properties.size) properties.fileId ||= string();
  for (const [name, original] of Object.entries(properties)) {
    if (name === 'data' && properties.name && properties.size) continue;
    if (!parent && ['id', 'type'].includes(name)) continue;
    let s = original;
    if (s.types?.includes('array') && !s.items?.types?.length) s = { ...s, items: name === 'files' ? defaultFile : string() };
    const childPath = path + '.' + name;
    if (s.types?.includes('array') || s.types?.includes('object')) {
      const kind = s.dictionary ? 'map' : s.types.includes('array') ? 'array' : 'object';
      const item = kind === 'array' ? s.items : kind === 'map' ? s.properties['*'] : s;
      const child = build(item, childPath, table.name + '_' + snake(name), table.name, kind);
      const relation = { name, table: child.name, kind, ...(s.serialized ? { serialized: true } : {}), ...(s.types.includes('null') ? { nullable: true } : {}) };
      if (s.serialized && s.types.includes('string')) {
        relation.textColumn = snake(name) + '_legacy_text';
        table.fields.push({ name: null, column: relation.textColumn, kind: 'string', sql: 'TEXT' });
      }
      table.children.push(relation);
    } else {
      const field = fieldSchema(s, childPath, snake(name));
      if (name === 'value' && /(?:Ids|\.actions|\.answers|\.roles)$/.test(path)) {
        field.column = path.endsWith('roleIds') ? 'role_id' : path.endsWith('deptIds') ? 'department_id' : path.endsWith('actions') ? 'action_name' : path.endsWith('answers') ? 'answer_text' : 'item_id';
        if (field.column !== 'answer_text') field.sql = 'VARCHAR(191)';
      }
      if (name === 'value' && path === 'users.roleIds') field.sql = 'VARCHAR(191)';
      table.fields.push(field);
    }
  }
  return table;
}
const roots = [];
for (const [key, entity] of Object.entries(entities)) {
  const table = build(entity.shape, key, names[key] || key);
  roots.push({ key, source: entity.source, table: table.name, ...(entity.shape.properties.type ? { type: ['resources', 'hr_records'].includes(entity.source) ? key : { employees: 'oa_employee', attendance: 'oa_attendance', leaves: 'oa_leave' }[key] } : {}) });
}
const seen = new Set();
for (const t of tables) { if (seen.has(t.name)) throw new Error('Duplicate table '+t.name); seen.add(t.name); }
const schema = { version: 1, roots, tables };
schema.fingerprint = createHash('sha256').update(JSON.stringify(schema)).digest('hex');
writeFileSync('apps/rbac-server/relational/schema.json', JSON.stringify(schema, null, 2) + '\n');
console.log(`${roots.length} entities; ${tables.length} explicit relational tables`);
