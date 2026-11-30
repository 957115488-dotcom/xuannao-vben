import { ACTIONS, FIELDS, TYPES } from './engine.mjs';
import { OA_ACTIONS, OA_FIELDS } from './oa-model.mjs';
import { BUSINESS_ACTIONS, BUSINESS_FIELDS } from './business-model.mjs';

const read = ['read'];
const edit = ['read', 'create', 'update', 'export'];
const review = [...edit, 'approve'];
const fields = type => TYPES.includes(type) ? FIELDS : Object.keys(OA_FIELDS[type] || BUSINESS_FIELDS[type] || {});
export function positionPolicy(type, scope, actions, hidden = []) {
  const allowed = TYPES.includes(type) ? ACTIONS : OA_ACTIONS[type] || BUSINESS_ACTIONS;
  if (!fields(type).length) throw new Error(`Unknown policy type: ${type}`);
  return { scope, deptIds: [], actions: actions.filter(a => allowed.includes(a)), fields: Object.fromEntries(fields(type).map(f => [f, { read: hidden.includes(f) ? 'hidden' : 'full', write: !hidden.includes(f) && actions.some(a => !['read', 'export'].includes(a)) }])) };
}
const biz = words => words.split(' ').filter(Boolean).map(x => `biz_${x}`);
const product = biz('productportfolio productroadmaps userresearch competitoranalyses productfeedback requirements productdocs productprototypes productreviews producthandoffs productexperiments productretrospectives');
const engineering = biz('requirements iterations techdesigns tasks codereviews testcases testruns defects buildruns releases incidents techdebts improvements');
const developer = biz('tasks techdesigns codereviews buildruns defects incidents techdebts improvements producthandoffs');
const quality = biz('testcases testruns defects');
const operations = biz('environments deployments releases incidents operationhandovers');
const delivery = biz('projectinitiations milestones deliverytasks risks changes acceptances operationhandovers projectcloseouts deliveryissues');
const sales = biz('leads salesactivities opportunities quotes contracts contractamendments discountrequests saleshandoffs invoices collections customercare');
const requests = biz('purchases requisitions services meetings seals');
const masters = biz('rooms supplies sealregister');
const office = biz('rooms supplies sealregister assets services meetings seals requisitions handovers officedocuments officecontracts');
const procurement = biz('suppliers purchases');
const personnel = Object.keys(OA_FIELDS).filter(t => !['oa_payroll', 'oa_recruitment'].includes(t));
const privateEmployeeFields = ['idNumber', 'bankCard', 'birthDate', 'residence', 'emergencyContact', 'emergencyContactPhone'];

