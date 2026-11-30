<script setup lang="ts">
import { bt } from '#/locales/business';
import { ref, watch } from 'vue';
import { ElAlert, ElButton, ElEmpty, ElTabs, ElTabPane, ElTag, ElTooltip } from 'element-plus';
import { actionIcons } from '#/components/people-office/icons';
import { requestClient } from '#/api/request';
const props = defineProps<{ source: string; recordId: string; revision?: number; basicLabel?: string; localNavigation?: boolean; localCustomerParents?: boolean }>();
const emit = defineEmits<{refresh: []; open: [link: Link]}>();
interface Link { name?: string; label: string; path: string }
interface HubRecord extends Link { id: string; kind: string; status: string; owner: string; dueDate: string; blockedReason: string; result: string }
interface Hub { guidance: string; gate?: {passed:boolean;message:string}; parents: Link[]; sections: {key:string;label:string;actions:Link[];records:HubRecord[]}[] }
const data = ref<Hub>();
const active = defineModel<string>('active', { default: 'basic' });
const error = ref('');
const loading = ref(false);
let request = 0;
function actionLabel(label: string) {
  const translated = bt(label);
  return translated === label && label.startsWith('新增')
    ? bt('新增 {name}', { name: bt(label.slice(2)) })
    : translated;
}
async function load(reset = false) {
  const ticket = ++request;
  loading.value = true; error.value = '';
  if (reset) { if (!props.localNavigation) active.value = 'basic'; data.value = undefined; }
  try {
    const result = await requestClient.get<Hub>(`/business-hub/${props.source}/${encodeURIComponent(props.recordId)}`);
    if (ticket === request) data.value = result;
  } catch { if(ticket === request) error.value = '关联业务加载失败，请重试。'; }
  finally { if(ticket === request) loading.value = false; }
}
watch(() => [props.source, props.recordId], () => { void load(true); }, {immediate:true});
watch(() => props.revision, () => { void load(); });
</script>
<template>
  <section class="business-hub">
    <nav v-if="data?.parents.length" class="hub-parents" :aria-label="bt('上游业务')">
      <template v-for="parent in data.parents" :key="parent.path"><ElButton v-if="localNavigation || localCustomerParents && parent.path.startsWith('/business/customer/customers?')" link type="primary" @click="emit('open', parent)">{{ bt(parent.label) }} · {{ parent.name }}</ElButton><RouterLink v-else :to="parent.path">{{ bt(parent.label) }} · {{ parent.name }}</RouterLink></template>
    </nav>
    <ElAlert v-if="error" :title="bt(error)" type="error" :closable="false" />
    <ElAlert v-if="data?.gate" :title="bt(data.gate.passed ? '发布质量检查通过' : '发布前仍需处理')" :description="bt(data.gate.message)" :type="data.gate.passed ? 'success' : 'warning'" :closable="false" show-icon />
    <div class="hub-toolbar">
      <div class="hub-current"><slot name="actions" /></div>
      <div class="hub-tools">
        <ElTooltip v-if="data?.guidance" :content="bt(data.guidance)" placement="bottom"><ElButton :icon="actionIcons.info" :aria-label="bt('办理说明')" /></ElTooltip>
        <ElTooltip :content="bt('刷新关联')" placement="bottom"><ElButton :icon="actionIcons.refresh" :loading="loading" :aria-label="bt('刷新关联')" @click="load();emit('refresh')" /></ElTooltip>
      </div>
    </div>
    <ElTabs v-model="active" class="hub-tabs">
      <ElTabPane :label="bt(basicLabel || '基本资料与办理记录')" name="basic"><slot /></ElTabPane>
      <ElTabPane v-if="$slots.contacts" :label="bt('客户联系人')" name="contacts"><slot name="contacts" /></ElTabPane>
      <ElTabPane v-for="section in data?.sections" :key="section.key" :name="section.key" lazy>
        <template #label><span>{{ bt(section.label) }} <span class="hub-count">{{ section.records.length }}</span></span></template>
        <div class="hub-section-header"><h3>{{ bt(section.label) }}</h3>
          <div class="hub-create"><template v-for="action in section.actions" :key="action.path"><ElButton v-if="localNavigation" @click="emit('open', action)">{{ actionLabel(action.label) }}</ElButton><RouterLink v-else class="hub-create-link" :to="action.path">{{ actionLabel(action.label) }}</RouterLink></template></div>
        </div>
        <slot :name="section.key" />
        <div v-if="section.records.length && !(section.key === 'execution' && $slots.execution)" class="hub-records">
          <article v-for="row in section.records" :key="row.id" class="hub-record">
            <div><span class="hub-kind">{{ bt(row.label) }}</span><ElButton v-if="localNavigation" link type="primary" @click="emit('open', row)">{{ row.name }}</ElButton><RouterLink v-else :to="row.path" class="hub-name">{{ row.name }}</RouterLink><p v-if="row.owner || row.dueDate">{{ row.owner ? bt('负责人：{name}', {name:row.owner}) : '' }} {{ row.dueDate ? bt('计划日期：{date}', {date:row.dueDate}) : '' }}</p><p v-if="row.blockedReason" class="hub-blocked">{{ bt("阻塞：") }}{{ row.blockedReason }}</p><p v-if="row.result">{{ bt("执行结果：") }}{{ row.result }}</p></div>
            <div class="hub-record-end"><ElTag :type="row.blockedReason ? 'warning' : 'info'">{{ bt(row.status) }}</ElTag><ElButton v-if="localNavigation" link type="primary" @click="emit('open', row)">{{ bt("查看详情") }}</ElButton><RouterLink v-else :to="row.path">{{ bt("打开办理") }}</RouterLink></div>
          </article>
        </div>
        <ElEmpty v-else-if="!section.records.length && !$slots[section.key]" :image-size="55" :description="bt('暂无可见的{section}记录', {section: bt(section.label)})" />
      </ElTabPane>
    </ElTabs>
  </section>
