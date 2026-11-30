<script setup lang="ts">
import { ElTag } from 'element-plus';
import DenseTable from '#/components/dense-table/DenseTable.vue';
import DenseColumn from '#/components/dense-table/DenseColumn.vue';
import { peopleOfficeStatusType } from '#/components/people-office/status';
defineProps<{ hideActions?:boolean; execution: { items: Record<string, any>[]; createLinks: { label: string; path: string }[]; completed: number; total: number; overdue?:number; blocked?:number; load?:{id:string;name:string;tasks:number;estimatedHours:number;actualHours:number}[] } }>();
const statuses: Record<string,string> = { draft: '未开始', active: '进行中', review: '待验收', completed: '已完成', cancelled: '已取消' };
</script>
<template>
  <section class="project-execution">
    <h3>计划与执行</h3>
    <div class="execution-summary"><span>可见事项 <strong>{{ execution.total }}</strong> 项</span><span>已完成 <strong>{{ execution.completed }}</strong> 项</span><span>逾期 {{ execution.overdue || 0 }} 项</span><span>阻塞 {{ execution.blocked || 0 }} 项</span></div>
    <div class="execution-summary"><span v-for="person in execution.load" :key="person.id">{{person.name}}：待办 {{person.tasks}} 项，预计 {{person.estimatedHours}} / 已投入 {{person.actualHours}} 小时</span><small>统计仅包含当前账号可见事项和工时。</small></div>
    <nav v-if="!hideActions"><RouterLink v-for="link in execution.createLinks" :key="link.path" :to="link.path">{{ link.label }}</RouterLink></nav>
    <DenseTable :data="execution.items" table-key="project-execution" row-key="id" border stripe :max-height="360" empty-text="尚无可见节点或任务">
      <DenseColumn label="事项 / 类型" prop="name" min-width="220"><template #default="{row: item}"><RouterLink :to="item.path">{{ item.name || '授权事项' }}</RouterLink><small>{{ item.label }}</small></template></DenseColumn>
      <DenseColumn label="负责人" prop="assigneeName" :filter-options="[...new Set(execution.items.map(item => item.assigneeName).filter(Boolean))]" filter-kind="select" min-width="150"><template #default="{row: item}">{{ item.assigneeName || '待指派或不可见' }}<small v-if="item.collaborators?.length">协作：{{ item.collaborators.join('、') }}</small></template></DenseColumn>
      <DenseColumn label="计划日期" prop="startDate" min-width="220"><template #default="{row: item}">{{ item.startDate || '—' }} 至 {{ item.dueDate || '—' }}</template></DenseColumn>
      <DenseColumn label="实际日期 / 偏差" prop="actualEnd" min-width="220"><template #default="{row:item}">{{item.actualStart || '—'}} 至 {{item.actualEnd || '—'}}<ElTag v-if="item.overdue" type="danger">已逾期</ElTag><small>{{item.delayReason || ''}}</small></template></DenseColumn>
      <DenseColumn label="前置依赖" prop="dependsOnId" min-width="180"><template #default="{row:item}"><RouterLink v-if="item.dependency" :to="item.dependency.path">{{item.dependency.name}}</RouterLink><span v-else>{{item.dependsOnId ? '关联事项不可见' : '—'}}</span></template></DenseColumn>
      <DenseColumn label="状态 / 进度" prop="status" :sort-labels="statuses" min-width="180"><template #default="{row: item}"><ElTag :type="peopleOfficeStatusType(item.status === 'active' ? 'processing' : item.status)">{{ statuses[item.status] || '不可见' }}</ElTag><small v-if="typeof item.progress === 'number'">{{ item.progress }}%</small><small v-if="item.taskSummary">可见子任务 {{ item.taskSummary.completed }} / {{ item.taskSummary.total }} 已完成<span v-if="typeof item.taskSummary.progress === 'number'">；可见进度均值 {{ item.taskSummary.progress }}%</span></small></template></DenseColumn>
      <DenseColumn label="工时（预计 / 实际）" prop="estimatedHours" min-width="180"><template #default="{row: item}">{{ item.estimatedHours ?? '—' }} / {{ item.actualHours ?? '—' }}</template></DenseColumn>
      <DenseColumn label="阻塞" prop="blockedReason" min-width="180" show-overflow-tooltip><template #default="{row: item}">{{ item.blockedReason === '***' ? '已脱敏' : item.blockedReason || '—' }}</template></DenseColumn>
      <template #empty>尚无可见节点或任务</template>
    </DenseTable>
  </section>
</template>
<style scoped>
.project-execution { margin: 16px 0; min-width: 0; }
h3 { font-size: 15px; font-weight: 600; margin-bottom: 10px; }
.execution-summary { display: flex; flex-wrap: wrap; gap: 16px; padding: 8px 12px; margin-bottom: 12px; border-radius: 6px; background: var(--el-fill-color-light); font-size: 12px; color: var(--el-text-color-secondary); }
.execution-summary strong { color: var(--el-text-color-primary); font-variant-numeric: tabular-nums; }
nav { display: flex; flex-wrap: wrap; gap: 16px; margin: 12px 0; }
a { color: var(--el-color-primary); }
small { display: block; margin-top: 4px; color: var(--el-text-color-secondary); }
</style>
