const step=(key,label,from,to,permission='update')=>({key,label,from,to,permission});
const reviewed=(approveLabel='评审通过',to='approved')=>[step('submit','提交评审','draft','pending'),step('approve',approveLabel,'pending',to,'approve'),step('reject','退回修改','pending','draft','approve'),step('withdraw','撤回','pending','draft')];
export const PRODUCT_FLOWS={
 productcatalog:[
  step('start','开始开发','draft','active'),
  step('submit','开发完成，提交验收','active','review'),
  step('archive','交付客户并归档','review','archived','approve'),
  step('reject','验收退回开发','review','active','approve'),
  step('withdraw','撤回验收','review','active'),
  step('pause_planning','暂停规划','draft','inactive'),
  step('pause_development','暂停开发','active','inactive'),
  step('pause_acceptance','暂停验收','review','inactive'),
  step('resume_planning','继续','inactive','draft'),
  step('resume_development','继续','inactive','active'),
  step('resume_acceptance','继续','inactive','review'),
  ...['active','review','cancelled'].map(from=>step('rework','返工',from,'draft')),
  ...['draft','active','review','inactive'].map(from=>step('cancel','作废产品',from,'cancelled')),
 ],
 productplan:[...reviewed('批准规划'),step('revise','调整规划','approved','draft')],
 productresearch:[step('start','开始研究','draft','active'),step('submit','提交研究结论','active','pending'),step('approve','确认研究结论','pending','completed','approve'),step('reject','补充研究','pending','active','approve'),step('withdraw','撤回','pending','active')],
 productfeedback:[step('start','受理反馈','draft','active'),step('complete','确认处理结论','active','completed')],
 productdocument:[...reviewed(),step('revise','修订方案','approved','draft')],
 productreview:[step('start','开始评审','draft','active'),step('submit','提交评审结论','active','pending'),step('approve','确认评审通过','pending','approved','approve'),step('reject','补充评审','pending','active','approve'),step('withdraw','撤回','pending','active'),step('revise','重新评审','approved','draft')],
 producthandoff:[step('submit','提交研发交接','draft','pending'),step('accept','确认接收','pending','completed'),step('return','退回补充','pending','draft'),step('withdraw','撤回','pending','draft')],
 productexperiment:[step('start','开始验证','draft','active'),step('submit','提交验证结果','active','pending'),step('approve','确认验证结论','pending','completed','approve'),step('reject','补充验证','pending','active','approve'),step('withdraw','撤回','pending','active')],
 productretrospective:reviewed('确认复盘完成','completed'),
};
export function productStatusLabels(module) {
 if(module.flow==='productcatalog')return {draft:'规划中',active:'开发中',review:'待验收',archived:'已归档',inactive:'已暂停',cancelled:'已作废'};
 const states={draft:'草稿',active:'进行中',pending:'待评审',approved:'已通过',completed:'已完成',inactive:'已停用',cancelled:'已取消'};
 if(module.flow==='productplan')Object.assign(states,{pending:'待审批',approved:'已批准'});
 if(module.flow==='productfeedback')Object.assign(states,{draft:'待受理',active:'处理中',completed:'已处理'});
 if(module.flow==='producthandoff')Object.assign(states,{draft:'待交接',pending:'待接收',completed:'已接收'});
 return Object.fromEntries([...new Set(['draft',...(PRODUCT_FLOWS[module.flow]||[]).flatMap(s=>[s.from,s.to]),'cancelled'])].map(key=>[key,states[key]]));
}
// The existing status codes remain compatible with persisted product records.
// Resume from the most recent pause operation; legacy stopped products resume development.
export function productResumeAction(row) {
 const pause=[...(row.history||[])].reverse().find(h=>['暂停规划','暂停开发','暂停验收'].includes(h.action));
 return ({'暂停规划':'resume_planning','暂停开发':'resume_development','暂停验收':'resume_acceptance'})[pause?.action] || 'resume_development';
}
