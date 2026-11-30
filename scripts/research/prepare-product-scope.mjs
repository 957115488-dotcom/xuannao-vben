import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const path='apps/rbac-server/relational/schema.json',schema=JSON.parse(readFileSync(path)),old=structuredClone(schema);
if(schema.version!==10)throw Error('Expected schema v10');
const modulesPath='apps/web-ele/src/views/business/modules.json',modules=JSON.parse(readFileSync(modulesPath));
const columns=[];
for(const module of modules.filter(m=>m.area==='research' && !m.fields.some(f=>f.key==='productId'))){
 module.fields.splice(1,0,{key:'productId',label:'所属产品',kind:'relation',target:'productportfolio'});
 const field={name:'productId',column:'product_id',kind:'string',sql:'BIGINT UNSIGNED',emptyAsNull:true};
 schema.tables.find(t=>t.name===module.type).fields.push(field);columns.push({table:module.type,...field});
}
schema.version=11;delete schema.fingerprint;schema.fingerprint=createHash('sha256').update(JSON.stringify(schema)).digest('hex');
writeFileSync(path,JSON.stringify(schema,null,2)+'\n');writeFileSync(modulesPath,JSON.stringify(modules,null,2)+'\n');
writeFileSync('apps/rbac-server/relational/research-products-v11.json',JSON.stringify({fromVersion:old.version,fromFingerprint:old.fingerprint,toVersion:11,toFingerprint:schema.fingerprint,columns},null,2)+'\n');
console.log(`Prepared ${columns.length} product references`);
