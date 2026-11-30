<script setup lang="ts">
import { ElEmpty,ElTimeline,ElTimelineItem } from 'element-plus';
import type { BusinessRow } from '#/api/business';
defineProps<{record:BusinessRow}>();
</script>
<template>
  <section>
    <template v-if="Array.isArray(record.assignmentHistory) && record.assignmentHistory.length"><h3 class="history-title">负责人变更</h3><ElTimeline><ElTimelineItem v-for="(entry,index) in [...record.assignmentHistory].reverse()" :key="index" :timestamp="new Date(entry.at).toLocaleString('zh-CN')"><strong>{{ entry.fromName || '未指派' }} → {{ entry.toName || '未指派' }}</strong><p>{{ entry.actor }}</p></ElTimelineItem></ElTimeline></template>
    <h3 class="history-title">办理记录</h3>
    <ElTimeline v-if="record.history?.length"><ElTimelineItem v-for="(entry,index) in [...record.history].reverse()" :key="index" :timestamp="new Date(entry.at).toLocaleString('zh-CN')"><strong>{{ entry.actor }} · {{ entry.action }}</strong><p>{{ entry.note }}</p></ElTimelineItem></ElTimeline>
    <ElEmpty v-else :image-size="50" description="暂无办理记录" />
  </section>
</template>
<style scoped>.history-title{font-size:14px;font-weight:600;margin:12px 0}p{white-space:pre-wrap;line-height:1.6;margin-top:4px;color:var(--el-text-color-secondary)}:deep(.el-timeline-item){padding-bottom:14px}</style>
