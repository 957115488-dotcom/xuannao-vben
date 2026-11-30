import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const path='apps/rbac-server/relational/schema.json',schema=JSON.parse(readFileSync(path)),old=structuredClone(schema);
if(schema.version!==4)throw Error('Expected schema v4');
const modules=JSON.parse(readFileSync('apps/web-ele/src/views/business/modules.json'));
const comments=JSON.parse(readFileSync('apps/rbac-server/relational/table-comments.json'));
const snake=s=>s.replace(/[A-Z]/g,c=>'_'+c.toLowerCase());
const field=(key,kind='string',sql=kind==='number'?'DECIMAL(24,6)':kind==='date'?'DATE':'TEXT')=>({name:key,column:snake(key),kind,sql,...(key.endsWith('Id')?{emptyAsNull:true}:{})});
const get=name=>schema.tables.find(t=>t.name===name),base=get('biz_opportunities');
for(const module of modules.filter(m=>m.area==='product')){
 const name=module.type,root={name,path:name,fields:base.fields.filter(f=>['tenantId','ownerId','deptId','status','createdAt','createdBy','assigneeId','name','version','updatedAt','requestId','requestHash'].includes(f.name)).map(f=>structuredClone(f)),children:[]};
 for(const f of module.fields){if(root.fields.some(x=>x.name===f.key)||['files','members','assignments'].includes(f.kind))continue;root.fields.push(field(f.key,['money','quantity','hours','percent','number'].includes(f.kind)?'number':f.kind==='date'?'date':'string',['relation','member'].includes(f.kind)?'BIGINT UNSIGNED':undefined));}
 schema.tables.push(root);schema.roots.push({key:name,source:'hr_records',table:name,type:name});comments[name]=module.title;
 for(const child of base.children.filter(c=>['files','memberIds','history','assignmentHistory'].includes(c.name))){const name=module.type+'_'+snake(child.name);root.children.push({...child,table:name});schema.tables.push({...structuredClone(get(child.table)),name,path:module.type+'.'+child.name,parent:module.type});comments[name]=`${module.title}的${child.name}明细`;}
}
get('biz_requirements').fields.push(field('productId','string','BIGINT UNSIGNED'));
schema.version=5;delete schema.fingerprint;schema.fingerprint=createHash('sha256').update(JSON.stringify(schema)).digest('hex');
const delta={fromVersion:old.version,fromFingerprint:old.fingerprint,toVersion:schema.version,toFingerprint:schema.fingerprint,columns:old.tables.flatMap(t=>get(t.name).fields.filter(f=>!t.fields.some(x=>x.name===f.name)).map(f=>({table:t.name,...f}))),tables:schema.tables.filter(t=>!old.tables.some(x=>x.name===t.name))};
writeFileSync(path,JSON.stringify(schema,null,2)+'\n');writeFileSync('apps/rbac-server/relational/product-v5.json',JSON.stringify(delta,null,2)+'\n');writeFileSync('apps/rbac-server/relational/table-comments.json',JSON.stringify(comments,null,2)+'\n');
console.log(`Product v5: ${delta.tables.length} new typed tables; ${delta.columns.length} additive columns`);
