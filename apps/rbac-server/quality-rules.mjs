import { isDeepStrictEqual } from 'node:util';
import { projectResource, rulesFor, writableFields } from './engine.mjs';
import { BUSINESS_MODULES, projectBusiness } from './business-model.mjs';

const fail = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };
const requireText = (value, label) => { if (typeof value !== 'string' || !value.trim()) fail(`请补全${label}`); };
const records = (state, row, type) => state.hr_records.filter(r => r.tenantId === row.tenantId && (!type || r.type === type));
const linked = (state, row, id, type) => records(state, row, type).find(r => r.id === id);
const plan = row => Object.fromEntries(['scope','startDate','endDate','budget'].map(k => [k, row[k] ?? (k === 'budget' ? 0 : '')]));
const cents = n => Math.round(n * 100);

export function validateQualityRelations(state, row) {
  const sameProject = (target, label) => { if (target?.projectId && target.projectId !== row.projectId) fail(`${label}必须属于同一项目`); };
  if (row.type === 'biz_testcases') sameProject(linked(state,row,row.requirementId,'biz_requirements'), '测试用例与需求');
  if (row.type === 'biz_testruns') {
    const testcase = linked(state,row,row.testcaseId,'biz_testcases');
    const release = linked(state,row,row.releaseId,'biz_releases');
    sameProject(testcase, '测试执行与用例'); sameProject(release, '测试执行与版本');
    if (row.defectId) {
      const defect = linked(state,row,row.defectId,'biz_defects');
      if (defect?.foundReleaseId && defect.foundReleaseId !== row.releaseId) fail('执行结果与缺陷的发现版本不一致');
    }
  }
  if (row.type === 'biz_releases') {
    for (const id of row.requirementIds || []) sameProject(linked(state,row,id,'biz_requirements'), '版本与需求');
    for (const id of row.defectIds || []) sameProject(linked(state,row,id,'biz_defects'), '版本与缺陷');
  }
  if (row.type === 'biz_defects') {
    for (const [field,type] of [['taskId','biz_tasks'],['foundReleaseId','biz_releases'],['fixReleaseId','biz_releases'],['testRunId','biz_testruns']]) sameProject(linked(state,row,row[field],type), '缺陷关联');
    const run = linked(state,row,row.testRunId,'biz_testruns');
    if (run && row.foundReleaseId && run.releaseId !== row.foundReleaseId) fail('缺陷与测试执行的版本不一致');
  }
  if (row.type === 'biz_acceptances') sameProject(linked(state,row,row.milestoneId,'biz_milestones'), '验收与里程碑');
  if (row.type === 'biz_changes' && row.dueDate) {
    const project = state.resources.find(r => r.tenantId === row.tenantId && r.type === 'project' && r.id === row.projectId);
    if (project?.startDate && row.dueDate < project.startDate) fail('变更后完成日期不能早于项目开始日期');
  }
}

export function releaseGate(state, row) {
  if (!Array.isArray(row.requirementIds) || !row.requirementIds.length) fail('发布前必须关联需求并完成测试');
  const tasks = records(state,row,'biz_tasks').filter(r => r.releaseId === row.id && r.status !== 'cancelled');
  if (tasks.some(r => r.status !== 'completed')) fail('目标版本仍有未完成研发任务');
  if (tasks.some(r => !row.requirementIds.includes(r.requirementId))) fail('发布需求清单未覆盖版本中的研发任务');
  const blockers = records(state,row,'biz_defects').filter(r => r.severity === '阻塞' && !['completed','cancelled'].includes(r.status));
  if (blockers.some(r => r.foundReleaseId === row.id || r.fixReleaseId === row.id || row.defectIds?.includes(r.id) || tasks.some(t => t.id === r.taskId) || linked(state,row,r.testRunId,'biz_testruns')?.releaseId === row.id)) fail('存在未解决的阻塞缺陷，禁止发布');
  if ((row.defectIds || []).some(id => !['completed','cancelled'].includes(linked(state,row,id,'biz_defects')?.status))) fail('发布清单中的缺陷尚未关闭');
  for (const requirementId of row.requirementIds) {
    const cases = records(state,row,'biz_testcases').filter(r => r.requirementId === requirementId && r.status !== 'cancelled');
    if (!cases.length || cases.some(r => r.status !== 'approved')) fail('包含需求尚无已评审测试用例，或用例正在修订');
    for (const testcase of cases) {
      const runs = records(state,row,'biz_testruns').filter(r => r.testcaseId === testcase.id && r.releaseId === row.id && r.status === 'completed');
      runs.sort((a,b) => (b.executionSequence || 0) - (a.executionSequence || 0) || String(b.executedAt).localeCompare(String(a.executedAt)));
      const latest = runs[0];
      if (!latest || latest.caseSnapshot?.version !== testcase.version || latest.result !== '通过') fail('存在未执行、未通过或用例版本过期的测试');
    }
  }
}

