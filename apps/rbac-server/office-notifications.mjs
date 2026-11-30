import { stableId } from './snowflake.mjs';
import { nextId } from './snowflake.mjs';
import { noticeMaterialMetadata } from './notice-materials.mjs';
import { isAdmin, rulesFor } from './engine.mjs';
import { businessRules, fieldModes } from './business-model.mjs';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
export function canDraftDocumentNotice(s,a,row) {
  return isAdmin(s,a)||rulesFor(s,a,{type:'oa_notice',tenantId:a.tenantId,ownerId:a.id,deptId:row.deptId},'create').some(p=>['name','content','category','audienceType','audienceIds','materials'].every(k=>p.fields?.[k]?.read==='full'&&p.fields[k].write));
}
export function draftDocumentNotice(store,s,a,row,body) {
  if(!canDraftDocumentNotice(s,a,row))fail(403,'没有通知草稿创建权限');
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
  if(row.status!=='published'||row.startDate>today||row.endDate&&row.endDate<today)fail(409,'只能对当前有效的制度版本生成通知');
  const existing=s.hr_records.find(r=>r.type==='oa_notice'&&r.tenantId===a.tenantId&&r.officeDocumentId===row.id&&r.status==='draft');
  if(existing)fail(409,'该版本已有待推送草稿，请到通知管理确认接收群体');
  const id=nextId(),now=new Date().toISOString();
  const files=(row.files||[]).map(f=>({...f,id:nextId(),tenantId:a.tenantId,noticeId:id,uploadedAt:now}));
  files.forEach(f=>store.put('attachments',f));
  const notice={id,type:'oa_notice',tenantId:a.tenantId,ownerId:a.id,deptId:row.deptId,name:`制度发布 · ${row.name}（${row.edition}）`,category:'制度通知',content:`请查阅《${row.name}》，文件编号 ${row.code}，版本 ${row.edition}，生效日期 ${row.startDate}。\n${body.note}`,audienceType:'',audienceIds:'[]',status:'draft',publishAt:'',officeDocumentId:row.id,documentEdition:row.edition,acknowledgementRequired:body.acknowledgement==='需要签收',materials:JSON.stringify(files.map(noticeMaterialMetadata))};
  store.put('hr_records',notice);store.audit(a,'生成制度通知草稿',id,row.id);return notice;
}
export function documentReceipts(s,tenantId,documentId) {
  return s.hr_records.filter(r=>r.type==='user_notification'&&r.tenantId===tenantId&&r.officeDocumentId===documentId).map(n=>({id:n.id,name:s.users.find(u=>u.tenantId===tenantId&&u.id===n.ownerId)?.realName||'历史接收人',sentAt:n.createdAt,readAt:n.readAt||'',acknowledgedAt:n.acknowledgedAt||'',required:!!n.acknowledgementRequired,title:n.title}));
}
export function deliverOfficeReminders(store,now=Date.now()) {
  const s=store.load(),known=new Set(s.hr_records.filter(r=>r.type==='user_notification').map(r=>r.id)),planned=[];
  const add=(r,userId,kind,title,message)=>{
    const user=s.users.find(u=>u.id===userId&&u.tenantId===r.tenantId&&u.enabled);
    if(!user)return;
    const rules=businessRules(s,user,r,'read');
    if(!rules.length)return;
    const key=r.type.replace('biz_',''),id=stableId(store, `office-reminder:${r.id}:${kind}:${userId}`);
    if(known.has(id))return;
    const modes=fieldModes(rules,r.type);
    planned.push({id,type:'user_notification',tenantId:r.tenantId,ownerId:userId,title,message:Object.values(modes).every(m=>m==='full')?message:'您有一项行政事务需要处理，请查看详情。',createdAt:new Date(now).toISOString(),isRead:false,dismissed:false,link:`/business/office/${key}`,query:{recordId:r.id}});known.add(id);
  };
  const today=new Date(now).toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
  for(const r of s.hr_records) {
    if(r.type==='biz_meetings'&&r.status==='approved'&&Date.parse(r.endAt)>now) {
      for(const userId of new Set([r.ownerId,...(r.memberIds||[])])) {
        add(r,userId,`reserved:${r.version}`,'会议预约提醒',`会议《${r.name}》已预约，开始时间 ${new Date(r.startAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}。`);
        if(Date.parse(r.startAt)>now&&Date.parse(r.startAt)-now<=30*60000)add(r,userId,`starting:${r.startAt}`,'会议即将开始',`会议《${r.name}》将在30分钟内开始，请准时参加。`);
      }
    }
    if(r.type==='biz_services'&&r.status==='active') {
      add(r,r.handlerId,`assigned:${r.version}`,'办公服务待处理',`请处理《${r.name}》，期限 ${r.dueDate}。`);
      if(r.dueDate<today)add(r,r.handlerId,`overdue:${r.dueDate}`,'办公服务已超期',`《${r.name}》已超过处理期限，请及时处理。`);
    }
    if(r.type==='biz_services'&&r.status==='review')add(r,r.ownerId,`review:${r.version}`,'办公服务待确认',`《${r.name}》已提交处理结果，请确认或退回。`);
    if(r.type==='biz_officecontracts'&&r.status==='approved') {
      const days=Math.ceil((Date.parse(r.endDate+'T23:59:59+08:00')-now)/86400000);
      if(days<=(r.remindDays??30))add(r,r.handlerId||r.ownerId,`expiry:${r.endDate}`,'行政合同到期提醒',`《${r.name}》${days<0?'已到期':`将在 ${days} 天后到期`}，请安排续签或结项。`);
    }
    if(r.type==='biz_handovers'&&r.status==='active')for(const task of r.tasks||[])if(task.status!=='completed'&&task.dueDate<today)add(r,task.handlerId,`task-overdue:${task.id}:${task.dueDate}`,'行政交接事项超期',`《${r.name}》中的“${task.name}”已超期，请及时办理。`);
  }
  if(planned.length)store.transaction(()=>{for(const notice of planned)store.put('hr_records',notice);});
  return planned.length;
}
export function meetingCancelled(store,s,a,row) {
  for(const id of new Set([row.ownerId,...(row.memberIds||[])])) {
    const user=s.users.find(u=>u.id===id&&u.tenantId===a.tenantId&&u.enabled);
    if(!user||!businessRules(s,user,row,'read').length)continue;
    const visible=Object.values(fieldModes(businessRules(s,user,row,'read'),row.type)).every(m=>m==='full');
    store.put('hr_records',{id:stableId(store, `office-cancel:${row.id}:${row.version}:${id}`),type:'user_notification',tenantId:a.tenantId,ownerId:id,title:'会议预约已取消',message:visible?`《${row.name}》已取消，原预约时间已释放。`:'会议预约已取消，请查看详情。',createdAt:new Date().toISOString(),isRead:false,dismissed:false,link:'/business/office/meetings',query:{recordId:row.id}});
  }
}
