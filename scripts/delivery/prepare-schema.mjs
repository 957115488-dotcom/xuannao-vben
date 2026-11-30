import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const path='apps/rbac-server/relational/schema.json',schema=JSON.parse(readFileSync(path)),old=structuredClone(schema);
if(schema.version!==7)throw Error('Expected schema v7');
const modules=JSON.parse(readFileSync('apps/web-ele/src/views/business/modules.json'));
const comments=JSON.parse(readFileSync('apps/rbac-server/relational/table-comments.json'));
const get=name=>schema.tables.find(t=>t.name===name),base=get('biz_opportunities'),snake=s=>s.replace(/[A-Z]/g,c=>'_'+c.toLowerCase());
function scalar(f){const kind=['hours','quantity','percent','number','money','signedmoney'].includes(f.kind)?'number':f.kind==='date'?'date':'string';return {name:f.key,column:snake(f.key),kind,sql:kind==='number'?'DECIMAL(24,6)':kind==='date'?'DATE':['relation','member'].includes(f.kind)?'BIGINT UNSIGNED':'TEXT',...(f.key.endsWith('Id')?{emptyAsNull:true}:{})};}
function cloneChild(root,child){const name=root.name+'_'+snake(child.name);root.children.push({...child,table:name});schema.tables.push({...structuredClone(get(child.table)),name,path:root.path+'.'+child.name,parent:root.name});comments[name]=comments[root.name]+'的'+child.name+'明细';return get(name);}
for(const m of modules.filter(m=>m.area==='delivery')){
 let root=get(m.type);
 if(!root){root={name:m.type,path:m.type,fields:base.fields.filter(f=>['tenantId','ownerId','deptId','status','createdAt','createdBy','assigneeId','name','version','updatedAt','requestId','requestHash'].includes(f.name)).map(f=>structuredClone(f)),children:[]};schema.tables.push(root);schema.roots.push({key:m.type,source:'hr_records',table:m.type,type:m.type});comments[m.type]=m.title;for(const c of base.children.filter(c=>['files','memberIds','history','assignmentHistory'].includes(c.name)))cloneChild(root,c);}
 for(const f of m.fields){
  if(root.fields.some(x=>x.name===f.key)||root.children.some(x=>x.name===f.key))continue;
  if(f.kind==='relations')cloneChild(root,{...get('biz_releases').children.find(c=>c.name==='requirementIds'),name:f.key});
  else if(f.kind==='snapshot'){
   const child=cloneChild(root,get('biz_changes').children.find(c=>c.name==='baseline'));
   for(const key of ['customerId','contractId','projectManagerId'])if(!child.fields.some(f=>f.name===key))child.fields.push({name:key,column:snake(key),kind:'string',sql:'TEXT',empty:true});
  }else if(!['files','members','assignments'].includes(f.kind))root.fields.push(scalar(f));
 }
}
get('projects').fields.push({name:'deliveryManaged',column:'delivery_managed',kind:'boolean',sql:'TINYINT'});
schema.version=8;delete schema.fingerprint;schema.fingerprint=createHash('sha256').update(JSON.stringify(schema)).digest('hex');
const delta={fromVersion:old.version,fromFingerprint:old.fingerprint,toVersion:8,toFingerprint:schema.fingerprint,columns:old.tables.flatMap(t=>get(t.name).fields.filter(f=>!t.fields.some(x=>x.name===f.name)).map(f=>({table:t.name,...f}))),tables:schema.tables.filter(t=>!old.tables.some(x=>x.name===t.name))};
writeFileSync(path,JSON.stringify(schema,null,2)+'\n');writeFileSync('apps/rbac-server/relational/delivery-v8.json',JSON.stringify(delta,null,2)+'\n');writeFileSync('apps/rbac-server/relational/table-comments.json',JSON.stringify(comments,null,2)+'\n');
