import {createHash} from 'node:crypto';
import {referenceDefinitions} from '../../apps/rbac-server/relational/foreign-keys.mjs';
import {databaseConfig} from '../../apps/rbac-server/database-config.mjs';
import {MysqlDatabase} from '../../apps/rbac-server/mysql/database.mjs';
import delta from '../../apps/rbac-server/relational/delivery-v8.json' with {type:'json'};
import comments from '../../apps/rbac-server/relational/table-comments.json' with {type:'json'};
const config=databaseConfig(),database=process.argv[2]||config.mysql.database;
if(database!==config.mysql.database&&!/^vben_admin_relational_stage\d+$/.test(database))throw Error('Unexpected database');
const db=new MysqlDatabase({...config.mysql,database}),q=s=>'`'+s.replaceAll('`','``')+'`';
try{
 const lock=db.prepare('SELECT GET_LOCK(?,10) AS acquired').get('delivery-schema:'+database);if(Number(lock.acquired)!==1)throw Error('Schema migration busy');
 const installed=db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get();
 if(installed.version===delta.toVersion&&installed.fingerprint===delta.toFingerprint)console.log('Delivery schema already installed');
 else {
 if(installed.version!==delta.fromVersion||installed.fingerprint!==delta.fromFingerprint)throw Error('Unexpected schema; stop before migration');
 const before=Object.fromEntries(['projects','biz_milestones','biz_deliverytasks','biz_risks','biz_changes'].map(t=>[t,Number(db.prepare('SELECT COUNT(*) AS n FROM '+q(t)).get().n)]));
 for(const f of delta.columns)if(!db.prepare('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?').get(database,f.table,f.column))db.exec(`ALTER TABLE ${q(f.table)} ADD COLUMN ${q(f.column)} ${f.sql} NULL`);
 for(const t of delta.tables){const fields=t.parent?['row_key BIGINT UNSIGNED NOT NULL PRIMARY KEY','parent_key BIGINT UNSIGNED NOT NULL','sort_order INT UNSIGNED NOT NULL']:['id BIGINT UNSIGNED NOT NULL PRIMARY KEY'];fields.push(`CHECK (${t.parent?'row_key':'id'} BETWEEN 10000000000000000 AND 9223372036854775807)`,...t.fields.map(f=>`${q(f.column)} ${f.sql} NULL`));if(t.parent)fields.push('UNIQUE KEY (parent_key,sort_order)',`FOREIGN KEY (parent_key) REFERENCES ${q(t.parent)} (id) ON DELETE CASCADE`);else fields.push('UNIQUE KEY (tenant_id,id)','KEY (owner_id)','KEY (dept_id)','KEY (status)');db.exec(`CREATE TABLE IF NOT EXISTS ${q(t.name)} (${fields.join(',')}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='${comments[t.name].replaceAll("'","''")}'`);}
 for(const t of delta.tables)for(const f of t.fields)if(!db.prepare('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?').get(database,t.name,f.column))throw Error('Missing migrated column');
 for(const ref of referenceDefinitions().filter(r=>delta.tables.some(t=>t.name===r.table&&!t.parent)||delta.columns.some(c=>c.table===r.table&&c.column===r.column))){const name='delivery_fk_'+createHash('sha256').update(JSON.stringify(ref)).digest('hex').slice(0,20);if(!db.prepare('SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? AND CONSTRAINT_NAME=?').get(database,name))db.exec(`ALTER TABLE ${q(ref.table)} ADD CONSTRAINT ${q(name)} FOREIGN KEY (${ref.tenant?'tenant_id,':''}${q(ref.column)}) REFERENCES ${q(ref.target)} (${ref.tenant?'tenant_id,':''}id)`);}
 for(const [t,n] of Object.entries(before))if(Number(db.prepare('SELECT COUNT(*) AS n FROM '+q(t)).get().n)!==n)throw Error('Concurrent writes during migration');
 db.prepare('UPDATE relational_schema SET version=?,fingerprint=? WHERE singleton_key=1').run(delta.toVersion,delta.toFingerprint);db.prepare('UPDATE storage_revision SET revision=revision+1 WHERE singleton_key=1').run();console.log('Delivery schema v8 installed; existing records preserved');
 }
}finally{try{db.prepare('SELECT RELEASE_LOCK(?)').get('delivery-schema:'+database);}finally{db.close();}}
