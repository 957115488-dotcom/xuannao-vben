// Development-only inventory. Records shapes, never field values or credentials.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
export const shapes = {};
const serialized = new Set(['participants', 'indicators', 'ratingRules', 'legacySnapshot', 'materials', 'resultMaterials', 'history', 'audienceIds']);
export function observe(shape, value, path = '') {
  shape.types ||= [];
  if (serialized.has(path.split('.').at(-1)) && typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object') { shape.serialized = true; value = parsed; }
    } catch { /* Legacy free text is reported as a distinct shape. */ }
  }
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (type === 'undefined') return;
  if (!shape.types.includes(type)) shape.types.push(type);
  if (type === 'object') {
    shape.properties ||= {};
    const dictionary = /(?:^roles\.policies|\.fields|training_attempt\.answers|training_attempt\.manualScores)$/.test(path);
    if (dictionary) shape.dictionary = true;
    for (const [key, child] of Object.entries(value)) observe(shape.properties[dictionary ? '*' : key] ||= {}, child, path + '.' + (dictionary ? '*' : key));
  } else if (type === 'array') {
    shape.items ||= {};
    for (const child of value) observe(shape.items, child, path + '[]');
  } else if (type === 'string') {
    shape.maxLength = Math.max(shape.maxLength || 0, value.length);
    if (value === '') shape.empty = true;
    else {
      shape.formats ||= [];
      const format = /^\d{4}-\d\d-\d\d$/.test(value) ? 'date' : /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ? 'iso' : /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ? 'local-minute' : 'text';
      if (!shape.formats.includes(format)) shape.formats.push(format);
    }
  } else if (type === 'number' && !Number.isInteger(value)) shape.fractional = true;
}
export function capture(table, doc) {
  if (!doc || typeof doc !== 'object') return;
  const key = ['resources', 'hr_records'].includes(table) ? doc.type : table;
  if (!key) return;
  const entry = shapes[key] ||= { source: table, shape: {} };
  observe(entry.shape, doc, key);
}
export function saveProfile(name) {
  const directory = resolve('.rbac-runtime/relational-profile');
  mkdirSync(directory, { recursive: true });
  writeFileSync(resolve(directory, name + '.json'), JSON.stringify(shapes, null, 2));
}
