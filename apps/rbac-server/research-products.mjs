import modules from '../web-ele/src/views/business/modules.json' with {type:'json'};

export function inferredProducts(state,row,seen=new Set(),project=r=>r) {
 if(!row || seen.has(row.id))return [];
 seen=new Set(seen).add(row.id);
 if(row.productId && row.productId!=='***')return [row.productId];
 const module=modules.find(m=>m.type===row.type);
 const fields=module?.fields.filter(f=>['relation','relations'].includes(f.kind) && !['productId','environmentId','improvementId','dependsOnId','deploymentId','defectIds'].includes(f.key))||[];
 return [...new Set(fields.flatMap(f=>(Array.isArray(row[f.key])?row[f.key]:[row[f.key]]).flatMap(id=>{const raw=state.hr_records.find(r=>r.id===id&&r.tenantId===row.tenantId);const visible=raw&&project(raw);return inferredProducts(state,visible&&{...visible,tenantId:row.tenantId},seen,project);})))];
}

export function migrateResearchProducts(store) {
 const marker='research-product-scope-v2';
 if(store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get(marker))return;
 store.transaction(()=>{
  const state=store.load();
  for(const row of state.hr_records.filter(r=>modules.some(m=>m.type===r.type&&m.area==='research')&&!r.productId)){
   const products=[...new Set([...inferredProducts(state,row),...(row.type==='biz_improvements'?state.hr_records.filter(r=>r.tenantId===row.tenantId&&r.type==='biz_incidents'&&r.improvementId===row.id).flatMap(r=>inferredProducts(state,r)):[])])];
   if(products.length===1){row.productId=products[0];store.put('hr_records',row);}
  }
  for(const role of state.roles){
   const policies=structuredClone(role.policies||{});let changed=false;
   for(const module of modules.filter(m=>m.area==='research')){
    const policy=policies[module.type];if(!policy)continue;
    if(!policy.fields.productId){
     const source=policy.fields.requirementId||policy.fields.taskId||policy.fields.releaseId||policy.fields.name;
     policy.fields.productId=structuredClone(source||{read:'hidden',write:false});changed=true;
    }
    if(policy.actions?.includes('create')&&policy.actions.includes('update')&&!policy.actions.includes('delete')&&!['published','finance_source','assigned_review'].includes(policy.scope)){
     policy.actions.push('delete');changed=true;
    }
   }
   if(changed)store.put('roles',{...role,policies});
  }
  store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run(marker);
 });
}

export function validateResearchProduct(state,row,module) {
 if(module.area!=='research'||!row.productId)return;
 const previous=state.hr_records.find(r=>r.id===row.id);
 if(previous&&previous.productId!==row.productId&&state.hr_records.some(other=>other.tenantId===row.tenantId&&other.productId&&other.productId!==row.productId&&modules.find(m=>m.type===other.type)?.fields.some(f=>['relation','relations'].includes(f.kind)&&f.target===module.key&&(Array.isArray(other[f.key])?other[f.key].includes(row.id):other[f.key]===row.id))))throw Object.assign(new Error('已有其他产品的业务记录引用，不能变更所属产品'),{status:409});
 for(const field of module.fields.filter(f=>['relation','relations'].includes(f.kind)&&f.key!=='productId')){
  for(const id of Array.isArray(row[field.key])?row[field.key]:[row[field.key]]){
   if(!id)continue;
   const target=state.hr_records.find(r=>r.id===id&&r.tenantId===row.tenantId);
   const products=inferredProducts(state,target);
   if(products.length&&!products.includes(row.productId))throw Object.assign(new Error(`${field.label}必须属于当前产品`),{status:400});
  }
 }
}

export function researchReferenceExists(state,row) {
 return state.hr_records.some(other=>other.id!==row.id&&other.tenantId===row.tenantId&&modules.find(m=>m.type===other.type)?.fields.some(f=>['relation','relations'].includes(f.kind)&&f.target===modules.find(m=>m.type===row.type)?.key&&(Array.isArray(other[f.key])?other[f.key].includes(row.id):other[f.key]===row.id)));
}
