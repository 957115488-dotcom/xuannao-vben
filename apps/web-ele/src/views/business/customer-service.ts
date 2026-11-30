export interface ServicePresentation {
  labels: Record<string,string>;
  columns: string[];
  sections: {title:string;fields:string[]}[];
  statuses: Record<string,string>;
  actions: Record<string,string>;
  required?: string[];
}
const support = {title:'附件与协作',fields:['files','memberIds','notes']};
export const customerService: Record<string,ServicePresentation> = {
  '业务咨询': {
    labels:{name:'咨询事项',contactName:'咨询联系人',request:'咨询内容',resolution:'答复内容',dueDate:'答复期限',assigneeId:'答复负责人',nextFollowUpDate:'下次回访日期'},
    columns:['customerId','contactName','dueDate','assigneeId','nextFollowUpDate'],
    sections:[{title:'咨询受理',fields:['name','customerId','contactName','dueDate','assigneeId','deptId','request']},{title:'答复与回访',fields:['resolution','nextFollowUpDate']},support],
    statuses:{draft:'待受理',active:'答复中',review:'待确认答复',completed:'已答复'},
    actions:{start:'受理咨询',submit:'提交答复',approve:'确认答复完成',reject:'退回答复'},
  },
  '客户投诉': {
    labels:{name:'投诉事项',contactName:'投诉联系人',request:'投诉内容与诉求',resolution:'处理措施与结果',dueDate:'处理期限',assigneeId:'处理负责人',satisfaction:'客户反馈',nextFollowUpDate:'回访日期',files:'投诉凭证与处理材料'},
    columns:['customerId','contactName','priority','dueDate','assigneeId','satisfaction'],
    sections:[{title:'投诉登记',fields:['name','customerId','contactName','contractId','priority','dueDate','assigneeId','deptId','request']},{title:'处理与反馈',fields:['resolution','satisfaction','nextFollowUpDate']},support],
    statuses:{draft:'待受理',active:'处理中',review:'待复核结案',completed:'已结案'},
    actions:{start:'受理投诉',submit:'提交处理结果',approve:'复核结案',reject:'退回处理'},
  },
  '满意度回访': {
    labels:{name:'回访主题',contactName:'受访联系人',request:'回访重点',resolution:'回访记录',dueDate:'计划回访日期',assigneeId:'回访负责人',satisfaction:'客户满意度',nextFollowUpDate:'下次回访日期'},
    columns:['customerId','contactName','dueDate','satisfaction','nextFollowUpDate','assigneeId'],
    sections:[{title:'回访安排',fields:['name','customerId','contactName','contractId','dueDate','assigneeId','deptId','request']},{title:'回访结果',fields:['resolution','satisfaction','nextFollowUpDate']},support],
    statuses:{draft:'待回访',active:'回访中',review:'待确认回访',completed:'已回访'},
    actions:{start:'开始回访',submit:'提交回访结果',approve:'确认回访完成',reject:'退回补充回访'},
  },
  '续约维护': {
    labels:{name:'续约事项',contractId:'待续约合同',contactName:'续约联系人',request:'续约需求与关注事项',resolution:'本轮协商结果',dueDate:'本轮跟进期限',assigneeId:'续约负责人',nextFollowUpDate:'下次跟进日期',files:'续约沟通材料'},
    columns:['customerId','contractId','contactName','dueDate','nextFollowUpDate','assigneeId'],
    sections:[{title:'续约事项',fields:['name','customerId','contractId','contactName','dueDate','assigneeId','deptId','request']},{title:'协商跟进',fields:['resolution','nextFollowUpDate']},support],
    statuses:{draft:'待跟进',active:'协商中',review:'待确认跟进',completed:'本轮跟进完成'},
    actions:{start:'开始续约跟进',submit:'提交协商结果',approve:'确认本轮跟进完成',reject:'退回继续协商'},
    required:['contractId'],
  },
};
