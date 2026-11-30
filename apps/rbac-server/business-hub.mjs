import { projectResource, rulesFor } from './engine.mjs';
import {deliveryStatusLabel} from './delivery-rules.mjs';
import { BUSINESS_MODULES, STATUS_LABELS, businessRules, projectBusiness, writable } from './business-model.mjs';
import { releaseGate } from './quality-rules.mjs';
import { productStatusLabels } from './product-flows.mjs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {nextId} from './snowflake.mjs';

const areas = ['customer', 'sales', 'product', 'research', 'delivery'];
const modules = BUSINESS_MODULES.filter(m => areas.includes(m.area));
const moduleFor = key => modules.find(m => m.key === key);
const pathFor = key => key === 'customer' ? '/business/customer/customers' : key === 'project' ? '/business/delivery/projects' : `/business/${moduleFor(key).area}/${key}`;
const has = (value, id) => Array.isArray(value) ? value.includes(id) : value === id;
const clean = value => value !== undefined && value !== null && value !== '' && value !== '***';
const layouts = {
 risks:[['issues','风险发生后的问题处置',['deliveryissues']]],
 iterations:[['tasks','迭代任务',['tasks']],['improvements','复盘改进',['improvements']]],
 tasks:[['design','技术设计',['techdesigns']],['reviews','代码评审',['codereviews']],['debts','技术债与改进',['techdebts','improvements']]],
 techdesigns:[['tasks','实施任务',['tasks']],['reviews','代码评审',['codereviews']]],
 codereviews:[['builds','构建证据',['buildruns']]],
 buildruns:[['deployments','部署记录',['deployments']]],
 environments:[['deployments','部署记录',['deployments']],['incidents','线上故障',['incidents']]],
 improvements:[['incidents','关联故障',['incidents']]],
  productportfolio: [['planning','产品路线图',['productroadmaps']],['research','调研与竞品',['userresearch','competitoranalyses']],['requirements','反馈与需求',['productfeedback','requirements']],['design','文档与原型',['productdocs','productprototypes']],['reviews','评审与交接',['productreviews','producthandoffs']],['development','研发与测试',['tasks','testcases','testruns','defects','releases']],['delivery','验收与交付',['acceptances']],['learning','效果与复盘',['productexperiments','productretrospectives']]],
  contracts: [['payments', '付款与回款', ['collections']], ['projects', '交付项目', ['project']], ['amendments', '合同调整', ['contractamendments']]],
  customer: [['care','客户服务与维护',['customercare']], ['activities','拜访与跟进',['salesactivities']], ['opportunities', '商机与跟进', ['opportunities']], ['quotes', '报价', ['quotes']], ['contracts', '合同', ['contracts','contractamendments']], ['projects', '交付项目', ['project']], ['payments', '付款与催收', ['collections']]],
  project: [['initiation','立项与销售交接',['projectinitiations','saleshandoffs']], ['execution', '计划与任务', ['milestones','deliverytasks','tasks']], ['requirements', '客户需求', ['requirements']], ['quality', '测试与发布', ['testcases','testruns','defects','releases']], ['acceptances', '客户验收', ['acceptances']], ['changes', '风险与变更', ['risks','deliveryissues','changes']], ['operations','运维与结项',['operationhandovers','projectcloseouts']], ['payments', '合同与回款', ['contracts','collections']]],
  requirements: [['technical','技术设计',['techdesigns']],['design','方案与设计',['productdocs','productprototypes']],['reviews','评审与交接',['productreviews','producthandoffs']],['validation','反馈与验证',['productfeedback','productexperiments']],['tasks', '研发任务', ['tasks']], ['testing', '用例与执行', ['testcases','testruns']], ['defects', '缺陷与回归', ['defects']], ['releases', '目标版本', ['releases']]],
  releases: [['engineering','构建与部署',['buildruns','deployments','incidents']], ['requirements', '版本需求', ['requirements']], ['tasks', '研发任务', ['tasks']], ['testing', '用例与执行', ['testcases','testruns']], ['defects', '缺陷与回归', ['defects']]],
};
const guidance = {
  customer: '从客户发起商机，再从商机办理报价和合同。合同生效后创建交付项目。',
  project: '完成销售交接与立项审批后执行；客户验收通过后办理运维交接、结项复盘和归档。尾款按责任人与计划持续跟进。',
  requirements: '拆分研发任务并安排目标版本；维护测试用例，在版本中登记执行结果。',
  releases: '发布时会校验研发任务、需求测试及阻塞缺陷。开发完成、测试通过、上线分别办理。',
  milestones: '分派本节点的交付任务，完成后发起客户验收。验收不通过时整改并复验。',
  testcases: '完成用例评审后登记测试执行，选择实际测试版本；失败时关联缺陷。',
  testruns: '登记实际执行结果；失败或阻塞时记录缺陷，并安排修复后的回归。',
  opportunities: '登记本次沟通与下次跟进日期；在此商机下编制报价并办理合同。',
  quotes: '在此报价下起草合同，自动带入客户、商机和报价金额。',
  contracts: '完成审批、签署和生效后创建项目；付款计划与实际收款分别追踪。',
};

