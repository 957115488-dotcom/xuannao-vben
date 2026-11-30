import {test} from 'node:test';
import assert from 'node:assert/strict';
import schema from '../relational/schema.json' with {type:'json'};
import modules from '../../web-ele/src/views/business/modules.json' with {type:'json'};
import {FINANCE_DEFINITIONS} from '../finance-model.mjs';

const keys = table => new Set([...table.fields.map(f=>f.name),...table.children.map(c=>c.name)]);
test('every editable business form field has relational storage',()=>{
 for(const module of modules){const table=schema.tables.find(t=>t.path===module.type);assert(table,module.type);const stored=keys(table);for(const field of module.fields.filter(f=>!f.readonly))assert(stored.has(field.key),`${module.type}.${field.key}`);}
});
test('finance masters and documents persist idempotency and complete action histories',()=>{
 for(const def of Object.values(FINANCE_DEFINITIONS)){
  const table=schema.tables.find(t=>t.path===def.type);assert(table,def.type);const stored=keys(table);
  for(const field of [...def.fields.map(f=>f.key),'requestId','requestHash','updatedAt','history','notesLog'])assert(stored.has(field),`${def.type}.${field}`);
 }
});
