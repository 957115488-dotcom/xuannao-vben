import {readFileSync,writeFileSync} from 'node:fs';
const path='apps/web-ele/src/views/business/modules.json';
const modules=JSON.parse(readFileSync(path));
const f=(key,label,kind='textarea',required=false,extra={})=>({key,label,kind,...(required?{required:true}:{}),...extra});
const rel=(key,label,target,required=false)=>f(key,label,'relation',required,{target});
const common=modules.find(m=>m.key==='deliverytasks').fields.filter(f=>['memberIds','notes','files','assigneeId','createdBy','assignmentHistory'].includes(f.key));
const add=(key,title,flow,fields,description)=>{if(modules.some(m=>m.key===key))return;modules.push({key,type:'biz_'+key,area:'delivery',title,description,flow,fields:[f('name','标题','text',true),f('deptId','所属部门','department',true),rel('projectId','项目','project',true),...fields,...structuredClone(common)]});};
add('projectinitiations','项目立项','projectinitiation',[
 f('projectKind','项目类型','select',true,{options:['客户交付','内部项目']}),f('objectives','项目目标', 'textarea',true),f('criteria','总体验收标准','textarea',true),f('stakeholders','项目团队与职责','textarea',true),f('resources','资源投入与排期说明','textarea',true),f('baseline','立项基线','snapshot',false,{readonly:true})
],'确认项目范围、预算、计划及销售交接后审批立项，统一办理暂停、恢复、终止和归档。');
add('operationhandovers','运维交接','operationhandover',[
 rel('acceptanceId','客户验收单','acceptances',true),f('receiverId','运维接收人','member',true),f('environment','部署环境与访问方式','textarea',true),f('documents','交付文档与版本清单','textarea',true),f('training','培训记录与使用说明','textarea',true),f('serviceStart','服务开始日期','date',true),f('serviceEnd','服务结束日期','date',true),f('serviceLevel','服务时间与响应约定','textarea',true),f('supportId','支持负责人','member',true),f('residuals','遗留事项及处理安排（无则填写无）','textarea',true),f('dueDate','交接期限','date',true)
],'验收后交接环境、文档、培训和支持责任，由指定运维人员确认接收。');
add('projectcloseouts','结项与复盘','projectcloseout',[
 f('outcome','交付目标与实际结果','textarea',true),f('actualCost','实际总成本','money',true),f('variance','工期与成本偏差说明','textarea',true),f('lessons','经验总结与改进措施','textarea',true),f('receivablePlan','尾款、质保金及未收款安排（无则填写无）','textarea',true),f('collectionOwnerId','后续收款责任人','member',true),f('dueDate','后续跟进日期','date',true)
],'核验任务、验收、风险、变更和运维交接，保留尾款跟进安排，审批后结项。');
add('deliveryissues','交付问题','deliveryissue',[
 rel('riskId','来源风险','risks'),f('severity','问题等级','select',true,{options:['低','中','高']}),f('impact','实际影响','textarea',true),f('resolution','处置记录与解决结果'),f('closureEvidence','关闭依据'),f('dueDate','解决期限','date',true)
],'承接已发生的项目风险，记录处理结果并由独立审批人确认关闭。');
function extend(key,fields){const m=modules.find(m=>m.key===key);for(const field of fields)if(!m.fields.some(f=>f.key===field.key))m.fields.splice(m.fields.findIndex(f=>f.key==='notes'),0,field);}
for(const key of ['milestones','deliverytasks'])extend(key,[rel('dependsOnId','前置'+(key==='milestones'?'里程碑':'任务'),key),f('actualStart','实际开始日期','date'),f('actualEnd','实际完成日期','date'),f('delayReason','延期原因')]);
extend('risks',[f('probability','发生概率','select',false,{options:['低','中','高']}),f('impact','影响范围与损失评估'),f('trigger','触发条件'),f('escalation','升级处置与沟通记录'),f('closureEvidence','关闭依据')]);
modules.find(m=>m.key==='risks').flow='deliveryrisk';
extend('changes',[f('milestoneIds','受影响里程碑','relations',false,{target:'milestones'}),f('taskIds','受影响交付任务','relations',false,{target:'deliverytasks'}),f('researchTaskIds','受影响研发任务','relations',false,{target:'tasks'}),f('planAdjustment','关联计划调整方案'),f('contractImpact','是否涉及合同调整','select',false,{options:['不涉及','涉及']}),rel('contractAmendmentId','合同调整单','contractamendments'),f('executionEvidence','计划同步与执行核查记录')]);
writeFileSync(path,JSON.stringify(modules,null,2)+'\n');
const navPath='apps/web-ele/src/router/business-navigation.json',nav=JSON.parse(readFileSync(navPath));
const delivery=nav.find(r=>r.path==='/business/delivery');
const page=key=>({name:'Business'+key,path:'/business/delivery/'+key,component:'/business/pages/'+key,meta:{title:modules.find(m=>m.key===key).title,icon:'lucide:clipboard-check',businessModule:key}});
const execution=delivery.children.find(r=>r.path.endsWith('execution-work'));
if(!execution.children.some(r=>r.meta.businessModule==='projectinitiations'))execution.children.splice(1,0,page('projectinitiations'));
const control=delivery.children.find(r=>r.path.endsWith('control-work'));
if(!control.children.some(r=>r.meta.businessModule==='deliveryissues'))control.children.splice(1,0,page('deliveryissues'));
if(!delivery.children.some(r=>r.name==='DeliveryClosing'))delivery.children.push({name:'DeliveryClosing',path:'/business/delivery/closing-work',redirect:'/business/delivery/operationhandovers',meta:{title:'运维与结项',icon:'lucide:archive'},children:[page('operationhandovers'),page('projectcloseouts')]});
writeFileSync(navPath,JSON.stringify(nav,null,2)+'\n');
for(const key of ['projectinitiations','operationhandovers','projectcloseouts','deliveryissues'])writeFileSync('apps/web-ele/src/views/business/pages/'+key+'.vue',`<script setup lang="ts">\nimport BusinessRecords from '../BusinessRecords.vue';\n</script>\n<template><BusinessRecords module-key="${key}" /></template>\n`);
