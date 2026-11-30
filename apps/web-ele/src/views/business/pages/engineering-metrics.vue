<script setup lang="ts">
import { bt } from '#/locales/business';
import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import { preferences } from '@vben/preferences';
import { computed, onActivated, onMounted, ref } from 'vue';
import { ElButton, ElDatePicker, ElSelect, ElOption } from 'element-plus';
import { allResearchRows } from '../research-data';
import { businessApi, type BusinessRow, type BusinessContext } from '#/api/business';
import { selectedResearchProduct as productId } from '../research-product-selection';
const productOptions=ref<BusinessContext['relations']['productId']>([]);
let loadId=0,loadedProduct='';
onActivated(()=>{if(loadedProduct&&loadedProduct!==productId.value)void load();});
const rows = ref<Record<string, BusinessRow[]>>({}),
  loading = ref(false),
  error = ref(''),
  range = ref<string[]>([]);
const filtered = (key: string) =>
  (rows.value[key] || []).filter(
    (r) =>
      !range.value?.length ||
      (r.createdAt?.slice(0, 10) >= range.value[0]! &&
        r.createdAt?.slice(0, 10) <= range.value[1]!),
  );
const metrics = computed(() => {
  const tasks = filtered('tasks'),
    done = tasks.filter((t) => t.status === 'completed'),
    defects = filtered('defects'),
    builds = filtered('buildruns').filter((b) => b.status === 'completed'),
    runs = filtered('testruns').filter((r) => r.status === 'completed'),
    incidents = filtered('incidents');
  return [
    {
      name: '任务完成',
      value: `${done.length} / ${tasks.length}`,
      note: '已完成 / 可见任务',
    },
    {
      name: '测试通过',
      value: `${runs.filter((r) => r.result === '通过').length} / ${runs.filter((r) => typeof r.result === 'string').length}`,
      note: runs.some((r) => typeof r.result !== 'string') ? '部分结果不可见，已排除；不等同用例覆盖率' : '可见执行记录，不等同用例覆盖率',
    },
    {
      name: '未关闭缺陷',
      value: defects.filter(
        (r) => !['completed', 'cancelled'].includes(r.status || ''),
      ).length,
      note: '当前可见缺陷',
    },
    {
      name: '构建成功',
      value: `${builds.filter((b) => b.result === '成功').length} / ${builds.filter((b) => typeof b.result === 'string').length}`,
      note: builds.some((b) => typeof b.result !== 'string') ? '部分结果不可见，已排除' : '已确认的人工构建记录',
    },
    {
      name: '已发布版本',
      value: filtered('releases').filter((r) => r.status === 'published')
        .length,
      note: '已完成上线验证',
    },
    {
      name: '未关闭故障',
      value: incidents.filter(
        (r) => !['completed', 'cancelled'].includes(r.status || ''),
      ).length,
      note: '当前可见线上故障',
    },
  ];
});
const people = computed(() => {
  const map = new Map<
    string,
    {
      name: string;
      total: number;
      done: number;
      estimate: number;
      actual: number;
      estimateMissing: boolean;
      actualMissing: boolean;
    }
  >();
  for (const t of filtered('tasks')) {
    const id = t.assigneeId || 'unknown';
    if (!map.has(id))
      map.set(id, {
        name: t._memberNames?.[id] || bt('未指派 / 不可见'),
        total: 0,
        done: 0,
        estimate: 0,
        actual: 0,
        estimateMissing: false,
        actualMissing: false,
      });
    const p = map.get(id)!;
    p.total++;
    if (t.status === 'completed') p.done++;
    if (typeof t.estimatedHours === 'number') p.estimate += t.estimatedHours;
    else p.estimateMissing = true;
    if (typeof t.actualHours === 'number') p.actual += t.actualHours;
    else p.actualMissing = true;
  }
  return [...map.values()];
});
async function load() {
  const ticket=++loadId;
  loading.value = true;
  error.value = '';
  try {
    const context=await businessApi.context('tasks');
    if(ticket!==loadId)return;
    productOptions.value=context.relations.productId||[];
    if(!productOptions.value.some(p=>p.id===productId.value))productId.value=productOptions.value.find(p=>(context.productCounts?.[p.id]||0)>0)?.id||productOptions.value[0]?.id||'';
    rows.value={};
    if(!productId.value)return;
    const params={businessFilters:JSON.stringify({productId:productId.value})};
    const result = Object.fromEntries(
      await Promise.all(
        [
          'tasks',
          'testruns',
          'defects',
          'buildruns',
          'releases',
          'incidents',
        ].map(async (key) => [key, await allResearchRows(key,params)]),
      ),
    );
    if(ticket===loadId){rows.value=result;loadedProduct=productId.value;}
  } catch {
    error.value = '加载失败，请重试';
  } finally {
    if(ticket===loadId)loading.value = false;
  }
}
onMounted(load);
</script>
<template>
  <section class="metrics" v-loading="loading" :style="{
    '--metrics-footer-height': `${preferences.footer.enable ? preferences.footer.height : 0}px`,
    '--metrics-content-padding': `${preferences.app.contentPaddingTop + preferences.app.contentPaddingBottom}px`,
  }">
    <header>
      <div>
        <h1>{{ bt("研发效能分析") }}</h1>
        <p>{{ bt("仅统计当前账号可见记录；按记录创建日期筛选，不代表全公司绩效，也不作为个人排名。") }}</p>
      </div>
      <ElSelect v-model="productId" :aria-label="bt('选择产品')" style="width:260px" @change="load"><ElOption v-for="p in productOptions" :key="p.id" :value="p.id" :label="p.name" /></ElSelect>
      <ElDatePicker
        v-model="range"
        type="daterange"
        value-format="YYYY-MM-DD"
        :start-placeholder="bt('创建开始日期')"
        :end-placeholder="bt('创建结束日期')"
      /><ElButton @click="load">{{ bt("刷新数据") }}</ElButton>
    </header>
    <p v-if="error" role="alert">{{ bt(error) }}</p>
    <div class="cards">
      <article v-for="m in metrics" :key="m.name">
        <span>{{ bt(m.name) }}</span
        ><strong>{{ m.value }}</strong
        ><small>{{ bt(m.note) }}</small>
      </article>
    </div>
    <h2>{{ bt("可见任务工时汇总") }}</h2>
    <ListTable :data="people" :fill-viewport="false" table-key="engineering-metrics-people">
      <ElTableColumn prop="name" :label="bt('负责人')" min-width="150" />
      <ElTableColumn prop="total" :label="bt('任务数')" filter-kind="number" />
      <ElTableColumn prop="done" :label="bt('已完成')" filter-kind="number" />
      <ElTableColumn prop="estimate" :label="bt('预计工时')" filter-kind="number"><template #default="{row}">{{ row.estimateMissing ? bt('部分未填写或不可见') : row.estimate.toFixed(2) }}</template></ElTableColumn>
      <ElTableColumn prop="actual" :label="bt('实际工时')" filter-kind="number"><template #default="{row}">{{ row.actualMissing ? bt('部分未填写或不可见') : row.actual.toFixed(2) }}</template></ElTableColumn>
    </ListTable>
  </section>
</template>
<style scoped>
.metrics {
  margin: 16px 20px;
  padding: 16px;
  background:var(--el-bg-color);
  border:1px solid var(--el-border-color-lighter);
  border-radius:12px;
  min-height:calc(var(--vben-viewport-height, 100dvh) - var(--vben-header-height, 88px) - var(--metrics-footer-height, 0px) - var(--metrics-content-padding, 0px) - 32px);
}
header {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
h1 {
  font-size: 22px;
  font-weight: 650;
}
header p {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  margin-top: 8px;
}
.cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}
article {
  padding: 16px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  border-radius: 10px;
}
article strong,
article small {
  display: block;
}
article strong {
  font-size: 28px;
  margin: 14px 0;
}
small {
  color: var(--el-text-color-secondary);
}
h2 {
  margin: 24px 0 14px;
  font-weight: 600;
}
table {
  width: 100%;
  background: var(--el-bg-color);
  border-collapse: collapse;
}
th,
td {
  padding: 9px 12px;
  text-align: left;
  border: 1px solid var(--el-border-color-lighter);
}
@media (max-width: 900px) {
  .cards {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
