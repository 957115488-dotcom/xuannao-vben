<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue';
import { businessModules } from '#/api/business';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { bt } from '#/locales/business';

const Records = defineAsyncComponent(() => import('./BusinessRecords.vue'));
const emit = defineEmits<{ changed: [] }>();
const opened = ref(false);
const target = ref<{ key: string; id?: string; intent?: 'edit'; defaults?:Record<string,string>; session: number }>();
const recordRef = ref<{ canLeave: () => Promise<boolean> }>();
const title = computed(() => businessModules.find(module => module.key === target.value?.key)?.title || '业务详情');
let session = 0;
async function show(key: string, id?: string, intent?: 'edit', defaults?:Record<string,string>) {
  if (opened.value && recordRef.value && !(await recordRef.value.canLeave())) return;
  target.value = { key, id, intent, defaults, session: ++session };
  opened.value = true;
}
async function close(done: () => void) {
  if (!recordRef.value || await recordRef.value.canLeave()) { opened.value=false; done(); }
}
defineExpose({ show });
</script>

<template>
  <ElDialog v-if="opened" v-model="opened" :title="bt(title)" width="min(1280px,96vw)" class="research-record-dialog" :before-close="close" :close-on-click-modal="false" destroy-on-close append-to-body>
    <Records v-if="target" :key="target.session" ref="recordRef" :module-key="target.key" research-dialog :embedded="{recordId:target.id,customerId:'',intent:target.intent,create:!target.id,defaults:target.defaults}" @changed="emit('changed')" @done="opened=false" />
  </ElDialog>
</template>

<style>
.research-record-dialog.el-dialog { height:90dvh; }
.research-record-dialog .inline-record-panel > .business-form { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:16px; }
@media(max-width:760px) { .research-record-dialog .inline-record-panel > .business-form { grid-template-columns:minmax(0,1fr); } }
</style>
