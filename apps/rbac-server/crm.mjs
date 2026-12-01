import { createHash } from 'node:crypto';
import { filterTableRows } from './table-filters.mjs';
import { nextId } from './snowflake.mjs';
import { isAdmin, projectResource, readableFields, rulesFor, writableFields } from './engine.mjs';
import { BUSINESS_MODULES, businessRules, projectBusiness, writable } from './business-model.mjs';
import { validateResourceBusiness } from './resource-business.mjs';
import { collectionLedger } from './receivable-rules.mjs';
import { matchesCustomerPoolCategory } from './customer-pools.mjs';
import { customerRecovery } from './customer-recovery.mjs';

const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const moduleFor=key=>BUSINESS_MODULES.find(m=>m.key===key);
const useful=v=>v!==undefined && v!==null && v!=='' && v!=='***';
const text=(v,label)=>{if(typeof v!=='string'||!v.trim()||v.length>2000)fail(400,`请填写${label}（最多 2000 字）`);return v.trim();};
const normalize=v=>String(v || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,'');
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore'}).format(new Date());
// Select the lock key from the request snapshot; do not establish a consistent
// read inside the transaction until the write lock has been acquired.
const lock=(store,actor,state)=>{if(store.storage==='mysql')store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(state.users.filter(u=>u.tenantId===actor.tenantId).map(u=>u.id).sort()[0]);};
const crmPath=id=>`/business/customer/customers?recordId=${encodeURIComponent(id)}`;
function canClaim(state,actor,row) {
  if(row.tenantId!==actor.tenantId||row.status!=='active'||row.customerPool!=='公海')return false;
  const candidate={...row,ownerId:actor.id,deptId:actor.deptId};
  return ['read','update'].every(action=>rulesFor(state,actor,candidate,action).some(r=>r.fields?.name?.read==='full' && (action==='read'||r.fields.name.write)));
}
// Both page claiming and conversational intake use this operation inside the caller's tenant-locked transaction.
function claimCustomer(store,state,actor,row,revision,reason) {
  if(!Number.isInteger(revision)||revision!==(row.customerRevision||0))fail(409,'客户归属已改变，请刷新后重试');
  if(!canClaim(state,actor,row))fail(403,'当前客户不可领取或没有客户维护权限');
  const next={...row,ownerId:actor.id,deptId:actor.deptId,customerPool:'专属',customerRevision:(row.customerRevision||0)+1,
    customerAssignments:[...(row.customerAssignments||[]),{at:new Date().toISOString(),actor:actor.realName,action:'领取客户',fromName:'公海',toName:actor.realName,reason}]};
  store.put('resources',next);store.audit(actor,'领取客户',row.id,reason);return next;
}
function ownerActions(state,actor,row) {
  const rules=rulesFor(state,actor,row,'update');
  const editable=writableFields(rules).includes('name');
  const manager=editable && (isAdmin(state,actor)||rules.some(r=>['dept','dept_tree','custom','all'].includes(r.scope)));
  const targets=manager ? state.users.filter(u=>u.tenantId===actor.tenantId&&u.enabled&&rulesFor(state,actor,{...row,ownerId:u.id,deptId:u.deptId},'update').length).map(u=>({id:u.id,name:u.realName})) : [];
  return {canRelease:editable && row.status==='active' && row.customerPool!=='公海',canAssign:targets.length>0,targets};
}
function customerOperationView(state,actor,row) {
  const view=projectResource(state,actor,row);
  if(!view)fail(404,'客户不存在或不可访问');
  return {pool:row.customerPool || '专属',revision:row.customerRevision || 0,owner:row.customerPool==='公海'?'待捞取':state.users.find(u=>u.id===view.ownerId&&u.tenantId===actor.tenantId)?.realName || '不可见',...ownerActions(state,actor,row),canClaim:canClaim(state,actor,row),history:view._access.fields.ownerId==='full' ? row.customerAssignments || [] : [],recovery:view._access.fields.ownerId==='full'?customerRecovery(state,row):undefined};
}
export function canIntakeOwnCustomer(state, actor) {
  const candidate = { type:'customer', tenantId:actor.tenantId, ownerId:actor.id, deptId:actor.deptId, status:'active', customerPool:'公海' };
  return writableFields(rulesFor(state,actor,candidate,'create')).includes('name') && canClaim(state,actor,candidate);
}
export function intakeCustomer(store, actor, body, requestId, destination = 'pool') {
  if (!['mine','pool'].includes(destination)) fail(400,'客户归属无效');
  if (requestId !== undefined && (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(requestId))) fail(400, '提交标识无效');
  const fingerprint = createHash('sha256').update(JSON.stringify(Object.entries(destination==='mine'?{...body,destination}:body).sort(([a],[b])=>a.localeCompare(b)))).digest('hex');
  const state = store.load();
    const allowed=['name','industry','region','customerSource','customerLevel','customerPhase','phone','email','notes','contacts','customerCode','taxNo','address','website','financePartnerId','customerTags','nextReviewDate','budget','cost'];
    if(Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'录入字段无效');
    const name=text(body.name,'客户名称');
    if(name.length>200)fail(400,'客户名称最多200字');
    return store.transaction(()=>{
      lock(store,actor,state);const current=store.load();
      if(destination==='mine'&&!canIntakeOwnCustomer(current,actor))fail(403,'没有建立本人专属客户的权限，需要客户录入及本人客户查看、维护权限；未改为录入公海');
      const row={id:nextId(),type:'customer',tenantId:actor.tenantId,ownerId:actor.id,deptId:actor.deptId,status:'active',customerPhase:'潜在客户',customerLevel:'一般客户',...body,name,customerPool:'公海',customerRevision:0};
      const permitted=writableFields(rulesFor(current,actor,row,'create'));
      if(!permitted.includes('name')||Object.keys(body).some(key=>!permitted.includes(key)))fail(403,'没有录入这些客户资料的权限');
      for(const key of ['budget','cost'])if(key in body && (typeof body[key]!=='number'||!Number.isFinite(body[key])||body[key]<0||body[key]>1e12))fail(400,'金额必须是有效非负数');
      for(const key of Object.keys(body).filter(key=>!['contacts','budget','cost'].includes(key)))if(typeof body[key]!=='string'||body[key].length>(key==='notes'?2000:200))fail(400,'客户字段格式无效');
      if (requestId) {
        const previous = store.db.prepare('SELECT target,detail FROM audit WHERE tenantId=? AND actor=? AND action IN (?,?) AND detail LIKE ?').get(actor.tenantId, actor.username, 'AI助手录入公海客户', 'AI助手录入本人客户', requestId + ':%');
        if (previous) {
          if (previous.detail !== requestId + ':' + fingerprint) fail(409, '同一次提交的内容已改变，请开始新的录入');
          if (!current.resources.some(r => r.id === previous.target && r.tenantId === actor.tenantId)) fail(409, '该录入已处理，但记录已被移除，请核查客户列表');
          return { id: previous.target, replayed: true };
        }
      }
      if(current.resources.some(item=>item.tenantId===actor.tenantId&&item.type==='customer'&&normalize(item.name)===normalize(name)))fail(409,'该客户已录入，请核对现有客户，避免重复录入');
      validateResourceBusiness(current,actor,row,body);
      row.customerAssignments=[{at:new Date().toISOString(),actor:actor.realName,action:'录入公海',fromName:'信息录入',toName:'公海',reason:'录入客户信息，等待销售人员捞取'}];
      if(destination==='mine') {
        store.put('resources',row);store.audit(actor,'录入公海客户',row.id,'按用户意图继续领取到本人');
        claimCustomer(store,store.load(),actor,row,0,'按用户意图录入并领取到我的客户');
        store.audit(actor,requestId?'AI助手录入本人客户':'录入本人客户',row.id,requestId?requestId+':'+fingerprint:'完成录入公海及本人领取');return {id:row.id};
      }
      store.put('resources',row);store.audit(actor,requestId?'AI助手录入公海客户':'录入公海客户',row.id,requestId?requestId+':'+fingerprint:'等待捞取');return {id:row.id};

    });
}

