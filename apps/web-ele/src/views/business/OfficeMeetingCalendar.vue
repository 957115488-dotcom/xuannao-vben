<script setup lang="ts">
import { actionIcons } from '#/components/people-office/icons';
import { computed, ref, watch } from 'vue';
import { ElAlert, ElButton, ElCalendar, ElEmpty, ElOption, ElSelect, ElTag } from 'element-plus';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { requestClient } from '#/api/request';
const props = defineProps<{ canCreate: boolean; revision: number }>();
const emit = defineEmits<{ open: [id: string]; reserve: [roomId: string, date: string] }>();
type Booking = { id?: string; roomId: string; name: string; startAt: string; endAt: string; status: string };
type Room = { id: string; name: string; location: string; capacity?: number; openTime: string; closeTime: string };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
const dateKey = (v: Date) => `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`;
const selected = ref(new Date(`${today()}T12:00:00`));
const date = computed(() => dateKey(selected.value));
const month = computed(() => date.value.slice(0,7));
const roomId = ref(''), loading = ref(false), error = ref('');
const rooms = ref<Room[]>([]), bookings = ref<Booking[]>([]);
const selectedRoom = computed(() => rooms.value.find(r => r.id === roomId.value));
const scope = computed(() => bookings.value.filter(b => !roomId.value || b.roomId === roomId.value));
const overlaps = (b: Booking, d: string) => Date.parse(b.startAt) < Date.parse(`${d}T00:00:00+08:00`)+86400000 && Date.parse(b.endAt) > Date.parse(`${d}T00:00:00+08:00`);
const records = computed(() => scope.value.filter(b => overlaps(b,date.value)).sort((a,b) => Date.parse(a.startAt)-Date.parse(b.startAt)));
const hasBooking = (d: string) => scope.value.some(b => overlaps(b,d));
const time = (s: string) => new Date(s).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false});
const bookingDay = (s: string) => new Date(s).toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
const timeLabel = (s: string) => `${bookingDay(s)===date.value?'':bookingDay(s).slice(5)+' '}${time(s)}`;
const roomName = (id: string) => rooms.value.find(r => r.id === id)?.name || '会议室';
let sequence = 0;
async function load() {
  const seq=++sequence; loading.value=true; error.value='';
  try {
    const last = new Date(selected.value.getFullYear(),selected.value.getMonth()+1,0);
    const data=await requestClient.get<{rooms:Room[];events:Booking[]}>('/business/meetings/calendar',{params:{from:`${month.value}-01`,to:dateKey(last)}});
    if(seq===sequence) { rooms.value=data.rooms;bookings.value=data.events;if(roomId.value&&!data.rooms.some(r=>r.id===roomId.value))roomId.value=''; }
  } catch { if(seq===sequence){ rooms.value=[];bookings.value=[];error.value='预约记录加载失败，请刷新重试'; } }
  finally { if(seq===sequence)loading.value=false; }
}
function moveMonth(offset: number) { selected.value=new Date(selected.value.getFullYear(),selected.value.getMonth()+offset,1,12); }
watch(()=>[month.value,props.revision],()=>void load(),{immediate:true});
</script>
<template>
  <section class="meeting-workspace" v-loading="loading">
    <aside class="meeting-date-panel">
      <ElCalendar v-model="selected">
        <template #header>
          <strong>{{selected.getFullYear()}} 年 {{selected.getMonth()+1}} 月</strong>
          <div class="month-actions"><ElButton text aria-label="上个月" @click="moveMonth(-1)">‹</ElButton><ElButton text @click="selected=new Date(`${today()}T12:00:00`)">今天</ElButton><ElButton text aria-label="下个月" @click="moveMonth(1)">›</ElButton></div>
        </template>
        <template #date-cell="{data}"><div class="meeting-day" :class="{'is-today':data.day===today()}"><span>{{Number(data.day.slice(-2))}}</span><i v-if="hasBooking(data.day)" aria-label="有预约" /></div></template>
      </ElCalendar>
      <div class="calendar-legend"><i /> 有预约 <span>选择日期查看当天记录</span></div>
    </aside>
    <div class="meeting-records">
      <div class="meeting-records-heading">
        <div><h3>{{date}} <small>{{selected.toLocaleDateString('zh-CN',{weekday:'long'})}}</small></h3><p>预约记录 · {{records.length}} 条</p></div>
        <div class="meeting-records-actions">

          <ElButton v-if="canCreate" type="primary" :disabled="loading||!!error||!rooms.length||date<today()" @click="emit('reserve',roomId,date)">预约当天</ElButton>
        </div>
      </div>
      <p v-if="selectedRoom" class="room-description">{{selectedRoom.location}}<template v-if="selectedRoom.capacity"> · {{selectedRoom.capacity}} 人</template><template v-if="selectedRoom.openTime"> · 开放时间 {{selectedRoom.openTime}}—{{selectedRoom.closeTime}}</template></p>
      <ElAlert v-if="error" :title="error" type="error" :closable="false"><ElButton :icon="actionIcons.refresh" link type="primary" @click="load">重新加载</ElButton></ElAlert>
      <ElTable v-else :data="records" border stripe max-height="520" @filters-reset="roomId = ''">
        <template #filter-prefix><ElSelect data-filter-key="roomId" v-model="roomId" clearable placeholder="全部会议室" aria-label="筛选会议室" style="width:200px"><ElOption v-for="room in rooms" :key="room.id" :label="room.name" :value="room.id" /></ElSelect></template>
        <ElTableColumn :filter-keys="['startAt','endAt']" label="预约时间" min-width="145"><template #default="{row}">{{timeLabel(row.startAt)}}—{{timeLabel(row.endAt)}}</template></ElTableColumn>
        <ElTableColumn prop="name" label="会议主题" min-width="200" show-overflow-tooltip><template #default="{row}"><ElButton v-if="row.id" link type="primary" @click="emit('open',row.id)">{{row.name}}</ElButton><span v-else>已占用</span></template></ElTableColumn>
        <ElTableColumn :sort-keys="['roomId']" :sort-value="row => roomName(row.roomId)" label="会议室" min-width="160" show-overflow-tooltip><template #default="{row}">{{roomName(row.roomId)}}</template></ElTableColumn>
        <ElTableColumn :sort-value="row => row.status === 'completed' ? '已结束' : '已预约'" :filter-options="['已结束','已预约']" label="状态" width="90"><template #default="{row}"><ElTag :type="row.status==='completed'?'info':'success'">{{row.status==='completed'?'已结束':'已预约'}}</ElTag></template></ElTableColumn>
        <ElTableColumn label="操作" width="80" fixed="right"><template #default="{row}"><ElButton :icon="actionIcons.view" v-if="row.id" link type="primary" @click="emit('open',row.id)">查看详情</ElButton><span v-else>—</span></template></ElTableColumn>
        <template #empty><ElEmpty :image-size="72" :description="rooms.length?'当天暂无预约，可选择其他日期或新增预约':'暂无可用会议室'" /></template>
      </ElTable>
      <p class="meeting-records-note">展示已预约和已结束的记录；草稿及已取消的预约可在“全部记录”中查看。</p>
    </div>
  </section>
