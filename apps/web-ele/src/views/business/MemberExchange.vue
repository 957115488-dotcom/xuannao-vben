<script setup lang="ts">
import { bt } from '#/locales/business';
import { computed, ref } from 'vue';
import { ElButton, ElEmpty, ElInput } from 'element-plus';
import type { BusinessMember } from '#/api/business';
const props = defineProps<{ members: BusinessMember[] }>();
const selected = defineModel<string[]>({ default: () => [] });
const leftSearch = ref('');
const rightSearch = ref('');
const match = (member: BusinessMember, query: string) =>
  `${member.name} ${member.department} ${member.employeeNo}`
    .toLowerCase()
    .includes(query.trim().toLowerCase());
const available = computed(() =>
  props.members.filter(
    (member) =>
      !selected.value.includes(member.id) && match(member, leftSearch.value),
  ),
);
const assigned = computed(() =>
  props.members.filter(
    (member) =>
      selected.value.includes(member.id) && match(member, rightSearch.value),
  ),
);
function add(ids: string[]) {
  selected.value = [...new Set([...selected.value, ...ids])];
}
function remove(ids: string[]) {
  selected.value = selected.value.filter((id) => !ids.includes(id));
}
</script>
<template>
  <div class="member-exchange">
    <section class="exchange-panel">
      <header>
        <span>{{ bt("待分配人员") }}</span><span>{{ bt('{count} 人', {count:available.length}) }}</span>
      </header>
      <ElInput
        v-model="leftSearch"
        :placeholder="bt('搜索工号 / 姓名 / 部门')"
        clearable
        size="small"
      />
      <div class="exchange-list">
        <button
          v-for="member in available"
          :key="member.id"
          type="button"
          :title="bt('点击加入右侧')"
          @click="add([member.id])"
        >
          <span
            >{{ member.name }} <small>{{ member.employeeNo }}</small></span
          ><small>{{ member.department }}</small></button
        ><ElEmpty
          v-if="!available.length"
          :image-size="45"
          :description="bt('没有符合条件的人员')"
        />
      </div>
    </section>
    <div class="exchange-controls">
      <ElButton
        :disabled="!available.length"
        @click="add(available.map((member) => member.id))"
        >{{ bt("加入 →") }}</ElButton
      ><ElButton
        :disabled="!assigned.length"
        @click="remove(assigned.map((member) => member.id))"
        >{{ bt("← 移回") }}</ElButton
      >
    </div>
    <section class="exchange-panel is-target">
      <header>
        <span>{{ bt("已选协作人员") }}</span><span>{{ bt('{count} 人', {count:selected.length}) }}</span>
      </header>
      <ElInput
        v-model="rightSearch"
        :placeholder="bt('搜索已选人员')"
        clearable
        size="small"
      />
      <div class="exchange-list">
        <button
          v-for="member in assigned"
          :key="member.id"
          type="button"
          :title="bt('点击移回左侧')"
          @click="remove([member.id])"
        >
          <span
            >{{ member.name }} <small>{{ member.employeeNo }}</small></span
          ><small>{{ member.department }}</small></button
        ><ElEmpty
          v-if="!assigned.length"
          :image-size="45"
          :description="bt('暂无符合条件的已选人员')"
        />
      </div>
    </section>
  </div>
  <p class="exchange-hint">{{ bt("点击人员可在两侧交换；中间按钮批量移动当前搜索结果，保存单据后生效。") }}</p>
</template>
<style scoped>
.member-exchange {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 92px minmax(0, 1fr);
  gap: 12px;
  width: 100%;
}
.exchange-panel {
  padding: 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color);
  min-width: 0;
}
.exchange-panel.is-target {
  border-color: var(--el-color-primary-light-5);
}
.exchange-panel header {
  display: flex;
  justify-content: space-between;
  font-weight: 600;
  font-size: 13px;
  margin-bottom: 10px;
}
.exchange-panel header span:last-child {
  color: var(--el-text-color-secondary);
}
.exchange-list {
  height: 210px;
  overflow: auto;
  margin-top: 8px;
}
.exchange-list button {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  gap: 8px;
  padding: 8px;
  text-align: left;
  border-radius: 5px;
  cursor: pointer;
}
.exchange-list button:hover {
  background: var(--el-color-primary-light-9);
}
.exchange-list small,
.exchange-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.exchange-controls {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
}
.exchange-controls :deep(.el-button) {
  margin-left: 0;
}
.exchange-hint {
  margin-top: 6px;
  line-height: 1.6;
}
@media (max-width: 640px) {
  .member-exchange {
    grid-template-columns: 1fr;
  }
  .exchange-controls {
    flex-direction: row;
  }
}
</style>