export function handleCrm({path,method,body,url,state,actor,store,send}) {
  if(path==='/api/crm/customers/intake'&&method==='POST') {
    send(intakeCustomer(store,actor,body));return true;
  }
  if(path==='/api/crm/customers'&&method==='GET') {
    const mode=url.searchParams.get('view')||'assignments';
    if(!['pool','assignments','contacts'].includes(mode))fail(400,'客户视图无效');
    const poolCategory=url.searchParams.get('poolCategory')||'all';
    if(!['all','general','won','quality'].includes(poolCategory))fail(400,'公海池分类无效');
    const q=normalize(url.searchParams.get('q'));
    const customers=state.resources.filter(r=>r.type==='customer'&&r.tenantId===actor.tenantId);
    let rows=customers.flatMap(row=>{
      const visible=projectResource(state,actor,row);
      if(mode==='pool' || mode==='assignments'&&!visible) {
        if(row.customerPool!=='公海'||row.status!=='active')return [];
        if(!visible&&!canClaim(state,actor,row))return [];
        // Public pool is a deliberate company discovery surface. Project only
        // basic identity through the claimant's own field policy, never contacts.
        const modes=visible?visible._access.fields:readableFields(rulesFor(state,actor,{...row,ownerId:actor.id,deptId:actor.deptId},'read'));
        const basic=Object.fromEntries(['name','customerCode','industry','region','customerLevel','customerPhase'].filter(k=>modes[k]==='full'&&useful(row[k])).map(k=>[k,row[k]]));
        const classification=Object.fromEntries(['customerLevel','customerPhase'].filter(k=>modes[k]==='full').map(k=>[k,row[k] || '']));
        if(mode==='pool'&&!matchesCustomerPoolCategory(classification,poolCategory))return [];
        return [{id:row.id,...basic,pool:'公海',revision:row.customerRevision||0,canClaim:canClaim(state,actor,row),canOpen:!!visible}];
      }
      if(!visible)return [];
      if(mode==='contacts')return Array.isArray(visible.contacts)?visible.contacts.map((contact,index)=>({id:`${row.id}:${index}`,customerId:row.id,customerName:visible.name || '授权客户',...contact,path:crmPath(row.id)})):[];
      const operation=customerOperationView(state,actor,row);
      return [{id:row.id,name:visible.name||'授权客户',industry:visible.industry,customerLevel:visible.customerLevel,customerPhase:visible.customerPhase,region:visible.region,nextReviewDate:visible.nextReviewDate,lastFollowUpAt:operation.recovery?.lastFollowUpAt,recycleAt:operation.recovery?.recycleAt,owner:operation.owner,pool:operation.pool,revision:operation.revision,canOpen:true,canClaim:operation.canClaim,...ownerActions(state,actor,row)}];
    });
    if(q)rows=rows.filter(r=>Object.entries(r).some(([k,v])=>!['id','revision','targets'].includes(k)&&typeof v==='string'&&normalize(v).includes(q)));
    rows = filterTableRows(rows, url);
    const page=Math.max(1,Number(url.searchParams.get('page'))||1),size=Math.max(1,Math.min(100,Number(url.searchParams.get('size'))||20));
    send({items:rows.slice((page-1)*size,page*size),total:rows.length});return true;
  }
  const ownership=/^\/api\/crm\/customers\/([^/]+)\/(ownership|claim|release|assign)$/.exec(path);
  if(ownership) {
    const id=decodeURIComponent(ownership[1]),action=ownership[2];
    if(action==='ownership'&&method==='GET') {
      const row=state.resources.find(r=>r.id===id&&r.tenantId===actor.tenantId&&r.type==='customer');
      if(!row)fail(404,'客户不存在');send(customerOperationView(state,actor,row));return true;
    }
    if(method!=='POST'||action==='ownership')fail(405,'不支持的操作');
    if(Object.keys(body).some(k=>!['revision','ownerId','reason'].includes(k)))fail(400,'归属操作参数无效');
    const result=store.transaction(()=>{
      lock(store,actor,state);const current=store.load();
      const row=current.resources.find(r=>r.id===id&&r.tenantId===actor.tenantId&&r.type==='customer');
      if(!row)fail(404,'客户不存在');
      if(!Number.isInteger(body.revision)||body.revision!==(row.customerRevision||0))fail(409,'客户归属已改变，请刷新后重试');
      const reason=text(body.reason,'变更原因');
      const permissions=ownerActions(current,actor,row);
      const next={...row,customerRevision:(row.customerRevision||0)+1};
      let label;
      if(action==='claim') {
        const claimed=claimCustomer(store,current,actor,row,body.revision,reason);
        return {id,revision:claimed.customerRevision,pool:claimed.customerPool,canOpen:!!projectResource(current,actor,claimed)};
      } else {
        if(!projectResource(current,actor,row))fail(404,'客户不存在或不可访问');
        if(action==='release') {
          if(!permissions.canRelease)fail(403,'无权释放该客户');
          if(current.hr_records.some(r=>r.tenantId===actor.tenantId&&r.customerId===id&&((r.type==='biz_opportunities'&&['draft','active'].includes(r.status))||(r.type==='biz_contracts'&&['signed','effective'].includes(r.status)))))fail(409,'客户仍有进行中商机或履行中的合同，请先完成业务或由负责人转交');
          next.customerPool='公海';label='释放至公海';
        } else {
          const target=permissions.targets.find(u=>u.id===body.ownerId);
          if(!permissions.canAssign||!target)fail(403,'目标负责人不在可分配范围');
          if(row.ownerId===target.id&&row.customerPool!=='公海')fail(409,'客户已经归属该负责人');
          next.ownerId=target.id;next.deptId=current.users.find(u=>u.id===target.id).deptId;next.customerPool='专属';label='分配 / 转交客户';
        }
      }
      const name=id=>current.users.find(u=>u.id===id&&u.tenantId===actor.tenantId)?.realName||'未分配';
      next.customerAssignments=[...(row.customerAssignments||[]),{at:new Date().toISOString(),actor:actor.realName,action:label,fromName:row.customerPool==='公海'?'公海':name(row.ownerId),toName:next.customerPool==='公海'?'公海':name(next.ownerId),reason}];
      store.put('resources',next);store.audit(actor,label,id,reason);
      return {id,revision:next.customerRevision,pool:next.customerPool,canOpen:!!projectResource(current,actor,next)};
    });send(result);return true;
  }
  const convert=/^\/api\/crm\/leads\/([^/]+)\/convert$/.exec(path);
  if(convert&&method==='POST') {
    if(Object.keys(body).some(k=>!['version','customerId','newCustomer'].includes(k)))fail(400,'转化参数无效');
    if(body.newCustomer!==undefined&&typeof body.newCustomer!=='boolean')fail(400,'新建客户选项无效');
    const result=store.transaction(()=>{
      lock(store,actor,state);const current=store.load(),module=moduleFor('leads');
      const row=current.hr_records.find(r=>r.id===decodeURIComponent(convert[1])&&r.type===module.type&&r.tenantId===actor.tenantId);
      const visible=row&&projectBusiness(current,actor,row,module);
      if(!visible)fail(404,'线索不存在');
      if(!businessRules(current,actor,row,'update').length)fail(403,'无权转化该线索');
      if(row.convertedOpportunityId) {
        if(body.customerId&&body.customerId!==row.convertedCustomerId)fail(409,'该线索已转化到其他客户');
        const existing=current.hr_records.find(r=>r.id===row.convertedOpportunityId&&r.tenantId===actor.tenantId);
        if(!existing||!projectBusiness(current,actor,existing,moduleFor('opportunities')))fail(403,'线索已转化，请联系商机负责人');
        return {customerId:row.convertedCustomerId,opportunityId:row.convertedOpportunityId};
      }
      if(!['draft','active'].includes(row.status)||row.version!==body.version)fail(409,'线索状态已改变，请刷新');
      for(const key of ['name','companyName','contactName','need','amount','dueDate','assigneeId'])if(!useful(visible[key]))fail(403,'线索资料未补全或不可见，不能转化');
      if(body.newCustomer===true&&body.customerId)fail(400,'请选择已有客户或新建客户');
      let customer;
      if(body.newCustomer===true) {
        if(current.resources.some(r=>r.type==='customer'&&r.tenantId===actor.tenantId&&normalize(r.name)===normalize(row.companyName)))fail(409,'企业已存在客户档案，请选择已有客户或联系客户管理员，避免重复建档');
        customer={id:nextId(),type:'customer',tenantId:actor.tenantId,ownerId:actor.id,deptId:actor.deptId,status:'active',name:visible.companyName};
        const fields=writableFields(rulesFor(current,actor,customer,'create'));
        if(!fields.includes('name'))fail(403,'没有客户建档权限，请选择已有客户');
        if(fields.includes('contacts'))customer.contacts=[{name:visible.contactName,...(useful(visible.contactPhone)?{phone:visible.contactPhone}:{}),...(useful(visible.contactEmail)?{email:visible.contactEmail}:{})}];
        if(fields.includes('customerSource')&&useful(visible.source))customer.customerSource=visible.source;
        if(fields.includes('customerPhase'))customer.customerPhase='潜在客户';
        if(fields.includes('customerCode'))customer.customerCode=`KH-${customer.id}`;
        validateResourceBusiness(current,actor,customer,{name:customer.name});
        store.put('resources',customer);current.resources.push(customer);
      } else {
        customer=current.resources.find(r=>r.id===body.customerId&&r.type==='customer'&&r.tenantId===actor.tenantId);
        if(!customer||!projectResource(current,actor,customer))fail(403,'请选择有权查看的客户');
      }
      if(customer.status!=='active'||customer.customerPool==='公海')fail(409,'请先激活或领取客户，再转化商机');
      const at=new Date().toISOString();
      const opportunity={id:nextId(),tenantId:actor.tenantId,type:'biz_opportunities',ownerId:actor.id,createdBy:actor.id,deptId:actor.deptId,assigneeId:visible.assigneeId,name:visible.name,customerId:customer.id,leadId:row.id,amount:visible.amount,dueDate:visible.dueDate,priority:useful(visible.priority)?visible.priority:'普通',stage:'需求确认',status:'draft',notes:visible.need,version:1,createdAt:at,updatedAt:at,files:[],memberIds:[],history:[{at,actor:actor.realName,action:'从销售线索转化'}]};
      const allowed=writable(businessRules(current,actor,opportunity,'create'),moduleFor('opportunities'));
      if(['name','customerId','amount','dueDate','assigneeId','priority','stage','notes'].some(k=>!allowed.includes(k)))fail(403,'无权创建包含这些资料的商机');
      store.put('hr_records',opportunity);
      store.put('hr_records',{...row,status:'converted',convertedCustomerId:customer.id,convertedOpportunityId:opportunity.id,version:row.version+1,updatedAt:at,history:[...(row.history||[]),{at,actor:actor.realName,action:'转化为客户商机'}]});
      store.audit(actor,'转化销售线索',row.id,opportunity.id);
      return {customerId:customer.id,opportunityId:opportunity.id};
    });send(result);return true;
  }
  if(path==='/api/crm/sales-summary'&&method==='GET') {
    const period=url.searchParams.get('period')||today().slice(0,7);
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))fail(400,'月份格式无效');
    const owner=url.searchParams.get('assigneeId')||actor.id;
    const all=key=>state.hr_records.filter(r=>r.type===moduleFor(key).type).map(r=>projectBusiness(state,actor,r,moduleFor(key))).filter(Boolean);
    const keys=['leads','salesactivities','opportunities','contracts','salestargets'];
    const visible=Object.fromEntries(keys.map(k=>[k,all(k)]));
    const ownerOf=r=>r.assigneeId||r.ownerId;
    const ownerIds=new Set([actor.id,...Object.values(visible).flat().map(ownerOf).filter(useful)]);
    const members=state.users.filter(u=>u.tenantId===actor.tenantId&&ownerIds.has(u.id)).map(u=>({id:u.id,name:u.realName}));
    const pick=rows=>rows.filter(r=>owner==='all'||ownerOf(r)===owner);
    const opportunities=pick(visible.opportunities).filter(r=>['draft','active'].includes(r.status));
    const contracts=pick(visible.contracts).filter(r=>['signed','effective','completed'].includes(r.status)&&r.signedDate?.startsWith(period));
    const activities=pick(visible.salesactivities);
    const completed=activities.filter(r=>r.status==='completed'&&r.completedAt?.startsWith(period));
    const targets=pick(visible.salestargets).filter(r=>r.period===period&&r.status==='approved');
    const sum=(rows,key)=>rows.reduce((s,r)=>s+(typeof r[key]==='number'?Math.round(r[key]*100):0),0)/100;
    const contractOwners=new Set(pick(visible.contracts).map(r=>r.id));
    let received=0;
    for(const plan of all('collections')) if(contractOwners.has(plan.contractId)&&plan.settlementSummary&&typeof plan.settlementSummary==='object') {
      const raw=state.hr_records.find(r=>r.id===plan.id&&r.tenantId===actor.tenantId);
      received+=collectionLedger(state,raw).payments.filter(p=>p.date?.startsWith(period)).reduce((s,p)=>s+Math.round(p.amount*100),0);
    }
    const pending=activities.filter(r=>['draft','active'].includes(r.status));
    const followups=pick(visible.opportunities).filter(r=>['draft','active'].includes(r.status)&&r.nextFollowUpDate&&r.nextFollowUpDate!=='***'&&r.nextFollowUpDate<=today());
    const dueLeads=pick(visible.leads).filter(r=>['draft','active'].includes(r.status)&&r.nextFollowUpDate&&r.nextFollowUpDate!=='***'&&r.nextFollowUpDate<=today());
    const entry=(r,key,date)=>({id:r.id,name:r.name||'授权事项',date,path:`/business/sales/${key}?recordId=${r.id}`});
    send({period,members,summary:{leads:pick(visible.leads).filter(r=>r.createdAt?.startsWith(period)).length,completedActivities:completed.length,visits:completed.filter(r=>r.activityType==='客户拜访').length,signed:sum(contracts,'amount'),received:received/100,target:sum(targets,'targetAmount'),visitTarget:sum(targets,'visitTarget'),pipeline:sum(opportunities,'amount'),weighted:opportunities.reduce((s,r)=>s+(typeof r.amount==='number'&&typeof r.winProbability==='number'?Math.round(r.amount*r.winProbability):0),0)/100},
      stages:['需求确认','方案沟通','报价','商务谈判'].map(stage=>({stage,count:opportunities.filter(r=>r.stage===stage).length,amount:sum(opportunities.filter(r=>r.stage===stage),'amount')})),
      due:[...pending.filter(r=>r.dueDate&&r.dueDate<=today()).map(r=>entry(r,'salesactivities',r.dueDate)),...followups.map(r=>entry(r,'opportunities',r.nextFollowUpDate)),...dueLeads.map(r=>entry(r,'leads',r.nextFollowUpDate))].sort((a,b)=>a.date.localeCompare(b.date)),
      scope:'仅汇总当前账号可见的数据。签约按签署月份及当前有效合同金额统计，终止合同不计入；实收按财务已记账收款扣除退款统计；目标只计已批准记录。商机金额为当前在途金额，概率由业务员填写。'});return true;
  }
  return false;
}

