import {databaseConfig} from '../../apps/rbac-server/database-config.mjs';
import {MysqlDatabase} from '../../apps/rbac-server/mysql/database.mjs';
import {spawnSync} from 'node:child_process';
import schema from '../../apps/rbac-server/relational/schema.json' with {type:'json'};
const config=databaseConfig();if(config.storage!=='mysql'||config.mysql.layout!=='relational')process.exit(0);
const db=new MysqlDatabase(config.mysql);let version, fingerprint;try{const installed=db.prepare('SELECT version,fingerprint FROM relational_schema WHERE singleton_key=1').get();version=installed?.version;fingerprint=installed?.fingerprint;}finally{db.close();}
if(process.argv.includes('--check')){if(version!==schema.version||fingerprint!==schema.fingerprint)throw Error('Database schema does not match the application; no changes were made');console.log('Read-only startup check passed: relational schema v'+version);process.exit(0);}
const steps=[[3,'scripts/crm/migrate-sales-schema.mjs'],[4,'scripts/product/migrate-schema.mjs'],[5,'scripts/product/migrate-comparison-schema.mjs'],[6,'scripts/research/migrate-schema.mjs'],[7,'scripts/delivery/migrate-schema.mjs'],[8,'scripts/delivery/migrate-hours-schema.mjs']];
for(const [from,path] of steps)if(version===from){const result=spawnSync(process.execPath,[path,config.mysql.database],{stdio:'inherit',windowsHide:true});if(result.status!==0)process.exit(result.status||1);version++;}
if(version===9){const result=spawnSync(process.execPath,['scripts/research/migrate-release-defects-schema.mjs'],{stdio:'inherit',windowsHide:true});if(result.status!==0)process.exit(result.status||1);version=10;}
if(version===10){const result=spawnSync(process.execPath,['scripts/research/migrate-product-scope.mjs'],{stdio:'inherit',windowsHide:true});if(result.status!==0)process.exit(result.status||1);version=11;}
if(version===11){const result=spawnSync(process.execPath,['scripts/maintenance/migrate-finance-schema.mjs'],{stdio:'inherit',windowsHide:true});if(result.status!==0)process.exit(result.status||1);version=12;}
if(version!==schema.version)throw Error('Unsupported relational schema version '+version);
const scopes=spawnSync(process.execPath,['scripts/relational/migrate-collaboration-scopes.mjs'],{stdio:'inherit',windowsHide:true});
if(scopes.status!==0)process.exit(scopes.status||1);
