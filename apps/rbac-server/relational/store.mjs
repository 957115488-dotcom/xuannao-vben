import { nextId, isSnowflake } from '../snowflake.mjs';
import schema from './schema.json' with { type: 'json' };
import { normalizeAttachments } from './attachments.mjs';

export { schema };
export const quote = name => '`' + name.replaceAll('`', '``') + '`';
const definitions = new Map(schema.tables.map(t => [t.name, t]));
const sources = ['users', 'roles', 'depts', 'resources', 'grants', 'employees', 'attendance', 'leaves', 'hr_records', 'attachments'];
const rowKey = () => nextId();

function encode(field, value) {
  if (value === undefined || value === null || value === '' && (field.kind !== 'string' || field.emptyAsNull)) return null;
  if (field.kind === 'boolean') {
    if (typeof value !== 'boolean') throw new Error(`Expected boolean: ${field.name}`);
    return value ? 1 : 0;
  }
  if (field.kind === 'number') {
    const number = Number(value);
    if (!Number.isFinite(number)) throw new Error(`Expected finite number: ${field.name}`);
    return String(number);
  }
  if (typeof value !== 'string') throw new Error(`Expected string: ${field.name}`);
  if (field.kind === 'date' && !/^\d{4}-\d\d-\d\d$/.test(value)) throw new Error(`Expected date: ${field.name}`);
  if (field.kind === 'iso') {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) throw new Error(`Expected ISO timestamp: ${field.name}`);
    return value.replace('T', ' ').replace('Z', '');
  }
  if (field.kind === 'local-minute') {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) throw new Error(`Expected local timestamp: ${field.name}`);
    return value.replace('T', ' ') + ':00.000';
  }
  return value;
}
function decode(field, value) {
  if (value === null) return field.nullable ? null : field.empty && (field.kind !== 'string' || field.emptyAsNull) ? '' : undefined;
  if (field.kind === 'boolean') return Boolean(Number(value));
  if (field.kind === 'number') return Number(value);
  if (field.kind === 'iso') return String(value).replace(' ', 'T').padEnd(23, '0') + 'Z';
  if (field.kind === 'local-minute') return String(value).replace(' ', 'T').slice(0, 16);
  return value;
}

