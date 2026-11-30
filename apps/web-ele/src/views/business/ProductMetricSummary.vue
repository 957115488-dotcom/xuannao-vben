<script setup lang="ts">
import { computed } from 'vue';
import { ElTag } from 'element-plus';
import type { BusinessRow } from '#/api/business';
import { bt } from '#/locales/business';
const props = defineProps<{ record: BusinessRow; compact?:boolean }>();
const numeric = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const cells = computed(() => [
  { key: 'baselineValue', label: '基线', color: 'var(--el-text-color-placeholder)' },
  { key: 'targetValue', label: '目标', color: 'var(--el-color-primary-light-5)' },
  { key: 'actualValue', label: '实际', color: 'var(--el-color-primary)' },
]);
const maximum = computed(() => Math.max(1, ...cells.value.map(cell => numeric(props.record[cell.key]) ? Math.abs(props.record[cell.key]) : 0)));
const tone = computed(() => props.record.result === '达成目标' ? 'success' : props.record.result === '未达目标' ? 'warning' : 'info');
const format = (value: unknown) => numeric(value) ? value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) : value === '***' ? bt('已脱敏') : '—';
</script>

<template>
  <section class="metric-summary" :class="{compact}" :aria-label="bt('验证指标对比')">
    <header><div><strong>{{ record.metric || bt('验证指标') }}</strong><span>{{ record.direction === '***' ? bt('已脱敏') : record.direction }}</span></div><ElTag :type="tone">{{ record.result === '***' ? bt('已脱敏') : record.result || bt('尚未形成结论') }}</ElTag></header>
    <div class="metric-values"><article v-for="cell in cells" :key="cell.key" :class="{actual:cell.key==='actualValue'}"><span>{{ bt(cell.label) }}</span><div><strong>{{ format(record[cell.key]) }}</strong><small>{{ record.unit === '***' ? '' : record.unit }}</small></div><div class="metric-track" aria-hidden="true"><i v-if="numeric(record[cell.key])" :style="{width:`${Math.abs(record[cell.key])/maximum*100}%`,background:cell.color}" /></div></article></div>
    <footer><span>{{ bt('有效样本') }} <b>{{ format(record.sampleSize) }}</b></span><span>{{ record.startDate || '—' }} — {{ record.dueDate || '—' }}</span><span v-if="record.status==='pending'">{{ bt('结论待确认') }}</span><span v-else-if="record.status==='completed'">{{ bt('结论已确认') }}</span></footer>
  </section>
</template>

<style scoped>
.metric-summary{border:1px solid var(--el-color-primary-light-8);border-radius:10px;background:var(--el-color-primary-light-9);padding:16px}header,header>div{display:flex;align-items:center;gap:12px}header{justify-content:space-between;flex-wrap:wrap}header strong{font-size:15px}header span{font-size:12px;color:var(--el-text-color-secondary)}.metric-values{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;margin-top:18px}.metric-values article>span{font-size:12px;color:var(--el-text-color-secondary)}.metric-values article>div:not(.metric-track){display:flex;align-items:baseline;gap:6px;margin:4px 0 10px;flex-wrap:wrap}.metric-values strong{font-size:26px;line-height:1.2;font-variant-numeric:tabular-nums}.metric-values small{font-size:12px;color:var(--el-text-color-secondary)}.actual strong{color:var(--el-color-primary)}.metric-track{height:5px;background:var(--el-fill-color);border-radius:4px;overflow:hidden}.metric-track i{display:block;height:100%;border-radius:4px}footer{display:flex;flex-wrap:wrap;gap:16px;border-top:1px solid var(--el-color-primary-light-8);padding-top:12px;margin-top:16px;color:var(--el-text-color-secondary);font-size:12px}footer b{color:var(--el-text-color-regular);font-weight:600}@media(max-width:700px){.metric-values{gap:12px}.metric-values strong{font-size:21px}}
.compact{padding:12px}.compact .metric-values{margin-top:8px;gap:16px}.compact .metric-values article{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.compact .metric-values article>div:not(.metric-track){margin:0}.compact .metric-values strong{font-size:19px}.compact .metric-track{display:none}.compact footer{margin-top:9px;padding-top:9px}
</style>
