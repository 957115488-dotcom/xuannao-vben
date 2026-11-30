<script setup lang="ts">
import { bt } from '#/locales/business';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { computed, ref } from 'vue';
import { ElButton, ElCheckbox, ElCheckboxGroup, ElEmpty, ElInput, ElOption, ElSelect } from 'element-plus';
import type { BusinessMember } from '#/api/business';
import DepartmentSelect from './DepartmentSelect.vue';
const props = defineProps<{ members: BusinessMember[]; departments: { id: string; name: string; parentId: string }[]; multiple?: boolean; placeholder?: string; disabled?: boolean }>();
const model = defineModel<string | string[]>();
const open = ref(false), search = ref(''), department = ref('');
const draft = ref<string[]>([]);
const filtered = computed(() => {
  const ids = new Set(department.value ? [department.value] : []);
  for (let changed = true; changed;) { changed = false; for (const d of props.departments) if (ids.has(d.parentId) && !ids.has(d.id)) { ids.add(d.id); changed = true; } }
  const q = search.value.trim().toLowerCase();
  return props.members.filter(m => (!department.value || ids.has(m.deptId)) && `${m.name} ${m.employeeNo} ${m.department}`.toLowerCase().includes(q));
});
function begin() { draft.value = Array.isArray(model.value) ? [...model.value] : []; department.value = ''; search.value = ''; open.value = true; }
const selectedVisibleCount = computed(() => {
  const selected = new Set(draft.value);
  return filtered.value.filter(member => !member.disabled && selected.has(member.id)).length;
});
const allVisibleSelected = computed({
  get: () => filtered.value.some(member => !member.disabled) && selectedVisibleCount.value === filtered.value.filter(member => !member.disabled).length,
  set: (checked: boolean) => {
    const visibleIds = new Set(filtered.value.filter(member => !member.disabled).map(member => member.id));
    draft.value = checked
      ? [...new Set([...draft.value, ...visibleIds])]
      : draft.value.filter(id => !visibleIds.has(id));
  },
});
const partiallySelected = computed(() => selectedVisibleCount.value > 0 && !allVisibleSelected.value);
</script>
<template>
  <div class="office-member-select">
    <ElSelect v-model="model" :multiple="multiple" filterable clearable collapse-tags collapse-tags-tooltip :max-collapse-tags="2" :disabled="disabled" :placeholder="placeholder || bt(multiple ? '选择人员，可搜索姓名、工号或部门' : '选择人员')">
      <ElOption v-for="m in members" :key="m.id" :value="m.id" :disabled="m.disabled" :label="[m.name, m.department, m.employeeNo].filter(Boolean).join(' · ')"><div class="office-option"><span>{{ m.name }} <small>{{ m.employeeNo }}</small></span><small>{{ m.department }}</small></div></ElOption>
    </ElSelect>
    <ElButton v-if="multiple" :disabled="disabled" @click="begin">{{ bt("按部门选择") }}</ElButton>
    <ElDialog v-model="open" :title="bt('选择人员')" width="min(760px,94vw)" top="6vh" append-to-body destroy-on-close class="office-dialog" :close-on-click-modal="false">
      <div class="member-picker-filters"><DepartmentSelect v-model="department" :departments="departments" :placeholder="bt('全部部门（包含下级）')" /><ElInput :prefix-icon="actionIcons.search" v-model="search" clearable :placeholder="bt('搜索姓名 / 工号 / 部门')" /></div>
      <div class="member-picker-toolbar"><ElCheckbox v-model="allVisibleSelected" :indeterminate="partiallySelected" :disabled="!filtered.some(member => !member.disabled)">{{ bt("全选") }}</ElCheckbox><span>{{ bt('已选 {selected} 人 · 当前 {visible} 人', {selected:draft.length, visible:filtered.length}) }}</span></div>
      <ElCheckboxGroup v-model="draft" class="member-picker-list"><ElCheckbox v-for="m in filtered" :key="m.id" :value="m.id" :disabled="m.disabled"><span>{{ m.name }} <small>{{ m.employeeNo }}</small></span><small>{{ m.department }}</small></ElCheckbox></ElCheckboxGroup>
      <ElEmpty v-if="!filtered.length" :description="bt('没有匹配的人员')" :image-size="50" />
      <template #footer><ElButton @click="open = false">{{ bt("取消") }}</ElButton><ElButton type="primary" @click="model = [...draft]; open = false">{{ bt('确定（{count} 人）', {count:draft.length}) }}</ElButton></template>
    </ElDialog>
  </div>
</template>
<style scoped>
.office-member-select { display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; }
.office-member-select > .el-select { flex: 1; min-width: 0; }
.member-picker-filters { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.member-picker-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 8px 0; font-size: 12px; color: var(--el-text-color-secondary); }
.member-picker-toolbar .el-checkbox { margin-right: 0; }
.member-picker-list { max-height: 320px; overflow: auto; display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; }
.member-picker-list .el-checkbox { margin: 0; height: 38px; min-width: 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.member-picker-list :deep(.el-checkbox__label) { display: flex; flex: 1; justify-content: space-between; gap: 10px; overflow: hidden; }
small { color: var(--el-text-color-secondary); font-size: 12px; }
@media(max-width:540px) { .member-picker-list, .member-picker-filters { grid-template-columns: 1fr; } }
</style>
