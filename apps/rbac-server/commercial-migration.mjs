import resourceFields from '../web-ele/src/api/resource-fields.json' with { type: 'json' };
import { BUSINESS_MODULES } from './business-model.mjs';

// Extend only built-in templates using their existing field restrictions. Never
// overwrite an explicit field decision or grant a custom role new permissions.
export function migrateCommercial(store) {
  if (store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('commercial-v1')) return;
  store.transaction(() => {
    for (const role of store.load().roles.filter(r => ['staff', 'manager'].includes(r.id))) {
      const policies = structuredClone(role.policies);
      for (const [type, labels] of Object.entries(resourceFields)) {
        const policy = policies[type];
        if (!policy) continue;
        for (const key of Object.keys(labels)) {
          if (policy.fields[key]) continue;
          const source = key === 'projectManagerId' ? policy.fields.ownerId : policy.fields.name;
          policy.fields[key] = key === 'contacts'
            ? { read: ['phone','email'].every(f => policy.fields[f]?.read === 'full') ? 'full' : 'hidden', write: ['phone','email'].every(f => policy.fields[f]?.read === 'full' && policy.fields[f]?.write) }
            : structuredClone(source || { read: 'hidden', write: false });
        }
      }
      for (const key of ['opportunities', 'contracts']) {
        const module = BUSINESS_MODULES.find(m => m.key === key);
        const policy = policies[module.type];
        if (!policy) continue;
        for (const field of module.fields) {
          if (policy.fields[field.key]) continue;
          const source = policy.fields.notes || { read: 'hidden', write: false };
          policy.fields[field.key] = { read: source.read, write: !field.readonly && source.read === 'full' && source.write };
        }
      }
      store.put('roles', { ...role, policies });
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('commercial-v1');
  });
}
