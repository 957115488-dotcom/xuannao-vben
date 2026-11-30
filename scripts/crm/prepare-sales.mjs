import {readFileSync,writeFileSync} from 'node:fs';
const path='apps/web-ele/src/views/business/modules.json';
const modules=JSON.parse(readFileSync(path));
const f=(key,label,kind='text',extra={})=>({key,label,kind,...extra});
const rel=(key,label,target,required=true)=>f(key,label,'relation',{target,required});
const base=[f('name','名称','text',{required:true}),f('deptId','所属部门','department',{required:true})];
const tail=[f('assigneeId','负责人','member',{required:true}),f('notes','备注','textarea'),f('files','附件','files'),f('createdBy','创建人','member',{readonly:true}),f('assignmentHistory','负责人变更','assignments',{readonly:true})];
const definitions=[
 ['salesproducts','产品与服务目录','salescatalog',[...base,f('code','产品编码','text',{required:true}),f('category','类别','select',{required:true,options:['软件产品','实施服务','技术服务','运维服务','其他']}),f('unit','计价单位','text',{required:true}),f('specification','规格与服务范围','textarea',{required:true}),...tail]],
 ['priceplans','标准价格与报价方案','salescatalog',[...base,rel('productId','产品或服务','salesproducts'),f('amount','含税标准单价','money',{required:true}),f('taxRate','税率（%）','percent',{required:true}),f('startDate','生效日期','date',{required:true}),f('endDate','失效日期','date',{required:true}),f('scope','适用客户与数量条件','textarea',{required:true}),...tail]],
 ['discountrequests','特殊折扣申请','salestarget',[...base,rel('quoteId','原报价','quotes'),f('requestedAmount','申请含税总价','money',{required:true}),f('reason','折扣原因与商务条件','textarea',{required:true}),f('dueDate','有效截止日期','date',{required:true}),...tail]],
 ['saleshandoffs','销售交接','saleshandoff',[...base,rel('contractId','销售合同','contracts'),rel('projectId','交付项目','project'),f('receiverId','接收人','member',{required:true}),f('dueDate','交接日期','date',{required:true}),f('scope','签约范围与交付清单','textarea',{required:true}),f('commitments','客户承诺与验收要求','textarea',{required:true}),f('risks','风险与待办事项','textarea',{required:true}),...tail]],
];
for(const [key,title,flow,fields] of definitions)if(!modules.some(m=>m.key===key))modules.push({key,type:'biz_'+key,area:'sales',title,description:'',flow,fields});
const quotes=modules.find(m=>m.key==='quotes');
for(const field of [rel('previousQuoteId','上一版报价','quotes',false),f('seriesId','报价系列','text',{readonly:true}),f('revisionNo','报价版次','number',{readonly:true})])if(!quotes.fields.some(f=>f.key===field.key))quotes.fields.push(field);
writeFileSync(path,JSON.stringify(modules,null,2)+'\n');
