import { BUSINESS_MODULES, BUSINESS_FIELDS } from './business-model.mjs';

export function migrateExecution(store) {
  if (store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('execution-v1')) return;
  store.transaction(() => {
    for (const role of store.load().roles.filter(r => ['staff','manager'].includes(r.id))) {
      const policies = structuredClone(role.policies);
      for (const module of BUSINESS_MODULES.filter(m => ['sales','research','delivery'].includes(m.area))) {
        if (!policies[module.type] && module.key === 'deliverytasks' && policies.biz_milestones) policies[module.type] = { ...structuredClone(policies.biz_milestones), fields: {} };
        const policy = policies[module.type];
        if (!policy) continue;
        const template = module.key === 'deliverytasks' ? policies.biz_milestones?.fields : policy.fields;
        for (const key of Object.keys(BUSINESS_FIELDS[module.type])) {
          if (policy.fields[key]) continue;
          const source = template?.[key] || template?.notes || { read: 'hidden', write: false };
          const field = module.fields.find(f => f.key === key);
          policy.fields[key] = { read: source.read, write: !!field && !field.readonly && source.read === 'full' && source.write };
        }
      }
      store.put('roles', { ...role, policies });
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('execution-v1');
  });
}
