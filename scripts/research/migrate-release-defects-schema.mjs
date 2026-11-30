import {databaseConfig} from '../../apps/rbac-server/database-config.mjs';
import {MysqlDatabase} from '../../apps/rbac-server/mysql/database.mjs';
import {nextId,isSnowflake} from '../../apps/rbac-server/snowflake.mjs';
import delta from '../../apps/rbac-server/relational/release-defects-v10.json' with {type:'json'};
const config=databaseConfig(),db=new MysqlDatabase(config.mysql),lock='release-defects:'+config.mysql.database;
try{
 if(Number(db.prepare('SELECT GET_LOCK(?,10) AS acquired').get(lock).acquired)!==1)throw Error('Migration is busy');
 const installed=db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get();
 if(installed.version===delta.toVersion&&installed.fingerprint===delta.toFingerprint)console.log('Release defect relationships already installed');
 else{
  if(installed.version!==delta.fromVersion||installed.fingerprint!==delta.fromFingerprint)throw Error('Unexpected schema version');
  const historical=db.prepare("SELECT id,tenant_id,defect_ids FROM biz_releases WHERE defect_ids IS NOT NULL AND defect_ids<>''").all().map(row=>{
   let values;try{values=JSON.parse(row.defect_ids);}catch{values=row.defect_ids.split(',').map(v=>v.trim());}
   if(!Array.isArray(values)||values.some(v=>typeof v!=='string'||!isSnowflake(v)))throw Error('Historical defect list requires review: '+row.id);
   for(const id of values)if(!db.prepare('SELECT id FROM biz_defects WHERE id=? AND tenant_id=?').get(id,row.tenant_id))throw Error('Unresolved historical defect reference: '+row.id);
   return {...row,values:[...new Set(values)]};
  });
  db.exec(`CREATE TABLE IF NOT EXISTS biz_releases_defect_ids (
   row_key BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK(row_key BETWEEN 10000000000000000 AND 9223372036854775807),
   parent_key BIGINT UNSIGNED NOT NULL,sort_order INT UNSIGNED NOT NULL,item_id BIGINT UNSIGNED NULL,
   UNIQUE KEY(parent_key,sort_order),FOREIGN KEY(parent_key) REFERENCES biz_releases(id) ON DELETE CASCADE,
   CONSTRAINT fk_release_defect_item FOREIGN KEY(item_id) REFERENCES biz_defects(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='版本发布关联缺陷明细'`);
  db.exec('START TRANSACTION');
  try{
   for(const row of historical){db.prepare('DELETE FROM biz_releases_defect_ids WHERE parent_key=?').run(row.id);row.values.forEach((id,i)=>db.prepare('INSERT INTO biz_releases_defect_ids(row_key,parent_key,sort_order,item_id) VALUES(?,?,?,?)').run(nextId(),row.id,i,id));}
   db.prepare('UPDATE relational_schema SET version=?,fingerprint=? WHERE singleton_key=1').run(delta.toVersion,delta.toFingerprint);
   db.exec('UPDATE storage_revision SET revision=revision+1 WHERE singleton_key=1');db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  console.log('Release defect list migrated to relational rows; original legacy text retained.');
 }
}finally{try{db.prepare('SELECT RELEASE_LOCK(?)').get(lock);}finally{db.close();}}
