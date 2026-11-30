export const salesViews: Record<string, { title: string; query?: string; create?: boolean; edit?: boolean; steps?: string[]; readOnly?: boolean; statuses?: string[] }> = {
  'quote-approvals': {title:'报价审批',query:'approval',steps:['approve','reject'],statuses:['pending']},
  'contract-approvals': {title:'合同审批',query:'approval',steps:['approve','reject'],statuses:['pending']},
  'discount-approvals': {title:'折扣审批',query:'approval',steps:['approve','reject'],statuses:['pending']},
  'quote-versions': {title:'报价版本',query:'versions',steps:[],readOnly:true},
  'contract-signing': {title:'合同签署与生效',query:'signing',edit:true,steps:['sign','activate'],statuses:['approved','signed']},
  'contract-fulfilment': {title:'合同履约跟踪',query:'fulfilment',steps:[],readOnly:true,statuses:['effective','completed','terminated']},
  'invoice-requests': {title:'开票申请',create:true,edit:true,steps:['submit','withdraw','cancel']},
  'invoice-approvals': {title:'开票审批',query:'approval',steps:['approve','reject'],statuses:['pending']},
  'invoice-issue': {title:'开票登记',query:'invoicing',steps:['issue'],statuses:['approved']},
  'invoice-progress': {title:'开票进度',query:'invoiceprogress',steps:[],readOnly:true,statuses:['pending','approved','completed']},
  'collection-ledger': {title:'回款台账',query:'ledger',steps:[],readOnly:true},
  'collection-overdue': {title:'逾期催收',query:'overdue',steps:[]},
};
export const salesColumns: Record<string,string[]> = {
  salesproducts:['code','category','unit','assigneeId'],
  priceplans:['productId','amount','taxRate','startDate','endDate','assigneeId'],
  discountrequests:['quoteId','requestedAmount','dueDate','assigneeId'],
  saleshandoffs:['contractId','projectId','receiverId','dueDate','assigneeId'],
  quotes:['customerId','opportunityId','amount','revisionNo','dueDate','assigneeId'],
  contracts:['code','customerId','amount','signedDate','startDate','endDate','assigneeId'],
  invoices:['counterparty','contractId','amount','category','reference'],
  collections:['contractId','installmentType','amount','dueDate','assigneeId'],
};
export const salesNouns:Record<string,string>={salesproducts:'产品或服务',priceplans:'价格方案',discountrequests:'折扣申请',saleshandoffs:'销售交接',quotes:'报价',contracts:'销售合同',invoices:'开票申请'};