function visibleNodes(state, actor) {
  return [
    ...state.resources.filter(r => ['customer','project'].includes(r.type)).flatMap(r => {
      const row = projectResource(state, actor, r);
      return row ? [{key:r.type, row}] : [];
    }),
    ...state.hr_records.flatMap(r => {
      const module = modules.find(m => m.type === r.type);
      const row = module && projectBusiness(state, actor, r, module);
      return row ? [{key:module.key, row}] : [];
    }),
  ];
}
function references(node, key, id) {
  if (node.key === 'project') return (key === 'customer' && node.row.customerId === id) || (key === 'contracts' && node.row.contractId === id);
  return (moduleFor(node.key)?.fields || []).some(f => f.target === key && has(node.row[f.key], id));
}

// Follow explicit product -> requirement -> execution links. Never include every
// task in a shared project or release merely because one product uses it.
export function productRelated(nodes, id) {
  const direct=nodes.filter(n=>references(n,'productportfolio',id));
  const ids=(key,rows)=>new Set(rows.filter(n=>n.key===key).map(n=>n.row.id));
  const req=ids('requirements',direct);
  const tasks=nodes.filter(n=>n.key==='tasks'&&req.has(n.row.requirementId));
  const cases=nodes.filter(n=>n.key==='testcases'&&req.has(n.row.requirementId));
  const caseIds=ids('testcases',cases),taskIds=ids('tasks',tasks);
  const runs=nodes.filter(n=>n.key==='testruns'&&caseIds.has(n.row.testcaseId));
  const runIds=ids('testruns',runs);
  const defects=nodes.filter(n=>n.key==='defects'&&(taskIds.has(n.row.taskId)||runIds.has(n.row.testRunId)));
  const releases=nodes.filter(n=>n.key==='releases'&&Array.isArray(n.row.requirementIds)&&n.row.requirementIds.some(r=>req.has(r)));
  const projects=new Set([...direct.filter(n=>n.key==='requirements'),...tasks].map(n=>n.row.projectId).filter(clean));
  const acceptances=nodes.filter(n=>n.key==='acceptances'&&projects.has(n.row.projectId));
  return [...new Map([...direct,...tasks,...cases,...runs,...defects,...releases,...acceptances].map(n=>[n.row.id,n])).values()];
}

export function captureProductArchive(state, actor, product, store) {
  const nodes=state.hr_records.filter(r=>r.tenantId===product.tenantId).flatMap(row=>{
    const module=modules.find(m=>m.type===row.type);return module?[{key:module.key,row}]:[];
  });
  // Persist an immutable baseline in the existing transactional audit store.
  // File contents stay in material storage; this baseline keeps their metadata.
  const records=productRelated(nodes,product.id).map(n=>({...n,row:{...n.row,history:[]}}));
  const content=gzipSync(Buffer.from(JSON.stringify({records},(key,value)=>key==='data'?undefined:value))).toString('base64');
  const snapshotId=nextId(),parts=Math.ceil(content.length/40000);
  for(let index=0;index<parts;index++)store.audit(actor,'产品归档快照片段',product.id,JSON.stringify({snapshotId,index,content:content.slice(index*40000,(index+1)*40000)}));
  store.audit(actor,'产品归档快照',product.id,JSON.stringify({format:2,snapshotId,parts,at:product.updatedAt,sha256:createHash('sha256').update(content).digest('hex')}));
}