</template>
<style scoped>
.business-hub { font-size: 14px; min-width: 0; }
.hub-toolbar, .hub-tools, .hub-current, .hub-parents, .hub-create { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.hub-toolbar { justify-content: space-between; margin: 0 0 12px; }
.hub-tools { margin-left: auto; flex-wrap: nowrap; }
.hub-tools :deep(.el-button) { width: 32px; padding: 0; margin: 0; }
.hub-current:empty { display: none; }
.hub-parents { margin: 0 0 12px; }
.hub-parents a { background: var(--el-fill-color-light); border-radius: 5px; padding: 6px 10px; color: var(--el-color-primary); }
.hub-count { font-size: 12px; margin-left: 4px; color: var(--el-text-color-secondary); }
.hub-section-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin: 12px 0; }
.hub-section-header h3 { margin: 0; font-size: 15px; font-weight: 600; }
.hub-record p { font-size: 13px; color: var(--el-text-color-secondary); margin: 6px 0; line-height: 1.6; }
.hub-create-link { padding: 6px 10px; border: 1px solid var(--el-color-primary-light-5); border-radius: 7px; color: var(--el-color-primary); }
.hub-create-link:hover { background: var(--el-color-primary-light-9); }
.hub-records { display: grid; gap: 10px; }
.hub-record { display: flex; justify-content: space-between; gap: 16px; padding: 12px; border: 1px solid var(--el-border-color-light); border-radius: 8px; }
.hub-kind { font-size: 12px; color: var(--el-text-color-secondary); display: block; margin-bottom: 6px; }
.hub-name { font-size: 15px; font-weight: 600; color: var(--el-text-color-primary); }
.hub-record-end { display: flex; flex-direction: column; gap: 12px; align-items: flex-end; white-space: nowrap; }
.hub-record-end a { color: var(--el-color-primary); }
.hub-record .hub-blocked { color: var(--el-color-warning); }
@media(max-width: 640px) { .hub-section-header { align-items: flex-start; flex-direction: column; } }
</style>