export function syncCrmActivity(state,actor,row,step,store) {
  if(row.type!=='biz_salesactivities'||step.key!=='complete')return;
  if(row.customerId) {
    const customer=state.resources.find(item=>item.id===row.customerId&&item.tenantId===actor.tenantId&&item.type==='customer');
    if(!customer||customer.customerPool==='公海')fail(409,'客户已回到公海，请先捞取再跟进');
    if(!writableFields(rulesFor(state,actor,customer,'update')).includes('name'))fail(403,'客户已转交，当前无权完成客户跟进');
  }
  const at=row.completedAt;
  for(const [key,id] of [['opportunities',row.opportunityId],['leads',row.leadId]]) {
    if(!id)continue;
    const module=moduleFor(key),parent=state.hr_records.find(r=>r.id===id&&r.type===module.type&&r.tenantId===actor.tenantId);
    if(!parent||!['draft','active'].includes(parent.status))continue;
    const fields=writable(businessRules(state,actor,parent,'update'),module);
    if(!fields.includes('nextFollowUpDate') || !fields.includes('notes') || (key==='opportunities' && !Array.isArray(projectBusiness(state,actor,parent,module)?.followups)))fail(403,'没有关联线索或商机的跟进维护权限，请联系负责人办理');
    store.put('hr_records',{...parent,nextFollowUpDate:row.nextFollowUpDate,version:parent.version+1,updatedAt:at,history:[...(parent.history||[]),{at,actor:actor.realName,action:'完成销售跟进',note:row.outcome}],...(key==='opportunities'?{followups:[...(parent.followups||[]),{id:nextId(),at,actor:actor.realName,contact:row.contactName,content:`${row.outcome}\n下一步：${row.nextAction}`,nextFollowUpDate:row.nextFollowUpDate}]}:{})});
  }
}
