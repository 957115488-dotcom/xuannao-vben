import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {databaseConfig} from '../../apps/rbac-server/database-config.mjs';
import {MysqlDatabase} from '../../apps/rbac-server/mysql/database.mjs';
import {schema,quote} from '../../apps/rbac-server/relational/store.mjs';
import {referenceDefinitions} from '../../apps/rbac-server/relational/foreign-keys.mjs';
import comments from '../../apps/rbac-server/relational/table-comments.json' with {type:'json'};
const delta=JSON.parse(readFileSync(new URL('../../apps/rbac-server/relational/product-v5.json',import.meta.url)));
const comparisonDelta=JSON.parse(readFileSync(new URL('../../apps/rbac-server/relational/comparison-v6.json',import.meta.url)));
const researchDelta=JSON.parse(readFileSync(new URL('../../apps/rbac-server/relational/research-v7.json',import.meta.url)));
const deliveryDelta=JSON.parse(readFileSync(new URL('../../apps/rbac-server/relational/delivery-v8.json',import.meta.url)));
const laterDeltas=[comparisonDelta,researchDelta,deliveryDelta];
const targetTables=schema.tables.filter(t=>!laterDeltas.some(d=>d.tables.some(a=>a.name===t.name))).map(t=>({...t,fields:t.fields.filter(f=>!laterDeltas.some(d=>d.columns.some(a=>a.table===t.name&&a.name===f.name)))}));
const database=process.argv[2];
if(!/^vben_admin(?:_relational_stage\d+)?$/.test(database||''))throw Error('Specify vben_admin or an isolated relational stage database');
const db=new MysqlDatabase({...databaseConfig().mysql,database});
try {
 const installed=db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get();
 if(installed.version===delta.toVersion&&installed.fingerprint===delta.toFingerprint){console.log('Product schema already current');process.exitCode=0;}
 else {
  if(installed.version!==delta.fromVersion||installed.fingerprint!==delta.fromFingerprint)throw Error('Unexpected schema fingerprint; no changes applied');
  const lock=db.prepare('SELECT GET_LOCK(?,10) AS acquired').get(`product-schema:${database}`);if(Number(lock.acquired)!==1)throw Error('Schema migration is busy');
  const existing=db.prepare('SELECT TABLE_NAME AS t,COLUMN_NAME AS c,DATA_TYPE AS kind FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=?').all(database);
  const before=Object.fromEntries(targetTables.filter(t=>!delta.tables.some(n=>n.name===t.name)).map(t=>[t.name,Number(db.prepare(`SELECT COUNT(*) AS n FROM ${quote(t.name)}`).get().n)]));
  // DDL is additive and resumable. A partial run keeps the v4 fingerprint until
  // all expected columns/tables and old row counts have been verified.
  for(const f of delta.columns)if(!existing.some(e=>e.t===f.table&&e.c===f.column))db.exec(`ALTER TABLE ${quote(f.table)} ADD COLUMN ${quote(f.column)} ${f.sql} NULL`);
  for(const t of delta.tables) {
   const fields=t.parent?['row_key BIGINT UNSIGNED NOT NULL PRIMARY KEY','parent_key BIGINT UNSIGNED NOT NULL','sort_order INT UNSIGNED NOT NULL']:['id BIGINT UNSIGNED NOT NULL PRIMARY KEY'];
   fields.push(`CHECK (${t.parent?'row_key':'id'} BETWEEN 10000000000000000 AND 9223372036854775807)`,...t.fields.map(f=>`${quote(f.column)} ${f.sql} NULL`));
   if(t.parent)fields.push('UNIQUE KEY (parent_key,sort_order)',`FOREIGN KEY (parent_key) REFERENCES ${quote(t.parent)} (id) ON DELETE CASCADE`);
   else fields.push('UNIQUE KEY (tenant_id,id)','KEY (owner_id)','KEY (dept_id)','KEY (status)');
   db.exec(`CREATE TABLE IF NOT EXISTS ${quote(t.name)} (${fields.join(',')}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='${comments[t.name].replaceAll("'","''")}'`);
  }
  for(const ref of referenceDefinitions().filter(r=>delta.tables.some(t=>t.name===r.table&&!t.parent)||delta.columns.some(c=>c.table===r.table&&c.column===r.column))) {
   const name='crm_fk_'+createHash('sha256').update(JSON.stringify(ref)).digest('hex').slice(0,20);
   if(db.prepare('SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? AND CONSTRAINT_NAME=?').get(database,name))continue;
   db.exec(`ALTER TABLE ${quote(ref.table)} ADD CONSTRAINT ${quote(name)} FOREIGN KEY (${ref.tenant?'tenant_id,':''}${quote(ref.column)}) REFERENCES ${quote(ref.target)} (${ref.tenant?'tenant_id,':''}id)`);
  }
  for(const [table,count] of Object.entries(before))if(Number(db.prepare(`SELECT COUNT(*) AS n FROM ${quote(table)}`).get().n)!==count)throw Error(`Concurrent data changes during migration: ${table}`);
  const columns=db.prepare('SELECT TABLE_NAME AS t,COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=?').all(database);
  for(const table of targetTables)for(const f of table.fields)if(!columns.some(c=>c.t===table.name&&c.c===f.column))throw Error(`Missing ${table.name}.${f.column}`);
  db.prepare('UPDATE relational_schema SET version=?,fingerprint=? WHERE singleton_key=1').run(delta.toVersion,delta.toFingerprint);
  db.prepare('UPDATE storage_revision SET revision=revision+1 WHERE singleton_key=1').run();
  db.prepare('SELECT RELEASE_LOCK(?)').get(`product-schema:${database}`);
  console.log(`Product v5 installed in ${database}; existing row counts preserved across ${Object.keys(before).length} tables`);
 }
} finally {db.close();}
