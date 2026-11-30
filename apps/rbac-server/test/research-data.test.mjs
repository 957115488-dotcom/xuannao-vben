import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateExecution} from '../execution-rules.mjs';
import schema from '../relational/schema.json' with {type:'json'};
import {createApp} from '../server.mjs';
import {handleBusiness} from '../business.mjs';
import {positionPolicy} from '../position-permissions.mjs';

test('general-product release editing tolerates absent project values but rejects changing real project ownership',()=>{
 const release={id:'release',type:'biz_releases',tenantId:'company',projectId:''};
 const task={id:'task',type:'biz_tasks',tenantId:'company',releaseId:release.id};
 for(const projectId of [undefined,null,''])assert.doesNotThrow(()=>validateExecution({hr_records:[{...task,projectId}]},release));
 assert.throws(()=>validateExecution({hr_records:[{...task,projectId:'customer-project'}]},release),e=>e.status===409);
 assert.throws(()=>validateExecution({hr_records:[task]},{...release,projectId:'customer-project'}),e=>e.status===409);
});

test('release defect selections persist as relational ID collections rather than a text scalar',()=>{
 const release=schema.tables.find(t=>t.name==='biz_releases');
 assert(!release.fields.some(f=>f.name==='defectIds'));
 const child=release.children.find(c=>c.name==='defectIds');
 assert.equal(child.kind,'array');
 const table=schema.tables.find(t=>t.name===child.table);
 assert.equal(table.parent,release.name);
 assert.equal(table.fields.find(f=>f.name==='value').sql,'BIGINT UNSIGNED');
});

test('visible cross-department collaborators have labels without expanding assignment rights',t=>{
 const {store}=createApp({dbPath:':memory:'});t.after(()=>store.close());
 const state=store.load(),root=state.users.find(u=>u.username==='vben'),original=state.users.find(u=>u.username==='jack');
 const role={id:'self-task-editor',tenantId:root.tenantId,enabled:true,policies:{biz_tasks:positionPolicy('biz_tasks','self',['read','update'])}};
 store.put('roles',role);const actor={...original,roleIds:[role.id]};store.put('users',actor);
 const other={...root,id:'unrelated-colleague',username:'unrelated-colleague'};store.put('users',other);
 const task={id:'label-task',type:'biz_tasks',tenantId:actor.tenantId,ownerId:actor.id,assigneeId:actor.id,deptId:actor.deptId,name:'协作任务',version:1,status:'draft',memberIds:[root.id]};store.put('hr_records',task);
 const call=(path,method='GET',body={})=>{let result;handleBusiness({path,method,body,url:new URL(path,'http://test'),state:store.load(),actor,store,send:value=>result=value});return result;};
 const context=call('/api/business/tasks/context');
 assert.equal(context.members.find(u=>u.id===root.id)?.name,root.realName);
 assert.equal(context.members.find(u=>u.id===root.id)?.disabled,true);
 assert(!context.members.some(u=>u.id===other.id));
 assert.throws(()=>call('/api/business/tasks/label-task','PUT',{version:1,assigneeId:root.id}),e=>e.status===400);
});