function productArchive(state,actor,id,store,nodes) {
  const saved=store?.db.prepare('SELECT detail FROM audit WHERE tenantId=? AND target=? AND action=? ORDER BY id DESC LIMIT 1').get(actor.tenantId,id,'产品归档快照');
  if(!saved)return {nodes:[],archive:{available:false}};
  const baseline=JSON.parse(saved.detail);
  if(baseline.format!==2)throw new Error('产品归档快照格式无效');
  const parts=store.db.prepare('SELECT detail FROM audit WHERE tenantId=? AND target=? AND action=? ORDER BY id').all(actor.tenantId,id,'产品归档快照片段').map(p=>JSON.parse(p.detail)).filter(p=>p.snapshotId===baseline.snapshotId).sort((a,b)=>a.index-b.index);
  const content=parts.map(p=>p.content).join('');
  if(parts.length!==baseline.parts||parts.some((p,index)=>p.index!==index)||createHash('sha256').update(content).digest('hex')!==baseline.sha256)throw new Error('产品归档快照不完整');
  const {records}=JSON.parse(gunzipSync(Buffer.from(content,'base64')).toString());
  if(!Array.isArray(records))throw new Error('产品归档快照格式无效');
  const historical=records.flatMap(({key,row})=>{
    const module=moduleFor(key),live=nodes.find(n=>n.key===key&&n.row.id===row.id);
    if(!module||!live||row.tenantId!==actor.tenantId)return [];
    const projected=projectBusiness(state,actor,row,module);
    if(!projected)return [];
    // Both historical and current permissions must allow each field.
    for(const field of Object.keys(projected)){
      if(!Object.hasOwn(live.row,field))delete projected[field];
      else if(live.row[field]==='***')projected[field]='***';
    }
    projected._access={writable:[],transitions:[],export:false};
    return [{key,row:projected}];
  });
  return {nodes:historical,archive:{available:true,at:baseline.at}};
}

