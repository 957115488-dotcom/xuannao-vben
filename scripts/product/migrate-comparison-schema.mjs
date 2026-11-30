import delta from '../../apps/rbac-server/relational/comparison-v6.json' with {type:'json'};
import {databaseConfig} from '../../apps/rbac-server/database-config.mjs';
import {MysqlDatabase} from '../../apps/rbac-server/mysql/database.mjs';
const database=process.argv[2];
if(!/^vben_admin(?:_relational_stage\d+)?$/.test(database||''))throw Error('Specify vben_admin or an isolated stage database');
const db=new MysqlDatabase({...databaseConfig().mysql,database});
const lock=`comparison-schema:${database}`;
try {
 const current=db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get();
 if(current.version===delta.toVersion&&current.fingerprint===delta.toFingerprint){console.log('Comparison schema already current');}
 else {
  if(current.version!==delta.fromVersion||current.fingerprint!==delta.fromFingerprint)throw Error('Unexpected schema; no changes applied');
  if(Number(db.prepare('SELECT GET_LOCK(?,10) AS acquired').get(lock).acquired)!==1)throw Error('Migration busy');
  const before=Number(db.prepare('SELECT COUNT(*) AS n FROM biz_competitoranalyses').get().n);
  for(const f of delta.columns){
   const existing=db.prepare('SELECT COLUMN_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?').get(database,f.table,f.column);
   if(existing&&existing.type.toLowerCase()!==f.sql.toLowerCase())throw Error('Unexpected column type');
   if(!existing)db.exec(`ALTER TABLE biz_competitoranalyses ADD COLUMN ${f.column} ${f.sql} NULL`);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS biz_competitoranalyses_comparison_rows (
   row_key BIGINT UNSIGNED NOT NULL PRIMARY KEY,
   parent_key BIGINT UNSIGNED NOT NULL,sort_order INT UNSIGNED NOT NULL,
   CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
   dimension VARCHAR(80) NULL,ours TEXT NULL,theirs TEXT NULL,our_evidence TEXT NULL,their_evidence TEXT NULL,
   UNIQUE KEY (parent_key,sort_order),FOREIGN KEY (parent_key) REFERENCES biz_competitoranalyses(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='竞品分析逐项产品对比'`);
  for(const f of delta.tables[0].fields)if(!db.prepare('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?').get(database,delta.tables[0].name,f.column))throw Error('Incomplete comparison table');
  if(Number(db.prepare('SELECT COUNT(*) AS n FROM biz_competitoranalyses').get().n)!==before)throw Error('Concurrent writes during migration');
  db.prepare('UPDATE relational_schema SET version=?,fingerprint=? WHERE singleton_key=1').run(delta.toVersion,delta.toFingerprint);
  db.prepare('UPDATE storage_revision SET revision=revision+1 WHERE singleton_key=1').run();
  console.log(`Comparison v6 installed in ${database}; ${before} existing analyses preserved`);
 }
} finally {db.prepare('SELECT RELEASE_LOCK(?)').get(lock);db.close();}
