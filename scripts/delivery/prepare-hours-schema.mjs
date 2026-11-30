import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const path='apps/rbac-server/relational/schema.json',s=JSON.parse(readFileSync(path));
if(s.version!==8)throw Error('Expected schema v8');
const delta={fromVersion:8,fromFingerprint:s.fingerprint,toVersion:9};
for(const f of s.tables.find(t=>t.name==='biz_deliverytasks').fields.filter(f=>['estimatedHours','actualHours'].includes(f.name))){f.kind='number';f.sql='DECIMAL(24,6)';}
s.version=9;delete s.fingerprint;s.fingerprint=createHash('sha256').update(JSON.stringify(s)).digest('hex');delta.toFingerprint=s.fingerprint;
writeFileSync(path,JSON.stringify(s,null,2)+'\n');writeFileSync('apps/rbac-server/relational/delivery-hours-v9.json',JSON.stringify(delta,null,2)+'\n');
