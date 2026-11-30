// Explicit additive sales v3 -> v4 schema; never samples live data.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const file='apps/rbac-server/relational/schema.json';
const schema=JSON.parse(readFileSync(file));
if(schema.version!==3||schema.fingerprint!=='f1c8a343deb799c8355d756bc548f5e61316df025696a0e564a0ed4cc2cf073a')throw Error('Expected reviewed v3 schema');
const old=structuredClone(schema);
const modules=JSON.parse(readFileSync('apps/web-ele/src/views/business/modules.json'));
const comments=JSON.parse(readFileSync('apps/rbac-server/relational/table-comments.json'));
const snake=n=>n.replace(/[A-Z]/g,c=>'_'+c.toLowerCase());
const field=(name,kind='string',sql=kind==='number'?'DECIMAL(24,6)':kind==='date'?'DATE':kind==='iso'?'DATETIME(3)':'TEXT')=>({name,column:snake(name),kind,sql,...(name.endsWith('Id')?{emptyAsNull:true}:{})});
const get=n=>schema.tables.find(t=>t.name===n);
const add=(table,f)=>{if(!get(table).fields.some(x=>x.name===f.name))get(table).fields.push(f);};
const base=get('biz_opportunities');
for(const key of ['salesproducts','priceplans','discountrequests','saleshandoffs']) {
 const module=modules.find(m=>m.key===key),name=module.type;
 const root={name,path:name,fields:base.fields.filter(f=>['tenantId','ownerId','deptId','status','createdAt','createdBy','assigneeId','name','version','updatedAt'].includes(f.name)).map(f=>structuredClone(f)),children:[]};
 for(const f of module.fields) {
  if(root.fields.some(x=>x.name===f.key)||['files','members','assignments'].includes(f.kind))continue;
  root.fields.push(field(f.key,['money','quantity','hours','percent','number'].includes(f.kind)?'number':f.kind==='date'?'date':f.key==='completedAt'?'iso':'string',['relation','member'].includes(f.kind)?'BIGINT UNSIGNED':undefined));
 }
 schema.tables.push(root);schema.roots.push({key:name,source:'hr_records',table:name,type:name});comments[name]=module.title;
 for(const child of base.children.filter(c=>['files','memberIds','history','assignmentHistory'].includes(c.name))) {
  const template=get(child.table),childName=name+'_'+snake(child.name);
  root.children.push({...child,table:childName});schema.tables.push({...structuredClone(template),name:childName,path:name+'.'+child.name,parent:name});comments[childName]=`${module.title}的${child.name}明细，所属父表：${module.title}`;
 }
}
for(const f of [field('previousQuoteId','string','BIGINT UNSIGNED'),field('seriesId','string','BIGINT UNSIGNED'),field('revisionNo','number')])add('biz_quotes',f);
// Every generic business form sends these fields for retry-safe creation.
for(const module of modules){add(module.type,field('requestId','string','VARCHAR(64)'));add(module.type,field('requestHash','string','CHAR(64)'));}
schema.version=4;delete schema.fingerprint;schema.fingerprint=createHash('sha256').update(JSON.stringify(schema)).digest('hex');
const delta={fromVersion:old.version,fromFingerprint:old.fingerprint,toVersion:schema.version,toFingerprint:schema.fingerprint,
 columns:old.tables.flatMap(t=>get(t.name).fields.filter(f=>!t.fields.some(x=>x.name===f.name)).map(f=>({table:t.name,...f}))),tables:schema.tables.filter(t=>!old.tables.some(x=>x.name===t.name))};
writeFileSync(file,JSON.stringify(schema,null,2)+'\n');writeFileSync('apps/rbac-server/relational/sales-v4.json',JSON.stringify(delta,null,2)+'\n');writeFileSync('apps/rbac-server/relational/table-comments.json',JSON.stringify(comments,null,2)+'\n');
console.log(`Sales v4: ${delta.columns.length} additive columns, ${delta.tables.length} new typed tables`);
