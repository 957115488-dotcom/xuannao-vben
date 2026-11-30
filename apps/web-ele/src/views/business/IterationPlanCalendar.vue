<script setup lang="ts">
import {computed, ref, watch} from 'vue';
import {ElButton, ElDatePicker} from 'element-plus';
import type {BusinessContext, BusinessRow, BusinessStep} from '#/api/business';
import {businessLocale, bt} from '#/locales/business';
import {calendarDate, calendarDay, calendarLayout, isoWeek, iterationPeriod, monday} from './iteration-calendar';

const props=defineProps<{rows: BusinessRow[]; context?: BusinessContext; productId: string}>();
const emit=defineEmits<{open:[row:BusinessRow]; edit:[row:BusinessRow]; action:[row:BusinessRow,step:BusinessStep]}>();
function today() {
  const now=new Date();
  return calendarDay(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`)!;
}
const start=ref(monday(today())-14), weekCount=ref(8);
const end=computed(()=>start.value+weekCount.value*7-1);
const dateInput=computed({get:()=>calendarDate(start.value),set:(value:string|null)=>{const day=calendarDay(value);if(day!==undefined)start.value=monday(day);}});
const weeks=computed(()=>Array.from({length:weekCount.value},(_,index)=>{
  const day=start.value+index*7;
  return {day,from:calendarDate(day),to:calendarDate(day+6),...isoWeek(day),current:today()>=day&&today()<=day+6};
}));
const scheduled=computed(()=>props.rows.filter(row=>iterationPeriod(row)).sort((a,b)=>String(a.startDate).localeCompare(String(b.startDate))||String(a.dueDate).localeCompare(String(b.dueDate))||a.id.localeCompare(b.id)));
const arranged=computed(()=>calendarLayout(props.rows,start.value,weekCount.value*7));
const canvasHeight=computed(()=>Math.max(160,44+(Math.max(-1,...arranged.value.map(item=>item.lane))+1)*86));
const months=computed(()=>{
  const groups: {key:string;label:string;days:number}[]=[];
  for(let day=start.value;day<=end.value;day++){
    const date=calendarDate(day),key=date.slice(0,7),last=groups.at(-1);
    if(last?.key===key)last.days++;
    else groups.push({key,label:new Intl.DateTimeFormat(businessLocale.value,{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')),days:1});
  }
  return groups;
});
const legend=computed(()=>[...new Set(arranged.value.map(item=>item.row.status||''))]);
const unplaced=computed(()=>props.rows.filter(row=>!iterationPeriod(row)));
const todayOffset=computed(()=>(today()-start.value+0.5)/(weekCount.value*7)*100);
const owner=(row:BusinessRow)=>row._memberNames?.[row.assigneeId]||props.context?.members.find(item=>item.id===row.assigneeId)?.name||bt('待指派 / 不可见');
const status=(row:BusinessRow)=>bt(props.context?.statuses[row.status||'']||'状态未知');
const description=(row:BusinessRow)=>`${row.name||bt('未命名迭代')} · ${row.startDate} — ${row.dueDate} · ${status(row)}`;
function locateFirst() {const first=scheduled.value[0];if(first)start.value=monday(iterationPeriod(first)!.start);}
function move(direction:number) {start.value+=direction*weekCount.value*7;}
watch(()=>props.productId,()=>{start.value=monday(today())-14;});
</script>

<template>
  <section class="iteration-calendar" :aria-label="bt('迭代周历')">
    <div class="calendar-toolbar">
      <div class="calendar-navigation">
        <div class="date-navigation">
          <ElButton :aria-label="bt('上一时段')" @click="move(-1)">‹</ElButton>
          <ElButton @click="start=monday(today())">{{ bt('本周') }}</ElButton>
          <ElButton :aria-label="bt('下一时段')" @click="move(1)">›</ElButton>
        </div>
        <strong class="calendar-range">{{ calendarDate(start) }}<span>—</span>{{ calendarDate(end) }}</strong>
      </div>
      <div class="calendar-navigation calendar-tools">
        <ElButton link :disabled="!scheduled.length" @click="locateFirst">{{ bt('最早迭代') }}</ElButton>
        <ElDatePicker v-model="dateInput" type="date" value-format="YYYY-MM-DD" :clearable="false" :aria-label="bt('定位日期')" :placeholder="bt('定位日期')" style="width:140px" />
        <div class="week-switch" role="group" :aria-label="bt('显示周数')"><button v-for="count in [4,8,12]" :key="count" :aria-pressed="weekCount===count" @click="weekCount=count">{{ bt('{count} 周',{count}) }}</button></div>
      </div>
    </div>

    <div class="calendar-scroll">
      <div class="calendar-canvas" :style="{minWidth:weekCount*112+'px'}" :aria-label="bt('迭代周期日历')">
        <div class="month-headings"><div v-for="month in months" :key="month.key" :style="{width:month.days/(weekCount*7)*100+'%'}">{{ month.label }}</div></div>
        <div class="calendar-week-headings" :style="{gridTemplateColumns:'repeat('+weekCount+',minmax(0,1fr))'}">
          <div v-for="week in weeks" :key="week.day" class="week-header" :class="{'current-week':week.current}">
            <strong>{{ bt('第 {week} 周',{week:week.week}) }}</strong>
            <span>{{ week.from.slice(5) }} — {{ week.to.slice(5) }}</span>
          </div>
        </div>
        <div class="calendar-surface" :style="{minHeight:canvasHeight+'px'}">
          <div class="week-backgrounds" :style="{gridTemplateColumns:'repeat('+weekCount+',minmax(0,1fr))'}" aria-hidden="true">
            <div v-for="week in weeks" :key="week.day" :class="{'current-week':week.current}" />
          </div>
          <div v-if="todayOffset>=0&&todayOffset<=100" class="today-line" :style="{left:todayOffset+'%'}" aria-hidden="true"><span>{{ bt('今天') }}</span></div>
              <button v-for="item in arranged" :key="item.row.id" class="period-bar" :class="['status-'+item.row.status,{'continues-before':item.span.before,'continues-after':item.span.after}]" :style="{left:item.span.left+'%',width:item.span.width+'%',top:(28+item.lane*86)+'px'}" :aria-label="description(item.row)" :title="description(item.row)" aria-haspopup="dialog" @click="emit('open',item.row)">
                <span v-if="item.span.before" class="continuation" aria-hidden="true">‹</span>
                <span class="period-bar-text"><strong>{{ item.row.name||bt('未命名迭代') }}</strong><small>{{ item.row.startDate }} — {{ item.row.dueDate }}</small><span class="period-meta"><span class="period-owner">{{ owner(item.row) }}</span><span class="period-status"><i />{{ status(item.row) }}</span></span></span>
                <span v-if="item.span.after" class="continuation" aria-hidden="true">›</span>
              </button>
          <div v-if="!arranged.length" class="calendar-empty">{{ bt(context&&!context.relations.productId?.length?'暂无可访问的产品':'此时段暂无迭代安排') }}</div>
        </div>
      </div>
    </div>
    <div class="calendar-footer"><span>{{ bt('本时段 {count} 条迭代',{count:arranged.length}) }}</span><div class="calendar-legend"><span v-for="key in legend" :key="key" :class="'status-'+key"><i />{{ bt(context?.statuses[key]||'状态未知') }}</span></div></div>
    <section v-if="unplaced.length" class="calendar-unplaced">
      <h3>{{ bt('日期未提供或不可见') }} · {{ unplaced.length }}</h3>
      <div v-for="row in unplaced" :key="row.id"><ElButton link @click="emit('open',row)">{{ row.name||bt('未命名迭代') }}</ElButton><ElButton v-if="row._access.writable.length" size="small" @click="emit('edit',row)">{{ bt('编辑') }}</ElButton></div>
    </section>
  </section>
</template>

<style scoped>
.iteration-calendar { --calendar-line:var(--el-border-color-extra-light); min-width:0; background:var(--el-bg-color); border:1px solid var(--el-border-color-lighter); border-top:0; border-radius:0 0 14px 14px; overflow:hidden; box-shadow:0 4px 18px #182d4b05; }
.calendar-toolbar,.calendar-navigation { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.calendar-toolbar { justify-content:space-between; padding:8px 14px; }
.calendar-navigation :deep(.el-button) { margin:0; }
.calendar-range { display:flex; align-items:center; gap:8px; color:var(--el-text-color-primary); font-size:14px; font-weight:600; font-variant-numeric:tabular-nums; }
.calendar-range>span { color:var(--el-text-color-placeholder); font-weight:400; }
.date-navigation { display:flex; border:1px solid var(--el-border-color-lighter); border-radius:8px; overflow:hidden; }
.date-navigation :deep(.el-button) { border:0; border-radius:0; background:transparent; padding:6px 10px; height:28px; }
.date-navigation :deep(.el-button):first-child,.date-navigation :deep(.el-button):last-child { font-size:20px; color:var(--el-text-color-secondary); }
.week-switch { display:flex; padding:3px; gap:2px; border-radius:8px; background:var(--el-fill-color-light); border:1px solid var(--el-border-color-extra-light); }
.week-switch button { padding:4px 10px; border-radius:5px; font-size:12px; white-space:nowrap; color:var(--el-text-color-secondary); cursor:pointer; }
.week-switch button[aria-pressed="true"] { background:var(--el-bg-color); color:var(--el-color-primary); font-weight:600; box-shadow:0 1px 4px #142f5014; }
.calendar-tools { gap:10px; }
.calendar-tools :deep(.el-date-editor) { --el-input-border-radius:6px; height:28px; }
.iteration-calendar { display:flex; flex-direction:column; flex:1; }
.calendar-toolbar,.calendar-footer,.calendar-unplaced,.month-headings,.calendar-week-headings { flex-shrink:0; }
.calendar-scroll { display:flex; flex-direction:column; flex:1; overflow:auto; }
.calendar-canvas { display:flex; flex-direction:column; flex:1; }
.month-headings { display:flex; height:27px; background:var(--el-fill-color-extra-light); border-block:1px solid var(--calendar-line); font-size:12px; font-weight:600; color:var(--el-text-color-regular); }
.month-headings>div { padding:4px 12px; border-right:1px solid var(--calendar-line); overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.calendar-week-headings { display:grid; position:sticky; top:0; z-index:4; background:var(--el-bg-color); border-bottom:1px solid var(--calendar-line); }
.week-header { padding:7px 4px; text-align:center; border-right:1px solid var(--calendar-line); font-size:13px; }
.week-header strong { display:inline-block; line-height:22px; padding:0 8px; border-radius:6px; font-weight:500; }
.week-header span { display:block; margin-top:2px; color:var(--el-text-color-secondary); font-size:11px; font-variant-numeric:tabular-nums; }
.week-header.current-week { background:color-mix(in srgb,var(--el-color-primary) 3%,var(--el-bg-color)); }
.week-header.current-week strong { background:var(--el-color-primary); color:white; font-weight:600; }
.calendar-surface { flex:1; position:relative; background:var(--el-bg-color); }
.week-backgrounds { display:grid; position:absolute; inset:0; pointer-events:none; }
.week-backgrounds>div { border-right:1px solid var(--calendar-line); }
.week-backgrounds>div:nth-child(even) { background:color-mix(in srgb,var(--el-text-color-primary) 1%,transparent); }
.week-backgrounds .current-week { background:color-mix(in srgb,var(--el-color-primary) 3%,transparent)!important; }
.period-bar { --event-color:var(--el-color-primary); position:absolute; height:76px; display:flex; align-items:center; gap:5px; padding:0; border:1px solid color-mix(in srgb,var(--event-color) 22%,var(--el-border-color-extra-light)); border-left:3px solid var(--event-color); background:linear-gradient(115deg,color-mix(in srgb,var(--event-color) 7%,var(--el-bg-color)),var(--el-bg-color)); border-radius:9px; cursor:pointer; overflow:hidden; text-align:left; z-index:2; box-sizing:border-box; max-width:100%; box-shadow:0 2px 5px #183d6506; transition:box-shadow .15s,border-color .15s; }
.period-bar:hover,.period-bar[aria-expanded="true"] { border-color:var(--event-color); box-shadow:0 5px 14px #183d6514; z-index:3; }
.status-completed { --event-color:var(--el-color-success); }
.status-review { --event-color:var(--el-color-warning); }
.status-cancelled { --event-color:var(--el-text-color-secondary); }
.period-bar-text { min-width:0; flex:1; padding:8px 10px; overflow:hidden; }
.period-bar-text strong { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13px; font-weight:600; color:var(--el-text-color-primary); }
.period-bar-text small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-top:3px; font-size:11px; font-weight:400; color:var(--el-text-color-secondary); font-variant-numeric:tabular-nums; }
.period-meta { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:5px; font-size:11px; white-space:nowrap; }
.period-owner { color:var(--el-text-color-regular); overflow:hidden; text-overflow:ellipsis; }
.period-status { display:flex; align-items:center; gap:5px; color:var(--event-color); flex-shrink:0; }
.period-status i,.calendar-legend i { width:6px; height:6px; border-radius:50%; background:var(--event-color,var(--el-color-primary)); }
.continuation { flex-shrink:0; color:var(--event-color); }
.continues-before { border-left-style:dashed; border-left-width:1px; border-top-left-radius:0; border-bottom-left-radius:0; }
.continues-after { border-right-style:dashed; border-top-right-radius:0; border-bottom-right-radius:0; }
.today-line { position:absolute; top:0; bottom:0; width:1px; background:color-mix(in srgb,var(--el-color-primary) 36%,transparent); pointer-events:none; z-index:1; }
.today-line>span { position:absolute; top:4px; left:0; padding:1px 5px; border-radius:0 4px 4px 0; font-size:10px; white-space:nowrap; color:var(--el-color-primary); background:var(--el-color-primary-light-9); }
.calendar-empty { position:relative; padding-top:64px; text-align:center; color:var(--el-text-color-secondary); font-size:14px; }
.calendar-footer { display:flex; flex-wrap:wrap; justify-content:space-between; gap:12px; padding:7px 14px; color:var(--el-text-color-secondary); font-size:12px; border-top:1px solid var(--calendar-line); }
.calendar-legend { display:flex; gap:18px; }
.calendar-legend>span { display:flex; gap:6px; align-items:center; }
.calendar-unplaced { padding:16px; border-top:1px solid var(--el-border-color-lighter); }
.calendar-unplaced h3 { font-size:13px; margin:0 0 12px; }
.calendar-unplaced>div { display:flex; gap:12px; margin-top:8px; }
button:focus-visible { outline:2px solid var(--el-color-primary); outline-offset:2px; }
@media(max-width:1100px) { .calendar-toolbar { gap:12px; } .calendar-range { font-size:13px; } }
</style>
