import { nextId } from './snowflake.mjs';
import { createOfficeBill, officeFinanceSummary } from './office-finance.mjs';

const fail = (message) => { throw Object.assign(new Error(message), { status: 409 }); };
const own = (a,r) => r.tenantId === a.tenantId;
export function handoverTasks(row) {
  return row.tasks || String(row.checklist || '').split(/\r?\n/).filter(x => x.trim()).map((name,i) => ({id:`item-${i}`,name:name.trim(),handlerId:row.handlerId,dueDate:row.dueDate,status:row.status==='completed'?'completed':'pending',result:row.status==='completed'?'历史整体交接已确认':''}));
}
export function extendOfficeActions(s,a,r,key,c) {
  const {add,field,select,option,manage,users,refs} = c;
  if (manage && ['purchases','officecontracts'].includes(key)) {
    const summary=officeFinanceSummary(s,r);
    const plans=(r.paymentPlans || []).filter(p=>p.status==='accepted');
    if ((key==='purchases' ? ['partial','completed'].includes(r.status) : r.status==='approved' && plans.length) && summary.available>0)
      add('requestPayment','生成应付单',[
        ...(key==='officecontracts' ? [select('planId','付款计划',plans.map(p=>option(p.id,`${p.name} · ¥${p.amount}`)))] : []),
        select('partnerId','财务往来单位',s.hr_records.filter(x=>own(a,x)&&x.type==='fin_partner'&&x.status==='active').map(x=>option(x.id,x.name))),
        select('subject','业务科目',s.hr_records.filter(x=>own(a,x)&&x.type==='fin_subject'&&x.status==='active'&&!['1001','1002','1122','2202'].includes(x.code)).map(x=>option(x.code,`${x.code} ${x.name}`))),
        field('amount','本次应付金额','money'),field('dueDate','计划付款日','date')]);
  }
  if(manage && key==='officecontracts' && r.status==='approved') {
    add('addPlan','新增履约付款计划',[field('name','本期事项'),field('amount','计划金额','money'),field('dueDate','计划付款日','date'),select('handlerId','验收负责人',users)]);
    const pending=(r.paymentPlans||[]).filter(p=>p.status==='pending');
    if(pending.length) {
      add('acceptPlan','确认本期履约',[select('planId','履约事项',pending.map(p=>option(p.id,p.name))),field('files','履约凭证','files')]);
      add('cancelPlan','取消未履约计划',[select('planId','付款计划',pending.map(p=>option(p.id,p.name)))]);
    }
    add('contractSeal','发起合同用印',[select('sealId','印章',refs('sealregister','active')),field('quantity','用印份数','number')]);
  }
  if(!manage && key==='officecontracts' && r.status==='approved') {
    const mine=(r.paymentPlans||[]).filter(p=>p.status==='pending'&&p.handlerId===a.id);
    if(mine.length)add('acceptPlan','确认本期履约',[select('planId','履约事项',mine.map(p=>option(p.id,p.name))),field('files','履约凭证','files')]);
  }
  if(key==='handovers' && ['draft','active'].includes(r.status)) {
    const tasks=handoverTasks(r), pending=tasks.filter(t=>t.status!=='completed');
    if(manage || r.handlerId===a.id) {
      add('scheduleHandover','安排交接日期',[field('dueDate','办理期限','date'),select('handlerId','总负责人',users)]);
      add('addTask','增加交接事项',[field('name','交接事项'),select('handlerId','负责人',users),field('dueDate','办理期限','date')]);
      if(pending.length) add('assignTask','分派交接事项',[select('taskId','交接事项',pending.map(t=>option(t.id,t.name))),select('handlerId','负责人',users),field('dueDate','办理期限','date')]);
    }
    const mine=pending.filter(t=>manage||t.handlerId===a.id);
    if(r.status==='active'&&mine.length) add('completeTask','完成交接事项',[select('taskId','交接事项',mine.map(t=>option(t.id,t.name))),field('files','办理凭证','files',{required:false}),field('confirmed','已核实实物及办理结果','confirm')]);
  }
  if(key==='requisitions') {
    const issued=r.issuedQuantity||0;
    if(manage && ['approved','partial'].includes(r.status) && issued<r.quantity) add('fulfillRequest','办理发放',r.category==='办公用品' ? [field('quantity','本次发放数量','number')] : [select('assetId','交付资产',refs('assets','approved')),field('location','使用地点')]);
    if(r.ownerId===a.id && issued>(r.confirmedQuantity||0)) add('confirmReceipt','确认已收到',[field('confirmed','已收到本次发放的全部物品','confirm')]);
  }
}

