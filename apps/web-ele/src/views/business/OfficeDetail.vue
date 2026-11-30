<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { computed } from 'vue';
import { ElButton, ElDescriptions, ElDescriptionsItem, ElTag, ElTimeline, ElTimelineItem } from 'element-plus';
import type { BusinessContext, BusinessField, BusinessModule, BusinessRow } from '#/api/business';
import OfficeAttachments from './OfficeAttachments.vue';
import OfficeOperations from './OfficeOperations.vue';
import { officeFieldLabel, officePresentation, officeStatusType } from './office-presentation';
const props = defineProps<{ record?: BusinessRow; module: BusinessModule; context?: BusinessContext }>();
const open = defineModel<boolean>();
defineEmits<{ changed: [] }>();
const fields = computed(() => props.module.fields.filter(f => props.record && Object.hasOwn(props.record, f.key) && !['files','items','textarea'].includes(f.kind) && !['name','supplier','room'].includes(f.key) && !(props.module.key === 'assets' && f.key === 'memberIds')));
const textFields = computed(() => props.module.fields.filter(f => f.kind === 'textarea' && props.record?.[f.key]));
function display(f: BusinessField) {
  const v = props.record?.[f.key];
  if (v === '***') return '***';
  if (v === undefined || v === null || v === '') return '—';
  if (f.kind === 'member') return props.context?.members.find(m => m.id === v)?.name || '不可见人员';
  if (f.kind === 'department') return props.context?.departments.find(d => d.id === v)?.name || '不可见部门';
  if (f.kind === 'relation') return props.context?.relations[f.key]?.find(r => r.id === v)?.name || '关联记录不可见';
  if (f.kind === 'members') return Array.isArray(v) ? v.map(id => props.context?.members.find(m => m.id === id)?.name || '不可见人员').join('、') || '—' : '—';
  if (f.kind === 'money') return `¥ ${Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`;
  if (f.kind === 'datetime') return new Date(v).toLocaleString('zh-CN', { hour12: false });
  return String(v);
}
</script>
<template>
  <ElDialog v-model="open" :title="`${officePresentation[module.key]?.noun || module.title}详情`" width="min(1080px,94vw)" top="5vh" class="office-dialog office-detail" destroy-on-close read-only>
    <template v-if="record">
      <div class="record-heading"><strong :title="record.name">{{ record.name || '业务记录' }}</strong><ElTag :type="officeStatusType(record.status)">{{ context?.statuses[record.status || ''] || '—' }}</ElTag></div>
      <OfficeOperations :module-key="module.key" :record-id="record.id" :version="record.version" :context="context" @changed="$emit('changed')">
        <template #basic>
          <ElDescriptions :column="2" border>
            <ElDescriptionsItem v-for="f in fields" :key="f.key" :label="officeFieldLabel(module.key, f)" :span="f.kind === 'members' ? 2 : 1">{{ display(f) }}</ElDescriptionsItem>
            <ElDescriptionsItem v-if="typeof record.amount === 'number' && !fields.some(f => f.key === 'amount')" label="金额合计">¥ {{ record.amount.toLocaleString('zh-CN', { minimumFractionDigits: 2 }) }}</ElDescriptionsItem>
          </ElDescriptions>
        </template>
        <template #supplemental>
          <template v-for="f in textFields" :key="f.key"><h3 class="section-title">{{ officeFieldLabel(module.key, f) }}</h3><p class="office-text">{{ record[f.key] }}</p></template>
          <template v-if="Array.isArray(record.files)"><h3 class="section-title">附件</h3><OfficeAttachments :files="record.files" :module-key="module.key" :record-id="record.id" /></template>
        </template>
        <template #history="{ labels }">
          <ElTimeline class="record-history"><ElTimelineItem v-for="(entry, i) in (record.history || []).filter((h: any) => !labels.includes(h.action))" :key="i" :timestamp="new Date(entry.at).toLocaleString('zh-CN', { hour12: false })"><strong>{{ entry.action }} · {{ entry.actor }}</strong><p class="office-text">{{ entry.note || '—' }}</p></ElTimelineItem></ElTimeline>
        </template>
      </OfficeOperations>
    </template>
    <template #footer><ElButton @click="open = false">关闭</ElButton></template>
  </ElDialog>
</template>
<style scoped>
.record-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 12px; }
.record-heading strong { font-size: 16px; overflow-wrap: anywhere; }
.record-heading .el-tag { flex-shrink: 0; }
.record-history { padding: 12px 8px 0; }
</style>
