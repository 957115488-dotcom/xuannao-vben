import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {openMysqlStore} from '../mysql/store.mjs';
import {databaseConfig} from '../database-config.mjs';
import {businessHub,captureProductArchive} from '../business-hub.mjs';
import {nextId} from '../snowflake.mjs';

test('relational MySQL persists a large immutable product archive and rolls it back atomically',{skip:!process.env.RBAC_TEST_PRODUCT_DATABASE},()=>{
 const database=process.env.RBAC_TEST_PRODUCT_DATABASE;assert.match(database,/^vben_admin_relational_stage\d+$/);
 const store=openMysqlStore({...databaseConfig().mysql,database,layout:'relational'});
 const rollback=new Error('rollback product archive verification');
 try{
  assert.throws(()=>store.transaction(()=>{
   const root=store.load().users.find(u=>u.username==='vben');assert(root);
   const base={tenantId:root.tenantId,deptId:root.deptId,ownerId:root.id,assigneeId:root.id,createdBy:root.id,status:'draft',version:1,files:[],memberIds:[],history:[],assignmentHistory:[],updatedAt:new Date().toISOString(),createdAt:new Date().toISOString()};
   const product={...base,id:nextId(),type:'biz_productportfolio',name:'归档持久化验证',code:'ARCHIVE-'+nextId(),category:'SaaS 产品',positioning:'验证',targetUsers:'验证',problem:'验证',value:'验证',metrics:'验证'};
   store.put('hr_records',product);
   const prd={...base,id:nextId(),type:'biz_productdocs',productId:product.id,name:'长文档验证',revision:'1.0',dueDate:'2031-01-01'};
   for(const key of ['background','goals','personas','scope','exclusions','scenarios','rules','nonfunctional','criteria','notes'])prd[key]=randomBytes(6000).toString('base64');
   store.put('hr_records',prd);
   const archived={...product,status:'archived'};
   captureProductArchive(store.load(),root,archived,store);store.put('hr_records',archived);
   assert(store.db.prepare('SELECT id FROM audit WHERE target=? AND action=?').all(product.id,'产品归档快照片段').length>1);
   store.put('hr_records',{...prd,version:2,scope:'已更新的当前文档'});
   const hub=businessHub(store.load(),root,'productportfolio',product.id,store);
   assert(hub.archive.available);const frozen=hub.sections.find(s=>s.key==='design').records[0];
   assert.equal(frozen.version,1);assert.equal(frozen.facts.find(f=>f.key==='scope').value,prd.scope);
   throw rollback;
  }),error=>error===rollback);
 }finally{store.close();}
});
