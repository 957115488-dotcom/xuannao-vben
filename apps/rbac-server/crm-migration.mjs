import { BUSINESS_MODULES, BUSINESS_FIELDS } from './business-model.mjs';
import resourceFields from '../web-ele/src/api/resource-fields.json' with {type:'json'};
export function migrateCrm(store) {
  if(store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('crm-v3')) return;
  store.transaction(()=>{
    for(const role of store.load().roles.filter(r=>['staff','manager'].includes(r.code || r.id))) {
      const policies=structuredClone(role.policies);
      for(const key of ['leads','salesactivities','customercare','salestargets','opportunities']) {
        const module=BUSINESS_MODULES.find(m=>m.key===key);
        const template=policies[module.type] || policies.biz_opportunities;
        if(!template) continue;
        if(!policies[module.type]) policies[module.type]={...structuredClone(template),fields:{}};
        const policy=policies[module.type];
        for(const field of Object.keys(BUSINESS_FIELDS[module.type])) {
          if(policy.fields[field]) continue;
          const source=template.fields[field] || template.fields.notes || {read:'hidden',write:false};
          policy.fields[field]={read:source.read,write:source.read==='full' && !!source.write && module.fields.some(f=>f.key===field && !f.readonly)};
        }
      }
      if(policies.customer) for(const key of Object.keys(resourceFields.customer)) {
        if(!policies.customer.fields[key]) policies.customer.fields[key]=structuredClone(policies.customer.fields.name || {read:'hidden',write:false});
      }
      store.put('roles',{...role,policies});
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('crm-v3');
  });
}