// This is an explicit, one-off configuration plan, never a startup migration.
// Re-running only touches the named tenant's enabled employee accounts and these roles.
export function buildPositionPermissions(state, tenantId, allocateId) {
  const originals = state.roles.filter(r => r.tenantId === tenantId);
  const roles = new Map();
  const role = (code, name, description, build) => {
    const old = originals.find(r => (r.code || r.id) === code);
    const result = { ...(old || {}), id: old?.id || allocateId(), tenantId, code, name, description, enabled: true, system: false, policies: {} };
    const add = (types, scope, actions, hidden = []) => { for (const type of types) result.policies[type] = positionPolicy(type, scope, actions, hidden); };
    build(add, result);
    roles.set(code, result);
    return result;
  };
  const existing = code => {
    const r = originals.find(r => (r.code || r.id) === code);
    if (!r) throw new Error(`Required existing role missing: ${code}`);
    const copy = structuredClone(r);
    // Old roles predate several business fields. Professional policies must include
    // the current field schema or monetary/workflow checks will reject valid actions.
    copy.policies = Object.fromEntries(Object.entries(copy.policies || {}).filter(([type,p]) => fields(type).length && p.scope !== 'none' && p.actions?.length).map(([type,p]) => [type, { ...positionPolicy(type,p.scope,p.actions), deptIds:p.deptIds || [] }]));
    roles.set(code, copy);
    return roles.get(code);
  };
  role('staff', '普通成员', '员工自助：本人档案、考勤、请假、工资条、培训、服务申请及报销；无专业业务办理或审批权限。', add => {
    add(['oa_employee','oa_attendance','oa_leave','oa_payroll','oa_contract','oa_training','oa_onboarding','oa_offboarding','oa_performance','oa_self_service','oa_notice'], 'self', read);
    add(['oa_leave'], 'self', ['read','create']);
    add(['oa_attendance','oa_self_service'], 'self', ['read','create','update']);
    add(['oa_organization','oa_job_grade','oa_performance_standard'], 'all', read);
    add(['fin_bill'], 'self', edit);
    add(['fin_partner'], 'self', ['read','update']);
    add(['fin_subject'], 'all', read);
    add(requests, 'self', edit);
    add([...masters, 'biz_officedocuments'], 'all', read);
    add(['biz_assets','biz_handovers'], 'self', read);
  });
  role('manager', '部门负责人', '本部门及下属部门的人员与考勤查看、请假审批、绩效和培训管理、办公申请审批；专业业务审批由岗位负责人角色单独授予。', add => {
    add(['oa_employee'], 'dept_tree', read, privateEmployeeFields);
    add(['oa_attendance','oa_onboarding','oa_offboarding','oa_recruitment'], 'dept_tree', read);
    add(['oa_leave'], 'dept_tree', ['read','approve','export']);
    add(['oa_performance','oa_training','oa_performance_standard'], 'dept_tree', edit);
    add(['oa_notice'], 'dept_tree', edit);
    add(['fin_budget'], 'dept_tree', read);
    add(requests, 'dept_tree', ['read','approve','export']);
  });
  role('job-technical-reader', '产品研发协作查看', '产品、研发和交付的需求与研发成果共享只读；环境、生产部署及客户财务资料不在共享范围。', add => {
    add([...product,...engineering], 'all', read);
    add(['project'], 'self', read, ['budget','cost']);
  });
  const job = (key, name, types, leadTypes = types) => {
    role(`job-${key}`, name, '办理本人负责的岗位业务；受指派的协作事项由业务规则开放，跨部门数据不自动获得修改权。', add => add(types, 'self', edit));
    role(`job-${key}-lead`, `${name}负责人`, '管理本部门及下属部门的岗位业务，审批他人提交的事项。', add => add(leadTypes, 'dept_tree', review));
  };
  job('product', '产品管理', product);
  job('developer', '研发工程', developer, [...developer,'biz_iterations','biz_releases']);
  job('quality', '测试质量', quality);
  job('operations', '系统运维', operations);
  job('delivery', '项目交付', [...delivery,'project','biz_saleshandoffs']);
  job('sales', '销售业务', [...sales,'customer'], [...sales,'customer','biz_salestargets','biz_salesproducts','biz_priceplans']);
  job('customer-success', '客户成功', ['customer',...biz('customercare salesactivities productfeedback')]);
  job('marketing', '市场品牌', biz('leads salesactivities userresearch competitoranalyses productfeedback'));
  job('business-operations', '业务运营', biz('productfeedback productexperiments productretrospectives customercare improvements'));
  role('job-sales-reference', '商务基础资料查看', '销售、交付、客服和市场岗位查看产品服务目录及标准价格。', add => {
    add(biz('salesproducts priceplans'), 'all', read);
    add(['biz_salestargets'], 'self', read);
  });
  role('job-customer-delivery-reader', '客户交付协作查看', '客服和交付岗位查看客户联系资料及合同履约依据；客户内部成本和预算隐藏，不可修改销售记录。', add => {
    add(['customer'], 'all', read, ['budget','cost','financePartnerId','bankName','bankAccount']);
    add(['biz_contracts'], 'all', read);
  });
  role('job-engineering-director', '研发统筹', '统筹研发中心及下属团队的需求、迭代、开发、质量和发布审批。', add => add([...product,...engineering,...operations], 'dept_tree', review));
  role('job-procurement', '采购办理', '维护供应商、承接全公司采购申请及到货办理；无采购审批和付款权限。', add => {
    add(procurement, 'all', edit);
    add(['biz_supplies'], 'all', read);
  });
  role('job-procurement-lead', '采购负责人', '复核公司采购事项；不具有资金付款权限。', add => add(procurement, 'all', ['read','approve','export']));
  role(`office-operator-${tenantId}`, '行政事务办理', '全公司行政资源维护、服务办理、交接和合同维护；审批由行政负责人承担，资金结算由财务承担。', add => {
    add(office, 'all', edit);
    add(procurement, 'all', read);
  });
  role('job-office-lead', '行政负责人', '审批行政资源及行政服务事项；不审批采购付款和财务单据。', add => add(office, 'all', ['read','approve','export']));
  role('job-hr-general', '人事业务办理', '办理员工、劳动合同、考勤、培训和人事服务；薪资核算、审核及发放分别授权。', add => {
    add(personnel, 'all', edit);
    add(['oa_self_service'], 'all', [...edit,'process']);
    add(['oa_leave'], 'all', ['read','export']);
  });
  const hr = existing(`${tenantId}:oa-hr`);
  hr.name = '人事负责人及薪酬核算';
  hr.description = '人事中心负责人办理全公司人事及工资核算；工资审批、发放独立授权给财务审核和出纳。';
  const recruiter = existing('staffing-recruiter');
  recruiter.policies.oa_onboarding = positionPolicy('oa_onboarding', 'all', edit);
  role('job-legal', '法务合规', '查阅公司商务合同、合同变更及行政合同，维护本人负责的合同资料；不具有销售签署、付款或结算权限。', add => {
    add(biz('contracts contractamendments officecontracts officedocuments'), 'all', read);
    add(['biz_officecontracts'], 'self', edit);
  });
  role('job-legal-lead', '法务负责人', '维护公司行政合同及制度文件，复核行政合同事项；销售合同审批由销售负责人办理。', add => add(biz('officecontracts officedocuments'), 'all', review));
  role('job-executive-reader', '经营管理查看', '总经理办公室查看经营、项目和研发进展；不开放工资明细、资金账户或业务修改审批。', add => {
    add([...product,...engineering,...delivery,...sales,...biz('salestargets salesproducts priceplans budgets')], 'all', read);
    add(['project','customer'], 'all', read, ['phone','email','cost','notes']);
  });
  for (const code of ['finance-clerk','finance-reviewer','finance-cashier','finance-accountant','business-finance']) existing(`${code}-${tenantId}`);
  // A clerk creates bills/invoices and maintains counterparties; cash records and closing belong to other posts.
  const clerk = roles.get(`finance-clerk-${tenantId}`);
  for (const type of ['fin_payment','fin_statement','fin_period','fin_subject','fin_account']) clerk.policies[type] = positionPolicy(type, 'all', read);
  const accountant = roles.get(`finance-accountant-${tenantId}`);
  accountant.policies.fin_payment = positionPolicy('fin_payment','all',['read','export']);
  const financeReviewer = roles.get(`finance-reviewer-${tenantId}`);
  for (const type of biz('invoices collections budgets')) financeReviewer.policies[type] = positionPolicy(type,'all',['read','approve','export']);
  role('job-commercial-accounting', '商务开票办理', '依据已批准的开票申请登记发票；与实际收付款结算分离。', add => {
    add(['biz_invoices'], 'all', ['read','settle','export']);
    add(biz('contracts collections'), 'all', read);
  });
  const cashierBusiness = roles.get(`business-finance-${tenantId}`);
  cashierBusiness.description = '由出纳查看业务收付款资料并登记资金结算；不负责开票、制单或审核，开票登记由财务会计办理。';
  delete cashierBusiness.policies.biz_invoices;
  const set = (code,type,scope,actions,hidden=[]) => roles.get(code).policies[type]=positionPolicy(type,scope,actions,hidden);
  set('staff','oa_job_grade','all',read,['salaryBand']);
  set('staff','biz_officedocuments','published',read);
  const technical=roles.get('job-technical-reader');
  technical.description='查看参与产品、项目及明确指派事项的研发与交付资料；可用非生产环境单独开放概要查看。';
  for(const type of [...product,...engineering,...delivery])set('job-technical-reader',type,'collaboration',read);
  set('job-technical-reader','biz_environments','published',read,['configuration','recovery','notes','files']);
  set('job-technical-reader','biz_deployments','collaboration',read,['files']);
  role('job-product-reference','产品基础资料查看','业务岗位查看已投入使用产品的基本说明；未发布规划、内部备注及附件不自动公开。',add=>add(['biz_productportfolio'],'published',read,['metrics','notes','files']));
  role('job-project-progress','关联项目进度查看','查看参与项目或本人负责客户的项目进度、交付范围和验收结果；不开放项目预算及成本。',add=>{
    add(['project'],'collaboration',read,['budget','cost','notes']);
    add(delivery,'collaboration',read,['amount']);
  });
  const customerReader=roles.get('job-customer-delivery-reader');
  customerReader.description='仅查看负责、参与或收到交接的客户及合同资料；不开放其他客户或无关合同。';
  for(const p of Object.values(customerReader.policies))p.scope='collaboration';
  role('job-assigned-reviewer','指定技术评审人','仅处理明确指定的产品方案或技术评审；技术设计和代码评审通过评审成员指定，不能自审。',add=>{
    add(biz('productreviews techdesigns codereviews'),'assigned_review',['read','update','approve']);
  });
  for(const p of Object.values(roles.get('job-assigned-reviewer').policies))for(const [key,field] of Object.entries(p.fields))field.write=['decision','findings','conclusion','actionItems','dueDate'].includes(key);
  role('job-operations-reference','运维环境与关联记录查看','信息技术部查看公司基础设施环境及其部署记录；编辑和生产部署审批继续按原岗位权限控制。',add=>{
    add(biz('environments deployments'),'all',read);
  });
  role('job-finance-source','财务业务依据查看','查看财务单据关联来源及已批准的合同、采购、验收依据；不获得业务修改、签署或履约操作权限。',add=>{
    add([...biz('contracts contractamendments purchases officecontracts acceptances collections invoices quotes'),'project','customer'],'finance_source',read);
  });
  for(const type of biz('contracts contractamendments'))set('job-legal',type,'all',['read','review']);
  roles.get('job-legal').description='查看合同及变更依据，登记法务审查意见或退回草稿；不负责商务审批、合同签署或付款。';
  set('job-legal','biz_quotes','all',read);
  set('job-legal','customer','all',read,['budget','cost','financePartnerId']);
  set('job-hr-general','oa_recruitment','all',['read','update','export']);
  // Recruitment maintains candidates/offers; HR receives offered candidates and
  // creates employee/contract records through the existing recruitment page.
  recruiter.description='维护招聘与录用结果；录用后由人事业务办理人员在招聘入职页面接手正式入职。';
  const assignments = [];
  for (const user of state.users.filter(u => u.tenantId === tenantId && u.enabled)) {
    if (originals.some(r => r.system && user.roleIds.includes(r.id))) continue;
    const employee = state.employees.find(e => e.ownerId === user.id && e.tenantId === tenantId);
    if (!employee) throw new Error(`Enabled account has no employee: ${user.username}`);
    const dept = state.depts.find(d => d.id === user.deptId)?.name;
    const head = originals.some(r => (r.code || r.id) === 'manager' && user.roleIds.includes(r.id));
    const codes = ['staff', ...(head ? ['manager'] : [])];
    const addJob = key => codes.push(`job-${key}`, ...(head ? [`job-${key}-lead`] : []));
    if (['研发中心','前端组','后端组'].includes(dept)) { addJob('developer'); codes.push('job-technical-reader'); if (dept === '研发中心' && head) codes.push('job-engineering-director'); }
    else if (dept === '测试组') { addJob('quality'); codes.push('job-technical-reader'); }
    else if (dept === '产品设计组') { addJob('product'); codes.push('job-technical-reader'); }
    else if (dept === '信息技术部') { addJob('operations'); codes.push('job-technical-reader'); }
    else if (dept === '项目交付中心') { addJob('delivery'); codes.push('job-technical-reader','job-sales-reference','job-customer-delivery-reader'); }
    else if (['销售中心','华东大区','华北大区','华南大区'].includes(dept)) { addJob('sales'); codes.push('job-sales-reference'); }
    else if (dept === '客户成功部') { addJob('customer-success'); codes.push('job-sales-reference','job-customer-delivery-reader'); }
    else if (dept === '市场品牌部') { addJob('marketing'); codes.push('job-sales-reference'); }
    else if (dept === '运营中心') { addJob('business-operations'); codes.push('job-technical-reader'); }
    else if (dept === '供应链中心') codes.push('job-procurement', ...(head ? ['job-procurement-lead'] : []));
    else if (dept === '行政支持部') codes.push(`office-operator-${tenantId}`, ...(head ? ['job-office-lead'] : []));
    else if (dept === '法务合规部') codes.push('job-legal', ...(head ? ['job-legal-lead'] : []));
    else if (dept === '总经理办公室') codes.push('job-executive-reader');
    else if (dept === '财务中心') {
      const financeCodes = originals.filter(r => user.roleIds.includes(r.id) && /^(finance-|business-finance-)/.test(r.code || r.id)).map(r => r.code || r.id);
      if (!financeCodes.length) throw new Error(`Finance post is not assigned: ${user.username}`);
      codes.push(...financeCodes);
      if (financeCodes.includes(`finance-accountant-${tenantId}`)) codes.push('job-commercial-accounting');
    } else if (dept === '人力资源中心' || employee.position?.includes('HRBP')) {
      codes.push(employee.position?.includes('招聘') ? 'staffing-recruiter' : head ? `${tenantId}:oa-hr` : 'job-hr-general');
    } else throw new Error(`Unmapped department: ${dept}`);
    if(codes.some(c=>['job-technical-reader','job-sales-reference','job-customer-success','job-marketing','job-business-operations'].includes(c)))codes.push('job-product-reference');
    if(codes.some(c=>['job-technical-reader','job-sales','job-customer-success'].includes(c)))codes.push('job-project-progress');
    if(codes.some(c=>['job-developer','job-quality','job-operations','job-product'].includes(c)))codes.push('job-assigned-reviewer');
    if(codes.includes('job-operations'))codes.push('job-operations-reference');
    if(dept==='财务中心')codes.push('job-finance-source');
    assignments.push({ id: user.id, username: user.username, name: user.realName, department: dept, codes: [...new Set(codes)], roleIds: [...new Set(codes)].map(code => { if (!roles.has(code)) throw new Error(`Missing ${code}`); return roles.get(code).id; }) });
  }
  return { roles: [...roles.values()], assignments };
}