</template>
<style scoped>
.meeting-workspace{display:grid;grid-template-columns:320px minmax(0,1fr);gap:24px;align-items:start}
.meeting-date-panel{border:1px solid var(--el-border-color-lighter);border-radius:8px;overflow:hidden}
.meeting-date-panel :deep(.el-calendar__header){padding:12px;align-items:center}
.meeting-date-panel :deep(.el-calendar__body){padding:8px 10px}
.meeting-date-panel :deep(.el-calendar-table thead th){padding:8px 0;font-size:12px}
.meeting-date-panel :deep(.el-calendar-day){height:42px;padding:2px}
.meeting-day{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;height:100%;font-size:13px}
.meeting-day.is-today{color:var(--el-color-primary);font-weight:600}
.meeting-day i,.calendar-legend>i{width:5px;height:5px;border-radius:50%;background:var(--el-color-primary)}
.month-actions{display:flex;align-items:center}.month-actions .el-button{margin:0;padding:4px 8px}
.calendar-legend{display:flex;align-items:center;gap:6px;padding:4px 12px 14px;font-size:12px;color:var(--el-text-color-secondary)}.calendar-legend span{margin-left:auto}
.meeting-records{min-width:0}.meeting-records-heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}
.meeting-records-heading h3{margin:0;font-size:16px;font-weight:600}.meeting-records-heading small{margin-left:8px;font-weight:400;font-size:13px;color:var(--el-text-color-secondary)}
.meeting-records-heading p,.room-description,.meeting-records-note{margin:6px 0 0;font-size:12px;color:var(--el-text-color-secondary)}
.meeting-records-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.room-description{margin-bottom:12px}.meeting-records-note{margin-top:12px}
@media(max-width:1100px){.meeting-workspace{grid-template-columns:280px minmax(0,1fr);gap:16px}}
@media(max-width:760px){.meeting-workspace{grid-template-columns:minmax(0,1fr)}.meeting-date-panel{max-width:360px}}
</style>