// An adapter preserves the existing HTTP contracts; persistence is fixed columns
// and owned relational rows. Unknown fields fail closed, never enter a JSON bag.
export function relationalStore(db, { initialize = false, materializeFiles = !initialize } = {}) {
  let transactionDepth = 0;
  let cachedRevision;
  let cached;
  const transaction = operation => {
    if (transactionDepth) return operation();
    db.exec('START TRANSACTION');
    transactionDepth++;
    cached = undefined;
    try {
      const result = operation();
      if (result?.then) throw new Error('Store transactions must be synchronous');
      db.exec('COMMIT');
      return result;
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    finally { transactionDepth--; cached = undefined; }
  };
  const changed = () => {
    db.prepare('UPDATE storage_revision SET revision=revision+1 WHERE singleton_key=1').run();
    cached = undefined;
  };
  const selectRoot = (source, doc) => {
    if (!sources.includes(source)) throw new Error('Invalid logical collection');
    const found = schema.roots.find(root => root.source === source && (!['resources', 'hr_records'].includes(source) || root.key === doc.type));
    if (!found) throw new Error(`No relational schema for ${source}/${doc.type}`);
    return found;
  };
  function insert(table, value, key, parentKey, ordinal, dictionaryKey) {
    const scalar = !value || typeof value !== 'object' || Array.isArray(value);
    const object = scalar ? { value } : value;
    const allowed = new Set([...table.fields.map(f => f.name), ...table.children.map(c => c.name), ...(!table.parent ? ['id', 'type'] : [])]);
    for (const name of Object.keys(object)) if (!allowed.has(name)) throw new Error(`Schema migration required: ${table.path}.${name}`);
    const columns = table.parent ? ['row_key', 'parent_key', 'sort_order', ...(table.collection === 'map' ? [table.mapColumn] : [])] : ['id'];
    const values = table.parent ? [key, parentKey, ordinal, ...(table.collection === 'map' ? [dictionaryKey] : [])] : [key];
    const relations = [];
    for (const child of table.children) {
      let raw = object[child.name];
      let text = null;
      if (child.serialized && typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch { text = raw; raw = undefined; }
      }
      if (child.textColumn) { columns.push(child.textColumn); values.push(text); }
      if (raw === null || raw === undefined) continue;
      const entries = child.kind === 'array' ? (Array.isArray(raw) ? raw.map((v, i) => [i, v]) : null)
        : child.kind === 'map' ? (typeof raw === 'object' && !Array.isArray(raw) ? Object.entries(raw) : null) : [[0, raw]];
      if (!entries) throw new Error(`Invalid relation ${table.path}.${child.name}`);
      relations.push({ child, entries });
    }
    for (const field of table.fields) {
      if (!field.name) continue;
      columns.push(field.column); values.push(encode(field, object[field.name]));
    }
    try {
      db.prepare(`INSERT INTO ${quote(table.name)} (${columns.map(quote).join(',')}) VALUES (${columns.map(() => '?').join(',')})${!table.parent ? ' ON DUPLICATE KEY UPDATE ' + columns.slice(1).map(c => `${quote(c)}=VALUES(${quote(c)})`).join(',') : ''}`).run(...values);
    } catch (error) { throw new Error(`Relational write failed in ${table.name}: ${error.message}`, { cause: error }); }
    for (const { child, entries } of relations) entries.forEach(([mapKey, item], index) => {
      insert(definitions.get(child.table), item, rowKey(key, child.name, mapKey), key, index, String(mapKey));
    });
  }
  function put(source, value) {
    value = normalizeAttachments(value, { write: materializeFiles });
    const root = selectRoot(source, value);
    if (!isSnowflake(value.id)) throw new Error('Entity primary key must be a Snowflake ID string');
    return transaction(() => {
      // Replace owned details atomically while keeping the entity key stable.
      for (const child of definitions.get(root.table).children)
        db.prepare(`DELETE FROM ${quote(child.table)} WHERE parent_key=?`).run(value.id);
      insert(definitions.get(root.table), value, value.id);
      changed();
    });
  }
  function loadSnapshot() {
    const revision = db.prepare('SELECT revision FROM storage_revision WHERE singleton_key=1').get()?.revision;
    if (cached && cachedRevision === revision) return structuredClone(cached);
    const data = new Map();
    for (const table of schema.tables) {
      const rows = db.prepare(`SELECT * FROM ${quote(table.name)}${table.parent ? ' ORDER BY sort_order' : ''}`).all();
      const grouped = new Map();
      for (const row of rows) { const parent = row.parent_key || ''; if (!grouped.has(parent)) grouped.set(parent, []); grouped.get(parent).push(row); }
      data.set(table.name, { rows, grouped });
    }
    function restore(table, row) {
      const result = {};
      if (!table.parent) result.id = row.id;
      for (const field of table.fields) {
        if (!field.name) continue;
        const value = decode(field, row[field.column]);
        if (value !== undefined) result[field.name] = value;
      }
      for (const child of table.children) {
        const rows = data.get(child.table).grouped.get(row.row_key || row.id) || [];
        if (child.textColumn && row[child.textColumn] !== null) { result[child.name] = row[child.textColumn]; continue; }
        let value = child.kind === 'array' ? rows.map(r => restore(definitions.get(child.table), r))
          : child.kind === 'map' ? Object.fromEntries(rows.map(r => [r[definitions.get(child.table).mapColumn], restore(definitions.get(child.table), r)]))
            : rows[0] ? restore(definitions.get(child.table), rows[0]) : child.nullable ? null : undefined;
        if (value !== undefined) result[child.name] = child.serialized ? JSON.stringify(value) : value;
      }
      if (table.parent && Object.keys(result).length === 1 && Object.hasOwn(result, 'value')) return result.value;
      return result;
    }
    const result = Object.fromEntries(sources.map(s => [s, []]));
    for (const root of schema.roots) for (const row of data.get(root.table).rows) {
      const value = restore(definitions.get(root.table), row);
      if (root.type) value.type = root.type;
      result[root.source].push(value);
    }
    cachedRevision = revision; cached = result;
    return structuredClone(result);
  }
  function load() {
    if (transactionDepth) return loadSnapshot();
    db.exec('START TRANSACTION READ ONLY');
    transactionDepth++;
    try { const result = loadSnapshot(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
    finally { transactionDepth--; }
  }
  const remove = (source, id) => transaction(() => {
    if (!sources.includes(source)) throw new Error('Invalid logical collection');
    for (const root of schema.roots.filter(r => r.source === source)) db.prepare(`DELETE FROM ${quote(root.table)} WHERE id=?`).run(id);
    changed();
  });
  const audit = (user, action, target, detail = '') => db.prepare('INSERT INTO audit(time,tenantId,actor,action,target,detail) VALUES (?,?,?,?,?,?)').run(new Date().toISOString(), user.tenantId, user.username, action, target, detail);
  if (!initialize) {
    const installed = db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get();
    if (installed?.version !== schema.version || installed.fingerprint !== schema.fingerprint) throw new Error('Relational schema migration required (version/fingerprint mismatch)');
  }
  const stableId = key => {
    const found = db.prepare('SELECT record_id FROM record_keys WHERE business_key=?').get(key);
    if (found) return found.record_id;
    const candidate = nextId();
    db.prepare('INSERT INTO record_keys(id,business_key,record_id) VALUES (?,?,?) ON DUPLICATE KEY UPDATE business_key=VALUES(business_key)').run(nextId(), key, candidate);
    return db.prepare('SELECT record_id FROM record_keys WHERE business_key=?').get(key).record_id;
  };
  return { db, load, put, remove, audit, transaction, stableId, storage: 'mysql', layout: 'relational', close: () => db.close() };
}
