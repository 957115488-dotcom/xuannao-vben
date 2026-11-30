import { businessRules, fieldModes } from './business-model.mjs';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
export function officeCalendar(state,actor,url) {
  const from=url.searchParams.get('from'),to=url.searchParams.get('to');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||''))fail(400,'请选择日历日期范围');
  const start=Date.parse(from+'T00:00:00+08:00'),end=Date.parse(to+'T23:59:59+08:00');
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<start||end-start>31*86400000)fail(400,'日期范围最多31天');
  const rows=state.hr_records.filter(r=>r.tenantId===actor.tenantId);
  const rooms=rows.filter(r=>r.type==='biz_rooms'&&r.status==='active'&&businessRules(state,actor,r,'read').length).map(r=>{
    const modes=fieldModes(businessRules(state,actor,r,'read'),r.type);
    return {id:r.id,name:modes.name==='full'?r.name:'会议室',location:modes.location==='full'?r.location:'',capacity:modes.capacity==='full'?r.capacity:undefined,openTime:modes.openTime==='full'?r.openTime:'',closeTime:modes.closeTime==='full'?r.closeTime:''};
  });
  if(!rooms.length&&!businessRules(state,actor,{type:'biz_meetings',tenantId:actor.tenantId,ownerId:actor.id,deptId:actor.deptId},'read').length)fail(403,'没有会议预约权限');
  const events=rows.filter(r=>r.type==='biz_meetings'&&['approved','completed'].includes(r.status)&&rooms.some(room=>room.id===r.roomId)&&Date.parse(r.startAt)<=end&&Date.parse(r.endAt)>=start).map(r=>{
    const rules=businessRules(state,actor,r,'read'),visible=rules.length&&Object.values(fieldModes(rules,r.type)).every(m=>m==='full');
    return {id:visible?r.id:undefined,roomId:r.roomId,name:visible?r.name:'已占用',startAt:r.startAt,endAt:r.endAt,status:r.status};
  });
  return {rooms,events};
}
