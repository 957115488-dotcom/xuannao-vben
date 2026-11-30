<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElEmpty } from 'element-plus';
import type {
  BusinessContext,
  BusinessRow,
  BusinessStep,
} from '#/api/business';
import ProductMindBoard from './ProductMindBoard.vue';
import ProductRecordActions from './ProductRecordActions.vue';
const props = defineProps<{
  rows: BusinessRow[];
  context?: BusinessContext;
  groups: { id: string; count: number }[];
  page: number;
  canCreate: boolean;
}>();
const emit = defineEmits<{
  open: [row: BusinessRow];
  edit: [row: BusinessRow];
  action: [row: BusinessRow, step: BusinessStep];
  select: [index: number];
  create: [productId: string];
  dirty: [value: boolean];
  saved: [row: BusinessRow];
}>();
const selected = computed(
  () => props.groups[Math.min(props.page, props.groups.length) - 1],
);
const stage = ref('');
const boardDirty = ref(false);
const board = ref<InstanceType<typeof ProductMindBoard>>();
const current = computed(
  () => props.rows.find((r) => r.id === stage.value) || props.rows[0],
);
const relation = (id: string) =>
  props.context?.relations.productId?.find((p) => p.id === id);
async function selectProduct(index: number) {
  if (props.groups[index]?.id === selected.value?.id) return;
  if ((await board.value?.canLeave()) ?? true) emit('select', index);
}
async function selectStage(id: string) {
  if (id === current.value?.id) return;
  if ((await board.value?.canLeave()) ?? true) stage.value = id;
}
watch(
  () => selected.value?.id,
  () => {
    stage.value = '';
  },
);
async function changeProduct(event: Event) {
  const select = event.target as HTMLSelectElement;
  await selectProduct(props.groups.findIndex((g) => g.id === select.value));
  select.value = selected.value?.id || '';
}
async function changeStage(event: Event) {
  const select = event.target as HTMLSelectElement;
  await selectStage(select.value);
  select.value = current.value?.id || '';
}
async function run(action:()=>void){if((await board.value?.canLeave())??true)action();}
defineExpose({canLeave:async()=> (await board.value?.canLeave())??true});
</script>
<template>
  <section class="roadmap-workspace" aria-label="产品路线图白板">
    <ElEmpty
      v-if="!groups.length"
      description="暂无路线图，请调整筛选或新增阶段"
    />
    <template v-else>
      <header class="board-navigation">
        <label class="product-picker"
          ><span>产品</span
          ><select
            aria-label="选择产品白板"
            :value="selected?.id"
            @change="changeProduct"
          >
            <option v-for="group in groups" :key="group.id" :value="group.id">
              {{ relation(group.id)?.name || '产品信息不可见' }}
            </option>
          </select></label
        >
        <span class="divider"></span>
        <label class="stage-picker"
          ><span>阶段</span
          ><select
            aria-label="选择阶段白板"
            :value="current?.id"
            @change="changeStage"
          >
            <option v-for="row in rows" :key="row.id" :value="row.id">
              {{ row.name?.split(' · ').at(-1) }} ·
              {{ context?.statuses[row.status || ''] }}
            </option>
          </select></label
        >
        <ElButton
          v-if="
            canCreate &&
            selected &&
            relation(selected.id) &&
            !relation(selected.id)?.disabled
          "
          link
          @click="run(()=>$emit('create', selected!.id))"
          >＋ 新增阶段</ElButton
        >
      </header>
      <template v-if="current"
        ><ProductMindBoard
          ref="board"
          :row="current"
          :context="context"
          @dirty="
            boardDirty = $event;
            $emit('dirty', $event);
          "
          @saved="$emit('saved', $event)" />
        <div class="record-tools">
          <span>阶段资料</span
          ><ProductRecordActions
            :row="current"
            @open="row=>run(()=>$emit('open', row))"
            @edit="row=>run(()=>$emit('edit', row))"
            @action="(row, step) => run(()=>$emit('action', row, step))"
          /></div
      ></template>
    </template>
  </section>
</template>
<style scoped>
.board-navigation {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 0 0 14px;
  flex-wrap: wrap;
}
.board-navigation label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.board-navigation label > span {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  flex-shrink: 0;
}
.board-navigation select {
  background: var(--el-bg-color);
  border: 0;
  font-size: 14px;
  font-weight: 600;
  max-width: 340px;
  padding: 6px 26px 6px 4px;
  cursor: pointer;
  text-overflow: ellipsis;
}
.divider {
  height: 20px;
  width: 1px;
  background: var(--el-border-color-lighter);
}
.board-navigation > .el-button {
  margin-left: auto;
}
.record-tools {
  display: flex;
  align-items: center;
  gap: 18px;
  padding-top: 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
select:focus-visible {
  outline: 2px solid var(--el-color-primary);
  border-radius: 4px;
}
@media (max-width: 900px) {
  .board-navigation {
    gap: 8px;
  }
  .board-navigation select {
    max-width: 230px;
  }
  .divider {
    display: none;
  }
}
</style>
