import {BUSINESS_MODULES,BUSINESS_FIELDS} from './business-model.mjs';
import {DELIVERY_KEYS} from './delivery-rules.mjs';
export function migrateDelivery(store){
 if(store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get('delivery-v1'))return;
 store.transaction(()=>{
  for(const role of store.load().roles){
   // Extend only built-in business roles; custom roles must explicitly opt in.
   if(!['staff','manager'].includes(role.code||role.id))continue;
   const policies=structuredClone(role.policies);
   for(const m of BUSINESS_MODULES.filter(m=>m.area==='delivery')){
    if(!policies[m.type]&&DELIVERY_KEYS.includes(m.key)&&policies.biz_deliverytasks)policies[m.type]={...structuredClone(policies.biz_deliverytasks),fields:{}};
    const p=policies[m.type];if(!p)continue;
    for(const [key]of Object.entries(BUSINESS_FIELDS[m.type]))if(!Object.hasOwn(p.fields,key)){
     const source=policies.biz_deliverytasks?.fields?.[key]||p.fields.notes||policies.biz_deliverytasks?.fields?.notes||{read:'hidden',write:false};
     const field=m.fields.find(f=>f.key===key);
     p.fields[key]={read:source.read,write:!!field&&!field.readonly&&source.read==='full'&&source.write};
    }
   }
   store.put('roles',{...role,policies});
  }
  store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run('delivery-v1');
 });
}
