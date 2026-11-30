import { BUSINESS_MODULES, BUSINESS_FIELDS } from './business-model.mjs';
export function migrateReceivables(store) {
  if(!store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('customer-finance-v1'))store.transaction(()=>{
    for(const role of store.load().roles.filter(r=>['staff','manager'].includes(r.id))) {
      const policies=structuredClone(role.policies),policy=policies.customer;
      if(policy && !policy.fields.financePartnerId) {
        policy.fields.financePartnerId=structuredClone(policy.fields.name || {read:'hidden',write:false});
        store.put('roles',{...role,policies});
      }
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('customer-finance-v1');
  });
  if(store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('receivables-v1'))return;
  store.transaction(()=>{
    for(const role of store.load().roles.filter(r=>['staff','manager'].includes(r.id))) {
      const policies=structuredClone(role.policies);
      if(!policies.biz_contractamendments && policies.biz_contracts)policies.biz_contractamendments={...structuredClone(policies.biz_contracts),fields:{}};
      for(const key of ['contracts','collections','contractamendments']) {
        const module=BUSINESS_MODULES.find(m=>m.key===key),policy=policies[module.type];if(!policy)continue;
        const source=key==='contractamendments'?policies.biz_contracts:policy;
        for(const field of Object.keys(BUSINESS_FIELDS[module.type])) {
          if(policy.fields[field])continue;
          const template=source.fields[['paymentSummary','settlementSummary','amount','baseline'].includes(field)?'amount':'notes'] || {read:'hidden',write:false};
          const definition=module.fields.find(f=>f.key===field);
          policy.fields[field]={read:template.read,write:!!definition && !definition.readonly && template.read==='full' && template.write};
        }
      }
      store.put('roles',{...role,policies});
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('receivables-v1');
  });
}
