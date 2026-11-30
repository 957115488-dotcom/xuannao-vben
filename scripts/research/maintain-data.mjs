import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { databaseConfig } from '../../apps/rbac-server/database-config.mjs';
import { MysqlDatabase } from '../../apps/rbac-server/mysql/database.mjs';
import { relationalStore } from '../../apps/rbac-server/relational/store.mjs';
import { nextId } from '../../apps/rbac-server/snowflake.mjs';
import { BUSINESS_MODULES, FLOWS, businessRules } from '../../apps/rbac-server/business-model.mjs';
import { validateResearch, checkResearchTransition } from '../../apps/rbac-server/research-rules.mjs';
import { validateExecution } from '../../apps/rbac-server/execution-rules.mjs';
import { validateQualityRelations, releaseGate } from '../../apps/rbac-server/quality-rules.mjs';

const apply=process.argv.includes('--apply'),tag='research-maintenance-20261130';
const db=new MysqlDatabase(databaseConfig().mysql),store=relationalStore(db,{materializeFiles:false});
const directory=new URL('../../.rbac-runtime/',import.meta.url);
mkdirSync(directory,{recursive:true});
try {
 const execute=()=>{
  if(db.prepare('SELECT id FROM audit WHERE action=? AND target=? LIMIT 1').get('维护研发业务资料',tag)) {
   console.log('This dataset has already been maintained; existing employee edits are preserved.');return;
  }
  const state=store.load(),now=new Date().toISOString(),admin=state.users.find(u=>u.username==='vben'&&u.enabled);
  assert(admin,'Administrator missing');
  const person=name=>{const u=state.users.find(u=>u.realName===name&&u.enabled&&u.tenantId===admin.tenantId);assert(u,`Missing employee ${name}`);return u;};
  const find=(type,name)=>{const r=state.hr_records.find(r=>r.type==='biz_'+type&&r.name===name&&r.tenantId===admin.tenantId);assert(r,`Missing ${type}: ${name}`);return r;};
  const additions=[],updates=[];
  const add=(key,name,owner,status,values={})=>{
   assert(!state.hr_records.some(r=>r.type==='biz_'+key&&r.name===name),'Existing record needs manual reconciliation: '+name);
   const u=person(owner),r={id:nextId(),type:'biz_'+key,tenantId:admin.tenantId,name,ownerId:u.id,assigneeId:u.id,deptId:u.deptId,createdBy:admin.id,status,version:1,createdAt:now,updatedAt:now,memberIds:[],files:[],history:[{at:now,actor:admin.realName,action:'业务资料补录',note:'按产品研发排期维护业务记录；构建与运行信息采用人工登记。'}],assignmentHistory:[{at:now,actor:admin.realName,from:'',to:u.id,fromName:'未指派',toName:u.realName}],...values};
   additions.push(r);return r;
  };
  const update=(row,values)=>{const r={...row,...values,version:row.version+1,updatedAt:now,history:[...(row.history||[]),{at:now,actor:admin.realName,action:'维护研发资料',note:'整理业务描述、研发排期和实际责任分工；保留原办理记录。'}]};updates.push(r);return r;};
  const teams=[
   {product:'需求协作平台',pm:'丁芷宁',lead:'朱琳',fe:['叶承泽','徐婷','赵明轩'],be:['沈书宁','韩子墨','马强'],qa:['唐沐阳','宋知夏'],ops:'周予安',req:['反馈去重与需求归并','需求优先级评分与版本规划']},
   {product:'团队知识平台',pm:'魏景川',lead:'吴迪',fe:['孙雨桐','郑文昊','王若溪'],be:['杨清和','何嘉禾','吕晨曦'],qa:['邓逸飞','方星禾'],ops:'李彦',req:['统一检索与权限过滤','知识版本与过期提醒']},
   {product:'数据运营平台',pm:'姚若宁',lead:'黄敏',fe:['李景行','冯诗涵','蒋亦辰'],be:['朱安然','秦修远','吴映雪'],qa:['白语晴','杜怀瑾','顾承安'],ops:'马化',req:['指标字典与口径审批','异常订阅与告警降噪']},
  ];
  for(const team of teams){
   team.members=[team.pm,team.lead,...team.fe,...team.be,...team.qa,team.ops].map(n=>person(n).id);
   const product=find('productportfolio',team.product);team.productId=product.id;
   update(product,{assigneeId:person(team.pm).id,memberIds:[...new Set([...(product.memberIds||[]),...team.members])]});
   team.requirements=team.req.map((name,i)=>{const row=find('requirements',name);return update(row,{source:['客户成功周会与产品需求访谈','产品规划评审与使用反馈'][i],assigneeId:person(team.pm).id,memberIds:[...new Set([...(row.memberIds||[]),...team.members])],dueDate:team.product==='需求协作平台'?(i?'2026-12-18':'2026-12-11'):'2026-12-18'});});
  }
  // Keep these handoff states intact: downstream work must expose the real pending gate.
  const envs=[
   ['共享开发环境','开发','dev-rd-01','4 vCPU / 8 GiB；独立开发命名空间；分支服务按需启停；数据库与缓存禁止复用生产实例。','周予安'],
   ['集成测试环境','测试','qa-rd-01','8 vCPU / 16 GiB；每日重置脱敏业务数据；用于接口联调、权限与回归测试。','周予安'],
   ['发布预检环境','预发布','staging-rd-01','双应用实例；配置结构与生产一致；使用隔离的业务数据；发布前执行冒烟和回滚检查。','李彦'],
   ['业务生产环境','生产','prod-rd-01','双应用实例与健康探针；数据库独立备份；仅值班运维可操作；变更须关联版本与部署审批。','马化'],
  ].map(([name,category,address,configuration,owner])=>add('environments',name,owner,'active',{category,address,configuration,recovery:'保留最近两个制品版本；数据库每日全量备份并保存变更前快照；先恢复应用再核对登录、权限与核心读写。',notes:'环境台账采用内部资产标识维护；接入地址与监控由运维现场核对，系统不保存口令。'}));
  const req=teams[0].requirements[0],a=teams[0],b=teams[1],c=teams[2];
  const release=(team,name,code,status,dueDate,requirements)=>add('releases',name,team.lead,status,{code,dueDate,requirementIds:requirements.map(r=>r.id),defectIds:[],scope:requirements.map(r=>r.name).join('；'),rollback:'关闭本版本功能开关，切换上一稳定制品；恢复前保留数据库快照，逐项核对登录、数据归属和核心业务查询。',memberIds:team.members});
  const r1=release(a,'需求协作平台 2.3.0 · 反馈归并','REQ-2.3.0','published','2026-11-27',[req]);
  const r2=release(a,'需求协作平台 2.3.1 · 归并体验优化','REQ-2.3.1','draft','2026-12-11',[req]);
  const r3=release(b,'团队知识平台 1.6.0 · 权限检索','KNOW-1.6.0','draft','2026-12-18',b.requirements);
  const r4=release(c,'数据运营平台 0.9.0 · 指标口径','DATA-0.9.0','draft','2026-12-25',c.requirements);
  const iteration=(team,name,r,status,startDate,dueDate,objective)=>add('iterations',name,team.lead,status,{productId:team.productId,releaseId:r.id,startDate,dueDate,capacityHours:240,objective,memberIds:team.members});
  const i1=iteration(a,'需求协作 · 11月反馈归并迭代',r1,'completed','2026-11-16','2026-11-27','完成反馈归并、撤销、来源追踪与权限回归；交付 2.3.0。');
  i1.retrospective='归并与撤销链路已覆盖；大批量来源列表出现性能波动，拆入下一迭代，后续将性能检查前移到合并前。';
  const i2=iteration(a,'需求协作 · 12月首期体验优化',r2,'active','2026-11-30','2026-12-11','降低来源列表查询耗时，补齐重复提交幂等校验与异常提示。');
  const i3=iteration(b,'团队知识 · 12月权限检索排期',r3,'draft','2026-12-01','2026-12-18','先完成产品交接，再实施权限过滤、版本索引与过期提醒。');
  i3.notes='统一检索需求的研发交接尚未完成，排期暂不启动；知识版本提醒需补齐方案评审与交接。';
  const i4=iteration(c,'数据运营 · 指标口径首期排期',r4,'draft','2026-12-07','2026-12-25','指标字典与口径审批优先；异常订阅在产品需求批准后进入实施。');
  i4.notes='指标口径需求待产品批准，异常订阅仍在需求整理阶段；审批完成前仅进行设计准备。';
  const design=(team,requirement,name,owner,status,architecture,interfaces)=>add('techdesigns',name,owner,status,{requirementId:requirement.id,revision:'1.0',architecture,interfaces,security:'接口统一校验租户、数据归属与岗位权限；日志不记录敏感正文；写入采用幂等键并记录变更轨迹。',testing:'覆盖正常、越权、并发重试与边界输入；对关键查询增加性能基线，回归包含前后端联合验证。',risks:'关注存量数据兼容与并发更新；先以功能开关小范围验证，再放开入口。',decision:status==='approved'?'设计可实施；保留并发控制及回滚开关，按评审清单补齐回归。':'待技术负责人和测试负责人核对接口边界及验收范围。',memberIds:[person(team.lead).id,person('胡军').id]});
  const d1=design(a,req,'反馈归并 · 事务与来源追踪设计','沈书宁','approved','归并主记录、来源映射和审计事件分层存储；写操作在一个事务内完成，撤销操作恢复原始关联。','POST /feedback/merge；POST /feedback/merge/{id}/revert；GET /feedback/{id}/sources，统一返回版本号。');
  const d2=design(a,req,'反馈来源 · 分页查询与幂等校验设计','韩子墨','approved','来源映射使用游标分页与复合索引；提交令牌限定租户和业务动作，重复请求返回已有结果。','GET /feedback/{id}/sources?cursor=；写入请求携带 requestId 与 version。');
  const d3=design(b,b.requirements[0],'统一检索 · 权限过滤与索引设计','杨清和','pending','知识索引按租户隔离；先计算可见知识集合再召回；正文摘要在权限过滤后生成。','GET /knowledge/search；POST /knowledge/index/rebuild；权限变更触发增量索引。');
  const d4=design(c,c.requirements[0],'指标字典 · 口径版本与审批设计','朱安然','draft','指标元数据、口径版本和审批记录独立存储；发布指针仅指向已批准的版本。','GET /metrics/catalog；POST /metrics/{id}/versions；POST /metrics/{id}/submit。');
  const tasks=[];
  const task=(team,it,r,requirement,design,name,owner,status,hours,progress,notes)=>{
   const x=add('tasks',name,owner,status,{requirementId:requirement.id,releaseId:r.id,iterationId:it.id,...(design?{designId:design.id}:{}),startDate:it.startDate,dueDate:it.dueDate,estimatedHours:hours,actualHours:Math.round(hours*progress/100),progress,notes,memberIds:[person(team.pm).id,...team.qa.map(n=>person(n).id)]});tasks.push(x);return x;
  };
  const t1=task(a,i1,r1,req,d1,'实现反馈归并事务与撤销接口','沈书宁','completed',32,100,'处理重复来源与撤销恢复，补齐事务回滚和权限校验。');
  const t2=task(a,i1,r1,req,d1,'实现归并确认抽屉与来源追踪','徐婷','completed',24,100,'显示保留记录、来源列表与变更摘要；提交前提示不可见来源。');
  const t3=task(a,i1,r1,req,d1,'补齐反馈归并审计与幂等校验','马强','completed',20,100,'同一请求不重复写入；审计保留归并前后关联及操作人。');
  const t4=task(a,i1,r1,req,d1,'完善撤销归并的权限提示','赵明轩','completed',12,100,'无权限时显示原因；并发版本过期提示刷新。');
  const t5=task(a,i2,r2,req,d2,'优化大批量来源列表查询','韩子墨','active',24,45,'补充租户、主记录与创建时间组合索引，按游标读取。');
  const t6=task(a,i2,r2,req,d2,'增加归并请求重复提交保护','叶承泽','active',20,30,'按钮加载态与请求标识统一，网络重试保持同一请求标识。');
  const t7=task(a,i2,r2,req,d2,'调整来源列表分页与空态文案','赵明轩','draft',16,0,'分页接口稳定后完成联调；空态区分暂无来源与无访问权限。');t7.dependsOnId=t5.id;
  const t8=task(a,i2,r2,req,d2,'补充撤销操作的并发回归接口','马强','review',16,100,'接口逻辑与单元回归已完成，等待技术负责人验收。');
  for(const [name,owner,requirement,hours]of [
   ['实现知识检索的权限过滤','杨清和',b.requirements[0],32],['实现检索页与引用来源展示','孙雨桐',b.requirements[0],24],['建立知识版本增量索引','何嘉禾',b.requirements[1],28],['增加过期知识提示与版本切换','王若溪',b.requirements[1],20],
  ])task(b,i3,r3,requirement,requirement.id===b.requirements[0].id?d3:null,name,owner,'draft',hours,0,'排期已确认，待产品交接完成后启动实施。');
  for(const [name,owner,requirement,hours]of [
   ['实现指标字典与口径版本存储','朱安然',c.requirements[0],32],['实现指标口径审批页面','李景行',c.requirements[0],24],['设计异常订阅去重与静默策略','秦修远',c.requirements[1],28],['实现订阅条件表单与预览','冯诗涵',c.requirements[1],20],
  ])task(c,i4,r4,requirement,requirement.id===c.requirements[0].id?d4:null,name,owner,'draft',hours,0,'产品需求审批完成后再进入开发；先核对输入边界与验收口径。');
  const tc=(team,requirement,name,owner,status,steps,expected)=>add('testcases',name,owner,status,{requirementId:requirement.id,steps,expected,memberIds:[person('胡军').id,person(team.lead).id]});
  const cases=[
   tc(a,req,'反馈归并 · 来源保留与撤销恢复','唐沐阳','approved','选择两条同类反馈执行归并；检查来源记录；执行撤销后重新打开两条反馈。','归并后来源完整且无重复；撤销后原记录和关联均恢复。'),
   tc(a,req,'反馈归并 · 跨租户与越权访问','宋知夏','approved','使用其他租户账号和未参与产品的账号分别查询来源、提交归并及撤销请求。','接口拒绝越权请求，页面不暴露反馈正文和来源标识。'),
   tc(a,req,'反馈归并 · 并发与重复提交','唐沐阳','approved','两个窗口读取同一版本；重复提交同一请求；再用旧版本执行撤销。','同一请求只生成一次变更；旧版本提示刷新，事务中无孤立来源记录。'),
   tc(b,b.requirements[0],'知识检索 · 权限变更后的召回隔离','邓逸飞','draft','分别授予和撤销知识可见权限；刷新索引后用相同关键词检索。','只返回当前可见知识；撤权后标题、摘要和引用均不可见。'),
   tc(b,b.requirements[1],'知识版本 · 过期提醒与默认版本','方星禾','draft','将知识设为到期；查看搜索与详情；发布新版本后再次检索。','过期版本明确标识且不作为默认答案；新版本发布后替换默认引用。'),
   tc(c,c.requirements[0],'指标口径 · 未批准版本发布拦截','白语晴','draft','创建新口径版本；未审批时尝试发布；退回修改后再次提交。','未批准口径不可对外发布；修改与审批轨迹可追溯。'),
   tc(c,c.requirements[1],'异常订阅 · 静默窗口与恢复通知','杜怀瑾','draft','连续触发同一指标异常；进入静默窗口；恢复正常后再次触发。','静默期间无重复通知；恢复后结束原事件，新异常生成独立事件。'),
  ];
  const defect=add('defects','撤销归并后来源数量未刷新','沈书宁','completed',{taskId:t1.id,foundReleaseId:r1.id,fixReleaseId:r1.id,severity:'一般',environment:envs[1].name,steps:'归并两条反馈后在详情执行撤销，再返回来源列表。',expected:'立即显示恢复后的来源数量。',actualResult:'页面保留撤销前的缓存计数，刷新后恢复。',regressionResult:'通过',memberIds:[person('唐沐阳').id,person('胡军').id],notes:'撤销成功后清理详情和列表计数缓存，已覆盖返回列表与重复撤销。'});r1.defectIds=[defect.id];
  const run=(testcase,release,owner,result,status,actualResult,defectId)=>add('testruns',`${release.code} · ${testcase.name} · ${result==='失败'?'首轮':release===r1?'回归':'首轮'}`,owner,status,{testcaseId:testcase.id,releaseId:release.id,result,environment:envs[1].name,actualResult,...(defectId?{defectId}:{}),...(status==='completed'?{caseSnapshot:{id:testcase.id,version:testcase.version,name:testcase.name,steps:testcase.steps,expected:testcase.expected,requirementId:testcase.requirementId},executedAt:now,executionSequence:1000+additions.length}:{}),memberIds:[person('胡军').id]});
  const failed=run(cases[0],r1,'唐沐阳','失败','completed','撤销后来源记录恢复，但页面计数缓存未刷新。',defect.id);defect.testRunId=failed.id;
  for(const testcase of cases.slice(0,3))run(testcase,r1,person('唐沐阳').id===testcase.ownerId?'唐沐阳':'宋知夏','通过','completed',testcase.expected);
  for(const testcase of cases.slice(0,3))run(testcase,r2,person('唐沐阳').id===testcase.ownerId?'唐沐阳':'宋知夏','未执行','draft','等待 2.3.1 提测制品与开发自测清单。');
  add('defects','来源列表翻页后选中项未清空','叶承泽','active',{taskId:t6.id,foundReleaseId:r2.id,fixReleaseId:r2.id,severity:'一般',environment:envs[0].name,steps:'勾选一条来源后切换到下一页，再打开归并确认。',expected:'翻页清除旧选择，确认内容只包含当前选择。',actualResult:'确认区仍保留上一页选择。',regressionResult:'待回归',memberIds:[person('宋知夏').id],notes:'修复选择状态与分页游标的同步，回归需覆盖返回上一页。'});
  add('defects','来源查询排序在同毫秒写入时不稳定','韩子墨','draft',{taskId:t5.id,foundReleaseId:r2.id,fixReleaseId:r2.id,severity:'严重',environment:envs[1].name,steps:'批量写入相同时间戳来源，连续翻页并比对数量。',expected:'以时间和主键组合排序，分页无遗漏和重复。',actualResult:'仅按时间排序时出现重复来源。',regressionResult:'待回归',memberIds:[person('唐沐阳').id],notes:'增加主键作为排序与游标的第二条件。'});
  r2.defectIds=additions.filter(r=>r.type==='biz_defects'&&r.fixReleaseId===r2.id).map(r=>r.id);
  const recordedRuns=additions.filter(r=>r.type==='biz_testruns'&&r.status==='completed');
  for(const [index,record]of recordedRuns.entries())record.executedAt=record.result==='失败'?'2026-11-26T08:20:00.000Z':`2026-11-27T09:${String(index*10).padStart(2,'0')}:00.000Z`;
  const commit=createHash('sha1').update('req-platform/2.3.0/merge-transaction').digest('hex');
  const cr=add('codereviews','反馈归并 · 事务与撤销代码评审','沈书宁','approved',{taskId:t1.id,designId:d1.id,repositoryUrl:'https://git.xuannao.invalid/products/requirements',branch:'release/2.3.0',commit,findings:'核对租户过滤、事务边界、重复提交、撤销恢复与日志脱敏；缓存刷新问题已纳入修复。',decision:'相关问题已处理，允许进入构建与安全检查。',memberIds:[person('朱琳').id,person('胡军').id],notes:'仓库地址仅作台账占位，未连接外部代码平台；提交标识须在接入平台时核对。'});
  add('codereviews','反馈来源 · 分页接口代码评审','韩子墨','draft',{taskId:t5.id,designId:d2.id,repositoryUrl:cr.repositoryUrl,branch:'feature/source-cursor',commit:createHash('sha1').update('source-cursor').digest('hex'),findings:'待核对同毫秒记录排序、游标失效与组合索引命中情况。',decision:'待完成开发自测后提交。',memberIds:[person('朱琳').id,person('胡军').id],notes:cr.notes});
  const build=(number,result,securityResult,status,evidence)=>add('buildruns',`需求协作 2.3.0 · 构建 ${number}`,'周予安',status,{releaseId:r1.id,reviewId:cr.id,runNumber:number,commit,result,securityResult,artifact:`requirements-platform/2.3.0/${number}`,checksum:'sha256:'+createHash('sha256').update(number+commit).digest('hex'),evidence,memberIds:[person('朱琳').id,person('胡军').id],notes:'人工补录的构建台账；制品与校验值用于业务关联，外部制品库尚未接入。'});
  build('REQ-20261126-01','失败','不通过','draft','依赖检查发现锁文件与清单不一致，未进入部署；待修正后重新构建。');
  const successful=build('REQ-20261127-02','成功','通过','completed','依赖锁定、静态检查、单元回归与制品完整性检查已登记；对应代码评审及测试执行可追溯。');
  const deploy=(name,environment,status)=>add('deployments',name,'周予安',status,{releaseId:r1.id,buildId:successful.id,environmentId:environment.id,dueDate:'2026-11-27',procedure:'确认制品与校验值；备份数据库；先部署单实例并做健康检查，再逐步切换；验证后保留回滚版本。',rollback:'关闭归并入口，切回上一稳定制品，核对来源数量与事务日志；必要时按备份恢复业务记录。',execution:'按发布清单登记双实例切换，健康检查与核心接口验证完成。',verification:'登录、反馈查询、归并、撤销及越权访问检查已记录；来源数量与数据库一致。',memberIds:[person('马化').id,person('胡军').id,person('朱琳').id],notes:'人工维护发布记录；此操作不执行真实服务器部署。'});
  deploy('需求协作 2.3.0 · 预发布验证',envs[2],'completed');
  const production=deploy('需求协作 2.3.0 · 生产发布',envs[3],'completed');
  Object.assign(r1,{deploymentId:production.id,deploymentRecord:'生产部署关联 REQ-20261127-02；保留上一版本制品与数据库备份。',verification:'发布后核心操作、权限隔离及来源数量检查完成。',publishedAt:'2026-11-27T12:30:00.000Z'});
  const improvement=add('improvements','将来源查询性能检查纳入合并前检查','唐沐阳','active',{source:'质量分析',iterationId:i2.id,taskId:t5.id,problem:'来源数据超过五千条时缺少统一性能门槛，问题发现偏晚。',target:'一万条来源查询 P95 控制在 500ms 内；覆盖并发翻页与相同时间戳数据。',dueDate:'2026-12-11',memberIds:[person('韩子墨').id,person('胡军').id]});
  add('improvements','完善权限变更后的检索回归清单','邓逸飞','draft',{source:'迭代复盘',iterationId:i3.id,problem:'只检查列表隐藏不足以确认索引中的摘要与引用已撤权。',target:'覆盖角色撤销、成员退出、文档归档三类变更的索引与详情权限。',dueDate:'2026-12-18',memberIds:[person('杨清和').id,person('胡军').id]});
  const alarm=add('improvements','补齐连接池耗尽告警与值班处置卡','李彦','review',{source:'线上故障',problem:'告警只覆盖错误率，连接等待队列增长未提前发现。',target:'连接使用率超过 80% 持续三分钟预警；处置卡明确限流、扩容与恢复验证。',dueDate:'2026-12-04',result:'连接使用率、等待时长和队列长度已纳入告警清单，待运维负责人复核。',memberIds:[person('马化').id]});
  add('incidents','反馈来源查询耗时升高','周予安','completed',{releaseId:r1.id,environmentId:envs[3].id,severity:'P2',occurredAt:'2026-11-27T13:10:00.000Z',impact:'来源明细加载变慢，归并与撤销写操作未中断；影响集中在来源较多的反馈。',recovery:'限制大批量展开并调整查询超时，明细查询恢复。',rootCause:'来源表过滤条件缺少匹配的组合索引，批量查询扫描行数偏高。',resolution:'短期限制批量查询；后续通过游标分页与组合索引优化，增加性能门槛。',improvementId:improvement.id,memberIds:[person('韩子墨').id,person('马化').id]});
  add('incidents','发布后连接等待队列告警复核','李彦','review',{releaseId:r1.id,environmentId:envs[3].id,severity:'P3',occurredAt:'2026-11-28T02:20:00.000Z',impact:'定时任务与查询高峰重叠，连接等待增加，未出现业务数据丢失。',recovery:'错开定时任务执行窗口并限制并发，连接等待恢复。',rootCause:'连接池监控缺少排队时长指标，定时任务并发配置未与业务高峰协调。',resolution:'新增队列与等待时长告警，提交值班处置卡复核。',improvementId:alarm.id,memberIds:[person('马化').id]});
  for(const [team,name,owner,priority,impact,solution,taskId]of [
   [a,'来源映射表缺少组合索引','韩子墨','高','大批量来源查询扫描行数增加，影响分页响应。','补齐租户、主记录、时间及主键组合索引；使用游标分页。',t5.id],
   [a,'归并页面状态逻辑分散','叶承泽','中','加载态、选择态和错误提示分别维护，翻页时容易出现不同步。','抽取归并表单状态与请求控制，统一处理分页、取消和重试。',t6.id],
   [b,'知识索引重建缺少断点续跑','吕晨曦','中','全量重建失败后重复扫描已完成内容，延长恢复时间。','按租户和版本记录游标，补齐重试次数与失败清单。',null],
   [c,'指标口径缺少统一变更差异展示','吴映雪','低','口径审批时难以定位本次修改点。','定义字段级差异结构，在审批详情展示新增、删除和修改项。',null],
  ])add('techdebts',name,owner,taskId?'active':'draft',{productId:team.productId,priority,impact,solution,dueDate:team===a?'2026-12-11':'2026-12-25',...(taskId?{taskId}:{}),memberIds:[person(team.lead).id]});

  const cleanupIds=['914912820045292334','914912820045292330','914912820045292325','914925512411848705','914911389816988197'];
  const removed=cleanupIds.map(id=>state.hr_records.find(r=>r.id===id)).filter(Boolean);
  assert.equal(removed.length,5,'Expected the five identified retired UI fixtures');
  for(const row of removed)assert(['cancelled','inactive'].includes(row.status)&&row.history?.some(h=>/验收/.test(h.note||'')),'Only retired verification records may be cleaned');
  const references=(row,ids)=>Object.entries(row).some(([key,value])=>(key.endsWith('Id')&&ids.includes(value))||(key.endsWith('Ids')&&Array.isArray(value)&&value.some(id=>ids.includes(id))));
  assert(![...state.resources,...state.hr_records].some(r=>!cleanupIds.includes(r.id)&&references(r,cleanupIds)),'Retired fixtures have live references');
  const after={...state,hr_records:[...state.hr_records.filter(r=>!cleanupIds.includes(r.id)&&!updates.some(u=>u.id===r.id)),...updates,...additions]};
  const all=new Map([...after.resources,...after.hr_records].map(r=>[r.id,r]));
  for(const row of [...additions,...updates]){
   const module=BUSINESS_MODULES.find(m=>m.type===row.type);assert(module);
   assert([...new Set(FLOWS[module.flow].flatMap(f=>[f.from,f.to])),'cancelled'].includes(row.status),'Invalid status '+row.name);
   for(const f of module.fields){
    if(f.required)assert(row[f.key]!==undefined&&row[f.key]!==null&&row[f.key]!=='',`${row.name}: missing ${f.key}`);
    if(f.options&&row[f.key])assert(f.options.includes(row[f.key]),`${row.name}: invalid ${f.key}`);
    if(['relation','relations'].includes(f.kind))for(const id of f.kind==='relations'?(row[f.key]||[]):row[f.key]?[row[f.key]]:[])assert(all.has(id),`${row.name}: orphan ${f.key}`);
   }
   validateResearch(after,row,row);validateExecution(after,row);validateQualityRelations(after,row);
   const actor=state.users.find(u=>u.id===row.assigneeId);assert(actor&&businessRules(after,actor,row,'read').length,'Assignee cannot read '+row.name);
  }
  releaseGate(after,r1);
  for(const deployment of additions.filter(r=>r.type==='biz_deployments'))checkResearchTransition(after,deployment,{key:'verify'});
  for(const iteration of additions.filter(r=>r.type==='biz_iterations'&&r.status==='completed'))checkResearchTransition(after,iteration,{key:'approve'});
  for(const incident of additions.filter(r=>r.type==='biz_incidents'&&['review','completed'].includes(r.status)))checkResearchTransition(after,incident,{key:'approve'});
  const counts=BUSINESS_MODULES.filter(m=>m.area==='research').map(m=>({module:m.key,title:m.title,total:after.hr_records.filter(r=>r.type===m.type).length,statuses:Object.fromEntries([...new Set(after.hr_records.filter(r=>r.type===m.type).map(r=>r.status))].map(status=>[status,after.hr_records.filter(r=>r.type===m.type&&r.status===status).length]))}));
  const report={applied:apply,maintainedAt:now,added:additions.length,updated:updates.length,cleaned:removed.length,participants:[...new Set(teams.flatMap(t=>t.members))].length,counts,created:additions.map(({id,type,name,status,assigneeId})=>({id,type,name,status,assigneeId}))};
  if(apply){
   const backup=`research-maintenance-before-${now.replaceAll(':','-')}.json`;
   writeFileSync(new URL(backup,directory),JSON.stringify({tag,records:[...removed,...state.hr_records.filter(r=>updates.some(u=>u.id===r.id))],createdIds:additions.map(r=>r.id)},null,2));
   for(const row of removed)store.remove('hr_records',row.id);
   // Insert references in construction order. Only the small number of forward
   // links are attached on a second pass, respecting the existing foreign keys.
   const newIds=new Set(additions.map(r=>r.id));
   for(const row of updates)store.put('hr_records',row);
   const inserted=new Set();
   for(const row of additions){const initial=structuredClone(row);for(const [key,value]of Object.entries(initial)){
    if(key.endsWith('Id')&&newIds.has(value)&&!inserted.has(value)&&value!==row.id)delete initial[key];
    if(key.endsWith('Ids')&&Array.isArray(value))initial[key]=value.filter(id=>!newIds.has(id)||inserted.has(id));
   }store.put('hr_records',initial);inserted.add(row.id);}
   for(const row of additions)store.put('hr_records',row);
   store.audit(admin,'维护研发业务资料',tag,`新增 ${additions.length} 条、维护 ${updates.length} 条、清理 ${removed.length} 条已结束的页面验收记录；无外部构建或部署操作。`);
  }
  writeFileSync(new URL(apply?'research-maintenance-applied.json':'research-maintenance-preview.json',directory),JSON.stringify(report,null,2));
  console.log(JSON.stringify({...report,created:undefined},null,2));
 };
 if(apply)store.transaction(execute);else execute();
}finally{db.close();}
