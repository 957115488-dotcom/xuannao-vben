import {nextId} from '../../snowflake.mjs';
// Existing execution/finance tests start from an already approved project.
// The approval workflow itself is exercised through HTTP in delivery.test.mjs.
export function approvedDeliveryFixture(store,projectId){
 const p=store.load().resources.find(p=>p.id===projectId);
 store.put('hr_records',{id:nextId(),type:'biz_projectinitiations',tenantId:p.tenantId,projectId:p.id,ownerId:p.ownerId,assigneeId:p.ownerId,deptId:p.deptId,name:'已批准立项测试前置',status:'active',version:1,projectKind:'内部项目',objectives:'测试交付',criteria:'测试通过',stakeholders:'测试团队',resources:'测试资源',history:[],files:[],memberIds:[],baseline:Object.fromEntries(['customerId','contractId','projectManagerId','scope','startDate','endDate','budget'].map(k=>[k,p[k]??'']))});
}
