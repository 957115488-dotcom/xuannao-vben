import { stableId } from './snowflake.mjs';
// Original resources remain intact for audit and permission resolution.
export function migrateOfficeDocuments(store) {
  const migration='office-document-history-v1';
  if(store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get(migration))return;
  store.transaction(()=>{
    const state=store.load(),now=new Date().toISOString();
    for(const old of state.resources.filter(r=>r.type==='document')) {
      const id = stableId(store, `legacy-document:${old.id}`);
      if(state.hr_records.some(r=>r.id===id))continue;
      store.put('hr_records',{id,type:'biz_officedocuments',tenantId:old.tenantId,ownerId:old.ownerId,deptId:old.deptId,name:old.name,notes:old.notes||'',code:`HIS-${old.id}`,category:'历史档案',edition:'历史导入',startDate:'',endDate:'',status:'archived',files:[],version:1,legacyResourceId:old.id,createdAt:now,updatedAt:now,history:[{at:now,actor:'系统迁移',action:'历史文档归档',note:'保留原台账及访问权限；原台账未保存文件内容。'}]});
    }
    store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run(migration);
  });
}
