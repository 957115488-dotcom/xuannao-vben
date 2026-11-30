import {databaseConfig} from '../../apps/rbac-server/database-config.mjs';
import {MysqlDatabase} from '../../apps/rbac-server/mysql/database.mjs';
import delta from '../../apps/rbac-server/relational/finance-v12.json' with {type:'json'};
const config=databaseConfig(),db=new MysqlDatabase(config.mysql),lock='finance-schema:'+config.mysql.database;
const q=name=>'`'+name.replaceAll('`','``')+'`';
try{
 if(Number(db.prepare('SELECT GET_LOCK(?,10) AS acquired').get(lock).acquired)!==1)throw Error('Migration is busy');
 const installed=db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get();
 if(installed.version===delta.toVersion&&installed.fingerprint===delta.toFingerprint){console.log('Finance schema already installed');}
 else{
  if(installed.version!==delta.fromVersion||installed.fingerprint!==delta.fromFingerprint)throw Error('Unexpected schema version; refusing migration');
  for(const {table,field} of delta.fields){const existing=db.prepare('SELECT COLUMN_TYPE AS kind FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?').get(config.mysql.database,table,field.column);if(!existing)db.exec(`ALTER TABLE ${q(table)} ADD COLUMN ${q(field.column)} ${field.sql} NULL`);}
  for(const table of delta.tables)db.exec(`CREATE TABLE IF NOT EXISTS ${q(table.name)} (
   row_key BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK(row_key BETWEEN 10000000000000000 AND 9223372036854775807),
   parent_key BIGINT UNSIGNED NOT NULL,sort_order INT UNSIGNED NOT NULL,
   ${table.fields.map(f=>q(f.column)+' '+f.sql+' NULL').join(',')},
   UNIQUE KEY(parent_key,sort_order),FOREIGN KEY(parent_key) REFERENCES ${q(table.parent)}(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin`);
  db.exec('START TRANSACTION');try{db.prepare('UPDATE relational_schema SET version=?,fingerprint=? WHERE singleton_key=1').run(delta.toVersion,delta.toFingerprint);db.exec('UPDATE storage_revision SET revision=revision+1 WHERE singleton_key=1');db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  console.log('Finance v12 installed: additive columns and history tables; existing records retained.');
 }
}finally{try{db.prepare('SELECT RELEASE_LOCK(?)').get(lock);}finally{db.close();}}
