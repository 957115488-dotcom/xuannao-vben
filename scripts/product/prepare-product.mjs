import {readFileSync,writeFileSync} from 'node:fs';
const f=(key,label,kind='text',extra={})=>({key,label,kind,...extra});
const required=(key,label,kind='text',extra={})=>f(key,label,kind,{required:true,...extra});
const text=(key,label,needed=false)=>f(key,label,'textarea',{required:needed});
const rel=(key,label,target,needed=true)=>f(key,label,'relation',{target,required:needed});
const select=(key,label,options)=>required(key,label,'select',{options});
const product=()=>rel('productId','所属产品','productportfolio');
const requirement=()=>rel('requirementId','产品需求','requirements');
const common=[required('name','名称'),required('deptId','所属部门','department')];
const tail=[required('assigneeId','负责人','member'),f('memberIds','协作成员','members'),text('notes','备注'),f('files','附件','files'),f('createdBy','创建人','member',{readonly:true}),f('assignmentHistory','负责人变更','assignments',{readonly:true})];
const defs=[
 ['productportfolio','产品档案','productcatalog','panels-top-left',['code','category','assigneeId','targetUsers'],[required('code','产品编码'),select('category','产品类型',['SaaS 产品','企业内部产品','平台能力','移动应用','其他']),text('targetUsers','目标用户',true),text('positioning','产品定位',true),text('problem','核心问题',true),text('value','价值主张',true),text('metrics','核心衡量指标',true)]],
 ['productroadmaps','产品路线图','productplan','route',['productId','period','priority','startDate','dueDate','assigneeId'],[product(),required('period','规划周期'),text('objective','业务目标',true),text('scope','计划交付范围',true),text('dependencies','依赖与资源'),select('priority','优先级',['高','中','低']),required('startDate','计划开始','date'),required('dueDate','目标完成','date'),text('criteria','里程碑与成功标准',true)]],
 ['userresearch','用户调研','productresearch','users-round',['productId','method','sampleSize','dueDate','assigneeId'],[product(),select('method','调研方式',['用户访谈','问卷调查','可用性测试','现场观察','数据分析']),text('audience','调研对象',true),text('questions','研究问题',true),text('plan','执行计划',true),required('dueDate','计划完成','date'),f('sampleSize','有效样本数','quantity'),text('findings','研究发现'),text('evidence','证据与样本说明'),text('recommendations','产品建议')]],
 ['competitoranalyses','竞品分析','productresearch','scan-search',['productId','competitor','analyzedDate','assigneeId'],[product(),required('competitor','竞品名称'),required('analyzedDate','分析日期','date'),f('sourceUrl','资料链接'),text('scope','比较维度与版本',true),text('findings','竞品能力与差异'),text('evidence','事实依据'),text('recommendations','机会与产品建议')]],
 ['productfeedback','用户反馈','productfeedback','message-square-plus',['productId','channel','priority','decision','requirementId','assigneeId'],[product(),select('channel','反馈渠道',['客户反馈','客服工单','销售反馈','产品体验','数据监测','其他']),f('reporter','反馈人或来源'),text('scenario','使用场景',true),text('problem','问题与诉求',true),text('impact','影响范围'),select('priority','优先级',['高','中','低']),f('decision','处理结论','select',{options:['进入需求','暂缓观察','不采纳']}),text('reason','处理依据'),rel('requirementId','关联需求','requirements',false)]],
 ['productdocs','需求文档（PRD）','productdocument','file-text',['productId','requirementId','revision','dueDate','assigneeId'],[product(),requirement(),required('revision','文档版本'),required('dueDate','评审目标日期','date'),text('background','背景与问题',true),text('goals','目标与衡量指标',true),text('personas','用户角色',true),text('scope','功能范围',true),text('exclusions','不包含的范围'),text('scenarios','用户流程与场景',true),text('rules','业务规则与异常处理',true),text('nonfunctional','性能、安全与兼容要求'),text('criteria','验收标准',true)]],
 ['productprototypes','原型与交互','productdocument','panels-top-left',['productId','requirementId','revision','dueDate','assigneeId'],[product(),requirement(),required('revision','设计版本'),required('dueDate','评审目标日期','date'),f('prototypeUrl','原型链接'),text('scope','页面与流程范围',true),text('interaction','交互与状态说明',true),text('exceptions','异常、空态与权限说明',true),text('accessibility','可用性与无障碍要求')]],
 ['productreviews','方案评审','productreview','messages-square',['productId','requirementId','reviewerId','dueDate','assigneeId'],[product(),requirement(),rel('prdId','需求文档','productdocs'),rel('prototypeId','原型方案','productprototypes'),required('reviewerId','评审负责人','member'),required('dueDate','评审日期','date'),text('agenda','评审关注点',true),text('conclusion','评审结论'),text('actionItems','遗留事项与处理意见'),f('prdVersion','评审文档版本','number',{readonly:true}),f('prototypeVersion','评审原型版本','number',{readonly:true})]],
 ['producthandoffs','研发交接','producthandoff','hand-helping',['productId','requirementId','receiverId','dueDate','assigneeId'],[product(),requirement(),rel('reviewId','已通过评审','productreviews'),required('receiverId','研发接收人','member'),required('dueDate','交接日期','date'),text('scope','交付清单',true),text('criteria','验收口径',true),text('risks','依赖与风险',true)]],
 ['productexperiments','效果验证','productexperiment','flask-conical',['productId','requirementId','metric','dueDate','result','assigneeId'],[product(),rel('requirementId','关联需求','requirements',false),required('metric','验证指标'),text('hypothesis','验证假设',true),required('unit','指标单位'),f('baselineValue','基线值','hours',{required:true}),f('targetValue','目标值','hours',{required:true}),select('direction','改善方向',['越高越好','越低越好']),required('startDate','开始日期','date'),required('dueDate','结束日期','date'),text('audience','实验人群与对照方式',true),text('measurement','数据来源与统计口径',true),f('actualValue','观测值','hours'),f('sampleSize','有效样本数','quantity'),f('result','验证结论','select',{options:['达成目标','未达目标','样本不足']}),text('findings','分析与后续建议')]],
 ['productretrospectives','产品复盘','productretrospective','notebook-pen',['productId','experimentId','dueDate','assigneeId'],[product(),rel('experimentId','效果验证','productexperiments'),required('dueDate','复盘日期','date'),text('achievements','目标与实际结果',true),text('causes','原因与经验',true),text('actions','改进事项与责任分工',true),required('followUpDate','改进跟进日期','date')]],
];
const file='apps/web-ele/src/views/business/modules.json',modules=JSON.parse(readFileSync(file));
const names=new Set(defs.map(d=>d[0]));
const next=modules.filter(m=>!names.has(m.key));
for(const [key,title,flow,icon,columns,fields] of defs){
 next.push({key,type:'biz_'+key,area:'product',title,description:'',flow,listColumns:columns,noun:title,fields:[...common,...fields,...tail]});
 writeFileSync(`apps/web-ele/src/views/business/pages/${key}.vue`,`<script setup lang="ts">\nimport BusinessRecords from '../BusinessRecords.vue';\n</script>\n<template><BusinessRecords module-key="${key}" /></template>\n`);
}
const req=next.find(m=>m.key==='requirements');
if(!req.fields.some(f=>f.key==='productId'))req.fields.splice(2,0,rel('productId','所属产品','productportfolio',false));
writeFileSync(file,JSON.stringify(next,null,2)+'\n');
const navFile='apps/web-ele/src/router/business-navigation.json',nav=JSON.parse(readFileSync(navFile));
const root=nav.find(r=>r.name==='ProductDesign');
const oldRequirement=root.children.flatMap(g=>g.children||[]).find(r=>r.meta.businessModule==='requirements');
if(!oldRequirement)throw Error('Existing requirement route missing');
const groups=[['planning','产品规划',['productportfolio','productroadmaps']],['research','用户与市场研究',['userresearch','competitoranalyses']],['requirements-work','需求管理',['productfeedback','requirements']],['design','方案与设计',['productdocs','productprototypes']],['reviews','评审与交接',['productreviews','producthandoffs']],['learning','验证与复盘',['productexperiments','productretrospectives']]];
root.redirect='/business/product/productportfolio';
root.children=groups.map(([key,title,keys])=>({name:'ProductGroup'+key.replaceAll('-',''),path:'/business/product/'+key,redirect:keys[0]==='requirements'?oldRequirement.path:'/business/product/'+keys[0],meta:{title,icon:'lucide:folder'},children:keys.map(key=>{if(key==='requirements')return oldRequirement;const def=defs.find(d=>d[0]===key);return {name:'Product'+key,path:'/business/product/'+key,component:'/business/pages/'+key,meta:{title:def[1],icon:'lucide:'+def[3],businessModule:key}};})}));
writeFileSync(navFile,JSON.stringify(nav,null,2)+'\n');
console.log(`Prepared ${defs.length} product modules and ${groups.length} navigation groups`);
