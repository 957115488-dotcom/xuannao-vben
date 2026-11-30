import {databaseConfig} from '../../apps/rbac-server/database-config.mjs';
import {MysqlDatabase} from '../../apps/rbac-server/mysql/database.mjs';
import delta from '../../apps/rbac-server/relational/research-products-v11.json' with {type:'json'};
const config=databaseConfig(),db=new MysqlDatabase(config.mysql),lock='research-products:'+config.mysql.database;
try {
 if(Number(db.prepare('SELECT GET_LOCK(?,10) AS acquired').get(lock).acquired)!==1)throw Error('Migration busy');
 const current=db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get();
 if(current.version===delta.toVersion&&current.fingerprint===delta.toFingerprint)console.log('Product references already installed');
 else {
  if(current.version!==delta.fromVersion||current.fingerprint!==delta.fromFingerprint)throw Error('Unexpected schema version');
  for(const f of delta.columns){
   if(!/^biz_[a-z]+$/.test(f.table))throw Error('Invalid table');
   const column=db.prepare('SELECT COLUMN_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?').get(config.mysql.database,f.table,f.column);
   if(column&&column.type.toLowerCase()!=='bigint unsigned')throw Error('Unexpected column type');
   if(!column)db.exec(`ALTER TABLE ${f.table} ADD COLUMN product_id BIGINT UNSIGNED NULL, ADD INDEX(product_id), ADD FOREIGN KEY(product_id) REFERENCES biz_productportfolio(id) ON DELETE RESTRICT`);
  }
  db.prepare('UPDATE relational_schema SET version=?,fingerprint=? WHERE singleton_key=1').run(delta.toVersion,delta.toFingerprint);
  db.exec('UPDATE storage_revision SET revision=revision+1 WHERE singleton_key=1');
  console.log('Installed additive product references; existing records preserved');
 }
}finally{try{db.prepare('SELECT RELEASE_LOCK(?)').get(lock);}finally{db.close();}}
