<script setup lang="ts">
import { ElEmpty, ElPagination, ElTag } from 'element-plus';
import { createIconifyIcon } from '@vben/icons';
import type { BusinessContext, BusinessRow, BusinessStep } from '#/api/business';
import { productPortfolioStatusType } from './product-status';
import ProductRecordActions from './ProductRecordActions.vue';
const props=defineProps<{ rows: BusinessRow[]; context?: BusinessContext; page: number; size: number; total: number }>();
defineEmits<{ open:[row:BusinessRow];edit:[row:BusinessRow];action:[row:BusinessRow,step:BusinessStep];pageChange:[page:number];sizeChange:[size:number] }>();
const Users=createIconifyIcon('lucide:users-round'), Target=createIconifyIcon('lucide:target');
const text=(row:BusinessRow,key:string)=>typeof row[key]==='string'&&row[key]?row[key]:'—';
const owner=(row:BusinessRow)=>row.assigneeId ? row._memberNames?.[row.assigneeId] || props.context?.members.find(u=>u.id===row.assigneeId)?.name || '关联人员' : '—';
const department=(row:BusinessRow)=>props.context?.departments.find(d=>d.id===row.deptId)?.name || '—';
const monogram=(row:BusinessRow)=>(row.name || '产品').replace(/^【演示】/,'').slice(0,1);
const palette=(row:BusinessRow)=>['blue','violet','teal'][[...row.id].reduce((n,c)=>n+c.charCodeAt(0),0)%3];
</script>
<template>
  <section class="product-portfolio" aria-label="产品档案卡片">
    <div v-if="rows.length" class="portfolio-grid" tabindex="0" role="region" aria-label="产品档案卡片，可横向滚动">
      <article v-for="row in rows" :key="row.id" class="portfolio-card" :class="palette(row)">
        <div class="card-top"><span class="product-category">{{ text(row,'category') }}</span><ElTag size="small" effect="light" :type="productPortfolioStatusType(row.status)">{{ context?.statuses[row.status || ''] || '—' }}</ElTag></div>
        <div class="product-identity"><span class="product-monogram" aria-hidden="true">{{ monogram(row) }}</span><div><h2><button type="button" @click="$emit('open',row)">{{ row.name || '产品档案' }}</button></h2><span class="product-code">{{ text(row,'code') }}</span></div></div>
        <p class="product-positioning" :title="text(row,'positioning')">{{ text(row,'positioning') }}</p>
        <dl class="product-highlights">
          <div><dt><Users aria-hidden="true" />目标用户</dt><dd :title="text(row,'targetUsers')">{{ text(row,'targetUsers') }}</dd></div>
          <div><dt><Target aria-hidden="true" />衡量指标</dt><dd :title="text(row,'metrics')">{{ text(row,'metrics') }}</dd></div>
        </dl>
        <div class="card-owner"><span class="owner-avatar" aria-hidden="true">{{ owner(row).slice(0,1) }}</span><span>{{ owner(row) }}<small>{{ department(row) }}</small></span></div>
        <footer><ProductRecordActions :row="row" @open="$emit('open',$event)" @edit="$emit('edit',$event)" @action="(record,step)=>$emit('action',record,step)" /></footer>
      </article>
    </div>
    <ElEmpty v-else description="当前筛选条件下暂无产品" :image-size="100" />
    <div class="portfolio-pagination"><ElPagination :current-page="page" :page-size="size" :total="total" :page-sizes="[20,50,100]" layout="total, sizes, prev, pager, next" @current-change="$emit('pageChange',$event)" @size-change="$emit('sizeChange',$event)" /></div>
  </section>
</template>
<style scoped>
.product-portfolio { min-height:420px; min-width:0; }
.portfolio-grid { display:grid; grid-auto-flow:column; grid-auto-columns:min(360px,100%); gap:18px; padding:4px 1px 14px; overflow-x:auto; overscroll-behavior-x:contain; scroll-snap-type:x proximity; }
.portfolio-grid:focus-visible { outline:2px solid var(--el-color-primary); outline-offset:2px; border-radius:12px; }
.portfolio-grid>.portfolio-card { scroll-snap-align:start; }
.portfolio-card { --accent:var(--el-color-primary); --tint:var(--el-color-primary-light-9); display:flex; flex-direction:column; min-width:0; border:1px solid var(--el-border-color-lighter); border-radius:14px; background:var(--el-bg-color); padding:20px 20px 0; position:relative; overflow:hidden; transition:box-shadow .18s,border-color .18s; }
.portfolio-card.violet { --accent:#7c62b8;--tint:color-mix(in srgb,#8b6cca 9%,var(--el-bg-color)); }
.portfolio-card.teal { --accent:#168a80;--tint:color-mix(in srgb,#168a80 9%,var(--el-bg-color)); }
.portfolio-card::before { content:'';height:3px;position:absolute;inset:0 0 auto;background:var(--accent);opacity:.7; }
.portfolio-card:hover { border-color:color-mix(in srgb,var(--accent) 40%,var(--el-border-color));box-shadow:0 5px 20px #142d4810; }
.card-top { display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:20px; }
.product-category { font-size:12px;font-weight:600;color:var(--accent); }
.product-identity { display:flex;align-items:center;gap:12px;min-height:50px; }
.product-identity>div { min-width:0; }
.product-monogram { flex-shrink:0;display:grid;place-items:center;width:46px;height:46px;border-radius:12px;background:var(--tint);color:var(--accent);font-size:23px;font-weight:650; }
.product-identity h2 { margin:0;font-size:17px;line-height:1.5;font-weight:650;overflow-wrap:anywhere; }
.product-identity button { text-align:left;cursor:pointer; }
.product-identity button:hover { color:var(--el-color-primary); }
.product-identity button:focus-visible { outline:2px solid var(--el-color-primary);outline-offset:3px;border-radius:3px; }
.product-code { font-size:11px;letter-spacing:.5px;color:var(--el-text-color-secondary);overflow-wrap:anywhere; }
.product-positioning { margin:18px 0;color:var(--el-text-color-regular);font-size:13px;line-height:1.8;min-height:47px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden; }
.product-highlights { margin:0;display:grid;gap:14px;flex:1;padding:16px;border-radius:9px;background:var(--el-fill-color-lighter); }
.product-highlights dt { display:flex;align-items:center;gap:6px;font-size:11px;color:var(--el-text-color-secondary);margin-bottom:5px; }
.product-highlights dt svg { width:14px;height:14px; }
.product-highlights dd { margin:0;font-size:12px;line-height:1.7;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden; }
.card-owner { display:flex;align-items:center;gap:8px;margin:18px 0;font-size:12px; }
.owner-avatar { display:grid;place-items:center;background:var(--tint);color:var(--accent);width:28px;height:28px;border-radius:50%;font-size:12px; }
.card-owner small { margin-left:8px;color:var(--el-text-color-secondary); }
footer { border-top:1px solid var(--el-border-color-lighter);padding:13px 0; }
.portfolio-pagination { display:flex;justify-content:flex-end;margin-top:16px;overflow:auto;padding-bottom:3px; }
@media(prefers-reduced-motion:reduce){.portfolio-card{transition:none}}
</style>
