import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const path='apps/rbac-server/relational/schema.json',schema=JSON.parse(readFileSync(path));
if(schema.version!==11)throw Error('Expected relational schema v11');
const delta={fromVersion:schema.version,fromFingerprint:schema.fingerprint,toVersion:12,fields:[],tables:[]};
const find=name=>schema.tables.find(t=>t.name===name);
for(const name of ['fin_partner','fin_account','fin_subject']){
 const table=find(name);
 for(const fieldName of ['requestId','requestHash','updatedAt'])if(!table.fields.some(f=>f.name===fieldName)){
  const field=structuredClone(find('fin_partner').fields.find(f=>f.name===fieldName));table.fields.push(field);delta.fields.push({table:name,field});
 }
 for(const childName of ['history','notesLog'])if(!table.children.some(c=>c.name===childName)){
  const source=find(childName==='history'?'fin_partner_history':'fin_invoice_notes_log');
  const child={...structuredClone(source),name:name+(childName==='history'?'_history':'_notes_log'),path:name+'.'+childName,parent:name};
  schema.tables.push(child);table.children.push({name:childName,table:child.name,kind:'array'});delta.tables.push(child);
 }
}
schema.version=delta.toVersion;delete schema.fingerprint;schema.fingerprint=createHash('sha256').update(JSON.stringify(schema)).digest('hex');delta.toFingerprint=schema.fingerprint;
writeFileSync(path,JSON.stringify(schema,null,2)+'\n');writeFileSync('apps/rbac-server/relational/finance-v12.json',JSON.stringify(delta,null,2)+'\n');
const commentsPath='apps/rbac-server/relational/table-comments.json',comments=JSON.parse(readFileSync(commentsPath));for(const t of delta.tables)comments[t.name]=t.path.endsWith('history')?'财务基础资料操作历史':'财务基础资料办理说明';writeFileSync(commentsPath,JSON.stringify(comments,null,2)+'\n');