function productPresentation(node) {
  const row=node.row,module=moduleFor(node.key);
  const keys=['period','startDate','dueDate','objective','scope','criteria','findings','recommendations','decision','reason','revision','conclusion','actionItems','risks','progress','estimatedHours','actualHours','blockedReason','result','actualResult','regressionResult','severity','code','deploymentRecord','verification','publishedAt','confirmedDate','customerContact','deliverables','baselineValue','targetValue','actualValue'];
  const leading={productdocs:['revision','goals','scope','criteria'],productprototypes:['revision','scope','interactions'],productreviews:['conclusion','actionItems','dueDate'],producthandoffs:['scope','criteria','risks'],productfeedback:['decision','reason'],tasks:['progress','blockedReason','actualHours'],testruns:['result','actualResult','executedAt'],acceptances:['criteria','confirmedDate','deliverables'],productexperiments:['result','baselineValue','targetValue','actualValue']}[node.key]||[];
  const facts=[...new Set([...leading,...keys,...module.fields.filter(f=>!['relation','member','members','department','files','assignments'].includes(f.kind)&&!['name','productId'].includes(f.key)).map(f=>f.key)])].flatMap(key=>{
    const field=module.fields.find(f=>f.key===key),value=row[key];
    return field&&clean(value)&&['string','number'].includes(typeof value)?[{key,label:field.label,value}]:[];
  });
  return {version:row.version,statusCode:clean(row.status)?row.status:'',facts,
    files:Array.isArray(row.files)?row.files.map(({id,name,size})=>({id,name,size})):[],
    ...(clean(row.prototypeUrl)&&/^https?:\/\//i.test(row.prototypeUrl)?{prototypeUrl:row.prototypeUrl}:{}),
    ...(node.key==='acceptances'?{scopeLabel:'关联项目验收'}:{}),
  };
}
function creation(state, actor, source, targetKey) {
  if(source.key==='project'){
    const existing=state.hr_records.filter(r=>r.tenantId===actor.tenantId&&r.projectId===source.row.id&&r.status!=='cancelled');
    const init=existing.find(r=>r.type==='biz_projectinitiations');
    if(['projectinitiations','projectcloseouts'].includes(targetKey)&&existing.some(r=>r.type==='biz_'+targetKey))return undefined;
    if((source.row.status==='archived'||init&&['completed','terminated','archived'].includes(init.status))&&targetKey!=='collections')return undefined;
  }
  if(source.key==='productportfolio'&&!['draft','active','review'].includes(source.row.status))return undefined;
  const module = moduleFor(targetKey);
  if (!module) return undefined;
  const fields = module.fields.filter(f => f.target === source.key && !f.readonly);
  // A defect's discovery version is the starting context, never its repair version.
  const field = fields.find(f => f.key === 'foundReleaseId') || fields[0];
  if (!field) return undefined;
  const rules = businessRules(state, actor, {type:module.type, tenantId:actor.tenantId, ownerId:actor.id, deptId:actor.deptId}, 'create');
  const allowed = writable(rules, module);
  if (!rules.length || !allowed.includes(field.key) || !allowed.includes('name')) return undefined;
  const params = new URLSearchParams({create:'1', [field.key]:source.row.id});
  for (const key of ['productId','requirementId','prdId','prototypeId','customerId','projectId','opportunityId','contractId','milestoneId']) {
    if (key !== field.key && allowed.includes(key) && clean(source.row[key])) params.set(key, source.row[key]);
  }
  if (targetKey === 'defects' && ['tasks','testruns'].includes(source.key) && allowed.includes('foundReleaseId') && clean(source.row.releaseId)) params.set('foundReleaseId',source.row.releaseId);
  if (targetKey === 'requirements' && source.key === 'project' && allowed.includes('requirementType')) params.set('requirementType','客户项目需求');
  return {label: ({salesproducts:'新增产品',priceplans:'维护价格方案',discountrequests:'申请特殊折扣',saleshandoffs:'发起销售交接',salesactivities:'安排拜访 / 跟进',customercare:'新建客户维护',opportunities:'新建商机',quotes:'编制报价',contracts:'起草合同',requirements:source.key==='project'?'提出客户需求':'新增产品需求',tasks:'拆分研发任务',milestones:'安排里程碑',deliverytasks:'分派交付任务',testcases:'编写测试用例',testruns:'登记测试执行',defects:'登记缺陷',acceptances:'发起客户验收',changes:'发起项目变更',risks:'登记风险',releases:'规划目标版本',collections:'新增付款节点',contractamendments:'发起合同调整'})[targetKey] || `新增${module.title}`, path:`${pathFor(targetKey)}?${params}`};
}

export function businessHub(state, actor, key, id, store) {
  const nodes = visibleNodes(state, actor);
  const source = nodes.find(n => n.key === key && n.row.id === id);
  if (!source) throw Object.assign(new Error('记录不存在或无权访问'), {status:404});
  const byKey = k => nodes.filter(n => n.key === k);
  const ids = (k, predicate) => byKey(k).filter(n => predicate(n.row)).map(n => n.row.id);
  const contracts = key === 'customer' ? ids('contracts', r => r.customerId === id) : [];
  const tasks = ids('tasks', r => key === 'requirements' ? r.requirementId === id : key === 'releases' && r.releaseId === id);
  const reqIds = key === 'requirements' ? [id] : key === 'releases' && Array.isArray(source.row.requirementIds) ? source.row.requirementIds : [];
  const cases = ids('testcases', r => reqIds.includes(r.requirementId));
  const runs = ids('testruns', r => key === 'releases' ? r.releaseId === id : cases.includes(r.testcaseId));
  const archived=key==='productportfolio'&&source.row.status==='archived'?productArchive(state,actor,id,store,nodes):undefined;
  const related = key==='productportfolio' ? productRelated(archived?.nodes||nodes,id) : nodes.filter(n => n.row.id !== id && (
    references(n,key,id) || references(source,n.key,n.row.id) ||
    (key === 'customer' && ['collections','contractamendments'].includes(n.key) && contracts.includes(n.row.contractId)) ||
    (key === 'project' && n.row.projectId === id) ||
    (['requirements','releases'].includes(key) && (
      n.key === 'testcases' && cases.includes(n.row.id) || n.key === 'testruns' && runs.includes(n.row.id) ||
      n.key === 'defects' && (tasks.includes(n.row.taskId) || runs.includes(n.row.testRunId))
    ))
  ));
  const layout = layouts[key] || modules.filter(m => related.some(n => n.key === m.key) || m.fields.some(f => f.target === key)).map(m => [m.key,m.title,[m.key]]);
  const sections = layout.map(([sectionKey, label, keys]) => ({
    key:sectionKey, label,
    actions: keys.map(k => creation(state,actor,source,k)).filter(Boolean),
    records: related.filter(n => keys.includes(n.key)).map(n => ({
      id:n.row.id, name:n.row.name || '授权记录', kind:n.key,
      label:moduleFor(n.key)?.title || (n.key === 'project' ? '交付项目' : '客户'),
      path:`${pathFor(n.key)}?recordId=${encodeURIComponent(n.row.id)}`,
      status:deliveryStatusLabel(n.row.type,n.row.status) || (moduleFor(n.key)?.area==='product' ? productStatusLabels(moduleFor(n.key))[n.row.status] : undefined) || STATUS_LABELS[n.row.status] || (n.row.status === 'active' ? '进行中' : '状态不可见'),
      owner: n.row._memberNames?.[n.row.assigneeId] || '',
      dueDate:clean(n.row.dueDate) ? n.row.dueDate : '',
      blockedReason:clean(n.row.blockedReason) ? n.row.blockedReason : '',
      result:clean(n.row.result) ? n.row.result : '',
      ...(key==='productportfolio'?productPresentation(n):{}),
    })),
  }));
  const parents = nodes.filter(n => references(source,n.key,n.row.id)).map(n => ({name:n.row.name || '授权记录',label:moduleFor(n.key)?.title || (n.key === 'project'?'项目':'客户'),path:`${pathFor(n.key)}?recordId=${encodeURIComponent(n.row.id)}`}));
  let gate;
  if (key === 'releases') {
    const raw = state.hr_records.find(r => r.id === id && r.tenantId === actor.tenantId);
    // Same quality check as deployment, available to actors who can operate this
    // release. It returns a fixed reason only and never changes workflow state.
    if (['update','approve'].some(action => businessRules(state,actor,raw,action).length)) {
      try { releaseGate(state,raw); gate={passed:true,message:'质量门槛已满足；仍需完成发布审批、部署记录与上线验证。'}; }
      catch(error) { if(error.status!==409) throw error; gate={passed:false,message:error.message}; }
    }
  }
  return { guidance:guidance[key] || '在当前单据下继续办理关联业务，关联信息自动带入。', sections, parents, ...(gate?{gate}:{}),...(archived?{archive:archived.archive}:{}) };
}

export function businessShortcuts(state, actor) {
  return ['productportfolio','productroadmaps','userresearch','productreviews','customer','leads','salesactivities','opportunities','contracts','project','requirements','tasks','testruns','releases','acceptances','collections'].flatMap(key => {
    const module = moduleFor(key);
    const row = {type:module?.type || key, tenantId:actor.tenantId, ownerId:actor.id, deptId:actor.deptId};
    const rules = module ? businessRules(state,actor,row,'read') : rulesFor(state,actor,row,'read');
    if (!rules.length) return [];
    return [{label:module?.title || (key==='customer'?'客户档案':'项目办理'),path:pathFor(key), area:key==='requirements'?'product':module?.area || (key==='customer'?'customer':'delivery')}];
  });
}

// Exact business filters apply to projected rows, before counts, paging and export.
export function filterBusinessRows(rows, url) {
  const raw = url.searchParams.get('businessFilters');
  if (!raw) return rows;
  let filters;
  try { filters = JSON.parse(raw); } catch { /* rejected below */ }
  const keys = ['iterationId','designId','environmentId','buildId','taskId','ourVersion','productId','customerId','projectId','contractId','assigneeId','projectManagerId','ownerId','releaseId','requirementId','requirementType','stage','severity','customerLevel','customerPhase','region','industry','leadId','activityType','category','period'];
  if (!filters || Array.isArray(filters) || typeof filters !== 'object' || Object.entries(filters).some(([key,value]) => !keys.includes(key) || typeof value !== 'string' || value.length > 200)) throw Object.assign(new Error('业务筛选条件无效'),{status:400});
  return rows.filter(row => Object.entries(filters).every(([key,value]) => {
    if(!value)return true;
    if(key==='productId'&&value==='__unassigned__')return Object.hasOwn(row,key)&&!row[key];
    return row[key] !== '***' && (row[key]===value || key==='productId'&&row.type==='biz_environments'&&Object.hasOwn(row,key)&&!row[key]);
  }));
}
