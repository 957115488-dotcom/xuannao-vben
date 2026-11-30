import { BUSINESS_MODULES, BUSINESS_FIELDS } from './business-model.mjs';
export function migrateQuality(store) {
  if (store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('quality-v1')) return;
  store.transaction(() => {
    for (const role of store.load().roles.filter(r=>['staff','manager'].includes(r.id))) {
      const policies = structuredClone(role.policies);
      for (const module of BUSINESS_MODULES.filter(m=>['testcases','testruns','defects','releases','acceptances','changes'].includes(m.key))) {
        const sourceType = {testcases:'biz_requirements',testruns:'biz_tasks'}[module.key];
        const source = policies[sourceType];
        if (!policies[module.type] && source) policies[module.type] = {...structuredClone(source),fields:{}};
        const policy = policies[module.type]; if (!policy) continue;
        for (const key of Object.keys(BUSINESS_FIELDS[module.type])) {
          if (policy.fields[key]) continue;
          const permission = source?.fields?.[key] || source?.fields?.notes || policy.fields.notes || {read:'hidden',write:false};
          const field = module.fields.find(f=>f.key===key);
          policy.fields[key] = {read:permission.read,write:!!field && !field.readonly && permission.read==='full' && permission.write};
        }
      }
      store.put('roles',{...role,policies});
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('quality-v1');
  });
}
