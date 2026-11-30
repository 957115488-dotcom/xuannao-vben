import {databaseConfig} from '../../apps/rbac-server/database-config.mjs';
import {MysqlDatabase} from '../../apps/rbac-server/mysql/database.mjs';
import delta from '../../apps/rbac-server/relational/delivery-hours-v9.json' with {type:'json'};
const config=databaseConfig(),db=new MysqlDatabase(config.mysql);
try{
 if(Number(db.prepare('SELECT GET_LOCK(?,10) AS acquired').get('delivery-schema:'+config.mysql.database).acquired)!==1)throw Error('Migration is busy');
 const installed=db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get();
 if(installed.version===9&&installed.fingerprint===delta.toFingerprint)console.log('Delivery hours schema already installed');
 else{
  if(installed.version!==8||installed.fingerprint!==delta.fromFingerprint)throw Error('Unexpected schema version');
  for(const column of ['estimated_hours','actual_hours']){
   const invalid=db.prepare(`SELECT id FROM biz_deliverytasks WHERE ${column} IS NOT NULL AND ${column} <> '' AND ${column} NOT REGEXP ? LIMIT 1`).get('^[0-9]+([.][0-9]{1,6})?$');
   if(invalid)throw Error('Non-numeric historical hours require review: '+invalid.id);
  }
  for(const column of ['estimated_hours','actual_hours']){
   const type=db.prepare('SELECT DATA_TYPE AS kind FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?').get(config.mysql.database,'biz_deliverytasks',column)?.kind;
   if(!['decimal','double','float','int','bigint'].includes(type))db.exec(`UPDATE biz_deliverytasks SET ${column}=NULL WHERE ${column}=''`);
   db.exec(`ALTER TABLE biz_deliverytasks MODIFY COLUMN ${column} DECIMAL(24,6) NULL`);
  }
  db.prepare('UPDATE relational_schema SET version=?,fingerprint=? WHERE singleton_key=1').run(9,delta.toFingerprint);
  db.exec('UPDATE storage_revision SET revision=revision+1 WHERE singleton_key=1');
  console.log('Delivery numeric hours migration complete');
 }
}finally{try{db.prepare('SELECT RELEASE_LOCK(?)').get('delivery-schema:'+config.mysql.database);}finally{db.close();}}