// Called inside the same transaction as the primary business transition.
export function applyQualityTransition(state, actor, original, row, step, store) {
  if (row.type === 'biz_contracts' && step.key === 'complete') {
    const projects = state.resources.filter(p => p.tenantId === row.tenantId && p.type === 'project' && p.contractId === row.id);
    for (const project of projects) {
      const related = records(state,row).filter(r => r.projectId === project.id && r.status !== 'cancelled');
      const milestones = related.filter(r => r.type === 'biz_milestones');
      const acceptances = related.filter(r => r.type === 'biz_acceptances');
      const tasks = related.filter(r => ['biz_tasks','biz_deliverytasks'].includes(r.type));
      if (!milestones.length || milestones.some(r => r.status !== 'completed') || tasks.some(r => r.status !== 'completed')) fail('关联项目仍有未完成的里程碑或交付任务，不能确认履约完成');
      if (!acceptances.length || acceptances.some(r => r.status !== 'completed')) fail('关联项目尚未全部通过客户验收，不能确认履约完成');
      if (tasks.some(r => r.releaseId && linked(state,row,r.releaseId,'biz_releases')?.status !== 'published')) fail('关联项目版本尚未正式上线，不能确认履约完成');
    }
  }
  if (row.type === 'biz_testruns' && step.key === 'record') {
    const testcase = linked(state,row,row.testcaseId,'biz_testcases');
    const release = linked(state,row,row.releaseId,'biz_releases');
    if (!testcase || testcase.status !== 'approved') fail('仅可执行已评审的测试用例');
    if (!release || ['published','cancelled','terminated'].includes(release.status)) fail('该版本不能登记新的发布前测试');
    const visible = projectBusiness(state,actor,testcase,BUSINESS_MODULES.find(m=>m.key==='testcases'));
    if (!visible || ['steps','expected','requirementId'].some(k => !visible[k] || visible[k] === '***')) fail('无权查看用例的完整执行依据',403);
    if (!['通过','失败','阻塞'].includes(row.result)) fail('请填写实际测试结果');
    requireText(row.actualResult,'实际执行结果'); requireText(row.environment,'测试环境');
    if (['失败','阻塞'].includes(row.result) && !row.defectId) fail('失败或阻塞的执行必须关联缺陷');
    row.caseSnapshot = { id: testcase.id, version: testcase.version, name: testcase.name, steps: testcase.steps, expected: testcase.expected, requirementId: testcase.requirementId };
    row.executedAt = new Date().toISOString();
    row.executionSequence = Math.max(0,...records(state,row,'biz_testruns').map(r=>r.executionSequence || 0)) + 1;
  }
  if (row.type === 'biz_defects') {
    if (step.key === 'approve') {
      if (row.regressionResult !== '通过' || !row.foundReleaseId || !row.fixReleaseId) fail('关闭缺陷前必须登记发现版本、修复版本及通过的回归结果');
      requireText(row.environment,'复现环境');
    }
    if (['reopen','reject'].includes(step.key)) row.regressionResult = '待回归';
  }
  if (row.type === 'biz_releases') {
    if (['deploy','verify'].includes(step.key)) releaseGate(state,row);
    if (step.key === 'deploy') { requireText(row.deploymentRecord,'部署记录'); row.deployedAt = new Date().toISOString(); }
    if (step.key === 'verify') { requireText(row.verification,'上线验证结果'); row.publishedAt = new Date().toISOString(); }
  }
  if (row.type === 'biz_acceptances') {
    const milestone = linked(state,row,row.milestoneId,'biz_milestones');
    if (['submit','resubmit','approve'].includes(step.key)) {
      if (!milestone || milestone.status !== 'completed') fail('请关联已完成的交付里程碑');
      const tasks = records(state,row,'biz_tasks').filter(t => t.milestoneId === milestone.id && t.status !== 'cancelled');
      if (tasks.some(t => t.status !== 'completed' || t.releaseId && linked(state,row,t.releaseId,'biz_releases')?.status !== 'published')) fail('相关研发任务尚未完成或版本尚未正式上线');
      if (!row.acceptanceItems?.length) fail('请填写逐项验收清单');
    }
    if (step.key === 'approve') {
      if (row.acceptanceItems.some(i => i.result !== '通过')) fail('验收仍有未通过事项，请退回整改');
      requireText(row.customerContact,'客户确认人'); requireText(row.confirmedDate,'客户确认日期');
      if (!row.files?.length) fail('验收通过必须上传客户确认材料');
    }
    if (['approve','reject'].includes(step.key)) row.acceptanceRounds = [...(original.acceptanceRounds || []), { at: new Date().toISOString(), actor: actor.realName, result: step.key === 'approve' ? '通过' : '退回整改', items: structuredClone(row.acceptanceItems || []), customerContact: row.customerContact || '', confirmedDate: row.confirmedDate || '', files: structuredClone(row.files || []) }];
  }
  if (row.type === 'biz_changes') {
    const project = state.resources.find(r => r.tenantId === row.tenantId && r.type === 'project' && r.id === row.projectId);
    if (!project) fail('项目不存在');
    if (step.key === 'submit') {
      const visible = projectResource(state,actor,project);
      if (!visible || ['scope','startDate','endDate','budget'].some(k => !Object.hasOwn(visible,k) || visible[k] === '***')) fail('无权读取变更基线',403);
      if (!project.scope || !project.startDate || !project.endDate) fail('请先补全项目原始范围与计划日期');
      requireText(row.scopeAfter,'变更后范围'); requireText(row.customerConfirmation,'客户确认意见'); requireText(row.confirmedDate,'客户确认日期');
      if (!row.files?.length) fail('请上传客户变更确认材料');
      row.baseline = plan(project);
    }
    if (step.key === 'apply') {
      if (!row.baseline || !isDeepStrictEqual(plan(project), row.baseline)) fail('项目计划已改变，请退回重新评估变更');
      const changedFields = ['scope','endDate','budget'];
      const fields = writableFields(rulesFor(state,actor,project,'update'));
      if (changedFields.some(k=>!fields.includes(k))) fail('无权更新项目范围、日期或预算',403);
      const budget = (cents(project.budget || 0) + cents(row.amount)) / 100;
      if (!Number.isFinite(budget) || budget < 0 || budget > 1e12) fail('变更后项目预算无效');
      const updated = { ...project, scope: row.scopeAfter, endDate: row.dueDate, budget };
      row.appliedPlan = plan(updated);
      updated.planHistory = [...(project.planHistory || []), { changeId: row.id, at: new Date().toISOString(), actor: actor.realName, before: row.baseline, after: row.appliedPlan }];
      store.put('resources',updated);
      store.audit(actor,'执行项目变更',project.id,row.id);
    }
  }
}