export function applyOfficeWorkflow(c) {
  const {s,actor:a,row:r,key,body:b,store,append,event,target,user,create,attach,balance} = c;
  if(b.action==='scheduleHandover') {user(b.handlerId);r.dueDate=b.dueDate;r.handlerId=b.handlerId;r.tasks=handoverTasks(r).map(t=>({...t,dueDate:t.dueDate||b.dueDate}));event({dueDate:b.dueDate});return true;}
  if(b.action==='requestPayment') {
    const bill=createOfficeBill(store,s,a,r,b,b.note);event({billId:bill.id,amount:b.amount});return true;
  }
  if(b.action==='addPlan') {
    if(b.amount<=0 || Math.round(((r.paymentPlans||[]).filter(p=>p.status!=='cancelled').reduce((n,p)=>n+p.amount,0)+b.amount)*100)>Math.round(r.amount*100)) fail('付款计划合计不能超过合同金额');
    user(b.handlerId);r.paymentPlans=[...(r.paymentPlans||[]),{id:nextId(),name:b.name,amount:b.amount,dueDate:b.dueDate,handlerId:b.handlerId,status:'pending'}];event({amount:b.amount});return true;
  }
  if(['acceptPlan','cancelPlan'].includes(b.action)) {
    r.paymentPlans=structuredClone(r.paymentPlans||[]);const plan=r.paymentPlans.find(p=>p.id===b.planId&&p.status==='pending');if(!plan)fail('计划已变化');
    plan.status=b.action==='acceptPlan'?'accepted':'cancelled';plan.at=new Date().toISOString();plan.result=b.note;plan.files=attach();event({planId:plan.id,amount:plan.amount});return true;
  }
  if(b.action==='contractSeal') {
    if(!r.files?.length) fail('请先上传待用印合同');
    const seal=target('sealregister',b.sealId);
    const next=create('seals',{name:`合同用印 · ${r.name}`,contractId:r.id,sealId:seal.id,category:seal.category,document:r.name,quantity:b.quantity,purpose:'行政合同签订',notes:b.note});
    next.files=r.files.map(f=>{const file={...f,id:nextId()};store.put('attachments',{...file,tenantId:a.tenantId,businessId:next.id,uploadedAt:new Date().toISOString()});return file;});
    store.put('hr_records',next);event({newRecordId:next.id});return true;
  }
  if(['addTask','assignTask','completeTask'].includes(b.action)) {
    r.tasks=structuredClone(handoverTasks(r));
    if(b.action==='addTask') {user(b.handlerId);r.tasks.push({id:nextId(),name:b.name,handlerId:b.handlerId,dueDate:b.dueDate,status:'pending'});}
    else {const task=r.tasks.find(t=>t.id===b.taskId&&t.status!=='completed');if(!task)fail('交接事项已变化');
      if(b.action==='assignTask') {user(b.handlerId);task.handlerId=b.handlerId;task.dueDate=b.dueDate;}
      else {task.status='completed';task.completedAt=new Date().toISOString();task.result=b.note;task.files=attach();task.completedBy=a.id;}
    }
    event({taskId:b.taskId||r.tasks.at(-1).id});return true;
  }
  if(b.action==='fulfillRequest') {
    const employee=user(r.ownerId), issued=r.issuedQuantity||0;
    let quantity=1;
    if(r.category==='办公用品') {
      const stock=target('supplies',r.stockId,'update');quantity=b.quantity;
      if(stock.status!=='active'||quantity>r.quantity-issued||balance(s,a,stock.id)<quantity)fail('库存不足或发放数量超过申请剩余数量');
      append(stock,'按申请发放',b.note);event({stockId:stock.id,quantity,delta:-quantity,userId:employee.id,person:employee.realName,requestId:r.id});
    } else {
      const asset=target('assets',b.assetId,'update');if(asset.status!=='approved'||asset.holderId)fail('资产已被占用，请重新选择');
      append({...asset,status:'in_use',holderId:employee.id,memberIds:[employee.id],location:b.location},'按申请交付',b.note);event({assetId:asset.id,quantity:1,userId:employee.id,person:employee.realName,requestId:r.id});
    }
    r.issuedQuantity=issued+quantity;r.status=r.issuedQuantity===r.quantity?'review':'partial';return true;
  }
  if(b.action==='confirmReceipt') {r.confirmedQuantity=r.issuedQuantity;if(r.confirmedQuantity===r.quantity)r.status='completed';event({quantity:r.confirmedQuantity,userId:a.id,person:a.realName});return true;}
  return false;
}

export function extendOfficeRead(s,a,r,key,result) {
  if(['purchases','officecontracts'].includes(key)) {
    const summary=officeFinanceSummary(s,r);
    result.finance={accepted:summary.accepted,committed:summary.committed,paid:summary.paid,available:summary.available};
    result.links=summary.bills.map(b=>({id:b.id,label:`${b.name} · 应付 ¥${b.amount} · 已付 ¥${b.paid}`,path:'/business/finance/payables',query:b.name}));
    if(summary.legacy.length)result.messages.push(`仍有 ${summary.legacy.length} 笔历史付款记录占用额度；请核对历史结算，勿重复生成应付。`);
  }
  if(key==='officecontracts') {
    const bills=officeFinanceSummary(s,r).bills;
    result.plans=(r.paymentPlans||[]).map(p=>({...p,handler:s.users.find(u=>own(a,u)&&u.id===p.handlerId)?.realName||'—',committed:bills.filter(b=>b.officePlanId===p.id).reduce((n,b)=>n+b.amount,0),paid:bills.filter(b=>b.officePlanId===p.id).reduce((n,b)=>n+b.paid,0)}));
    result.links.push(...s.hr_records.filter(x=>own(a,x)&&x.type==='biz_seals'&&x.contractId===r.id).map(x=>({id:x.id,label:`合同用印 · ${x.name}`,path:'/business/office/seals',query:x.name})));
  }
  if(key==='handovers') result.tasks=handoverTasks(r).map(t=>({...t,handler:s.users.find(u=>own(a,u)&&u.id===t.handlerId)?.realName||'待分派'}));
  if(key==='requisitions') result.messages.push(`申请 ${r.quantity}，已发放 ${r.issuedQuantity||0}，已确认 ${r.confirmedQuantity||0}；发放完成后由申请人确认收货。`);
}
