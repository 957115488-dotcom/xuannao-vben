<script setup lang="ts">
import ElDrawer from '#/components/people-office/PeopleOfficeDrawer';
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';

import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import {
  ElButton,
  ElInput,
  ElCheckbox,
  ElCheckboxGroup,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTag,
} from 'element-plus';
import RbacPage from './RbacPage.vue';
import { computed, onMounted, ref } from 'vue';
import type { Grant } from '#/api/rbac';
import {
  actionLabels,
  actionsForType,
  fieldsForType,
  newFields,
  typeLabels,
} from '#/api/rbac';
import FieldPolicyEditor from './FieldPolicyEditor.vue';
import { clone, useRbacContext } from './useRbacContext';
const {
  context,
  loading,
  saving,
  failure,
  refresh,
  saveRecord,
  remove,
  resourceName,
  userName,
  roleName,
} = useRbacContext(true);
const grantOpen = ref(false);
const grant = ref<Grant>({
  id: '',
  resourceId: '',
  subjectType: 'user',
  subjectId: '',
  actions: ['read'],
  fields: newFields(),
  enabled: true,
  expiresAt: '',
});
const grantType = computed(
  () =>
    context.value?.resourceOptions.find((r) => r.id === grant.value.resourceId)
      ?.type || 'project',
);
function changeResource() {
  grant.value.fields = newFields(grantType.value);
  grant.value.actions = ['read'];
}
function editGrant(value?: Grant) {
  grant.value = value
    ? clone(value)
    : {
        id: '',
        resourceId: '',
        subjectType: 'user',
        subjectId: '',
        actions: ['read'],
        fields: newFields(),
        enabled: true,
        expiresAt: '',
      };
  grant.value.fields = { ...newFields(grantType.value), ...grant.value.fields };
  grantOpen.value = true;
}
async function save() {
  if (!grant.value.resourceId || !grant.value.subjectId) {
    ElMessage.warning('请填写必填项');
    return;
  }
  if (await saveRecord('grants', grant.value)) grantOpen.value = false;
}
onMounted(refresh);
const listQuery = ref('');
const listRows = computed(() => (context.value?.grants || []).filter(r => [resourceName(r.resourceId),r.subjectType === 'user' ? userName(r.subjectId) : roleName(r.subjectId)].some(v => String(v || '').toLowerCase().includes(listQuery.value.trim().toLowerCase()))));
const { draft: filterDraft, apply: applyFilters, reset: resetDraft } = useFilterDraft({ listQuery });
function resetFilters() { listQuery.value = ''; resetDraft(); }
</script>

<template>
  <RbacPage
    title="资源授权"
    description="向用户或角色单独授权某条资源，设置字段范围与有效期。"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton :icon="actionIcons.add" v-if="context" type="primary" @click="editGrant()"
        >新增授权</ElButton
      ></template
    >
    <template v-if="context">

      <ListTable v-loading="loading" table-key="grants-1" :data="listRows"
         @filters-apply="applyFilters" @filters-reset="resetFilters">
<template #filter-prefix><ElInput data-filter-key="listQuery" v-model="filterDraft.listQuery" :prefix-icon="actionIcons.search" clearable placeholder="搜索列表内容" aria-label="搜索列表内容" @keyup.enter="applyFilters" /></template>
<ElTableColumn :sort-keys="['resourceId']" :filter-options="context.resourceOptions.map(r => ({value:r.id,label:r.name}))" filter-kind="select" :sort-value="row => resourceName(row.resourceId)" label="资源" min-width="240"
          ><template #default="{ row }">{{
            resourceName(row.resourceId)
          }}</template></ElTableColumn
        ><ElTableColumn :sort-keys="['subjectType', 'subjectId']" :filter-keys="['subjectId']" :filter-options="[...context.users.map(u => ({value:u.id,label:'用户 · ' + u.realName})), ...context.roles.map(r => ({value:r.id,label:'角色 · ' + r.name}))]" filter-kind="select" :sort-value="row => row.subjectType === 'user' ? userName(row.subjectId) : roleName(row.subjectId)" label="授权对象" min-width="160"
          ><template #default="{ row }">{{
            row.subjectType === 'user'
              ? userName(row.subjectId)
              : roleName(row.subjectId)
          }}</template></ElTableColumn
        ><ElTableColumn :sort-keys="['actions']" :sort-labels="actionLabels" label="允许操作" min-width="180"
          ><template #default="{ row }">{{
            row.actions.map((a: string) => actionLabels[a]).join('、')
          }}</template></ElTableColumn
        ><ElTableColumn :sort-keys="['expiresAt', 'enabled']" :sort-value="row => row.expiresAt ? new Date(row.expiresAt).toLocaleString() : '长期有效'" label="有效期" min-width="190"
          ><template #default="{ row }"
            >{{
              row.expiresAt
                ? new Date(row.expiresAt).toLocaleString()
                : '长期有效'
            }}<ElTag v-if="!row.enabled" type="info">停用</ElTag></template
          ></ElTableColumn
        ><ElTableColumn label="操作" width="160"
          ><template #default="{ row }"
            ><ElButton :icon="actionIcons.edit" link type="primary" @click="editGrant(row as Grant)"
              >编辑</ElButton
            ><ElButton
              link
              type="danger"
              @click="remove('grants', row.id, resourceName(row.resourceId))"
              >撤销</ElButton
            ></template
          ></ElTableColumn
        ></ListTable
      >
    </template>
    <template #dialogs>
      <ElDrawer v-model="grantOpen" title="资源单独授权" size="min(760px, 96vw)"
        ><ElForm label-position="top"
          ><ElFormItem label="具体资源 *"
            ><ElSelect
              v-model="grant.resourceId"
              filterable
              @change="changeResource"
              ><ElOption
                v-for="r in context?.resourceOptions"
                :key="r.id"
                :label="`${typeLabels[r.type]} · ${r.name}`"
                :value="r.id" /></ElSelect></ElFormItem
          ><ElFormItem label="授权给"
            ><ElSelect
              v-model="grant.subjectType"
              @change="grant.subjectId = ''"
              ><ElOption label="用户" value="user" /><ElOption
                label="角色"
                value="role" /></ElSelect></ElFormItem
          ><ElFormItem label="授权对象 *"
            ><ElSelect v-model="grant.subjectId" filterable
              ><template v-if="grant.subjectType === 'user'"
                ><ElOption
                  v-for="u in context?.users"
                  :key="u.id"
                  :label="`${u.realName} (${u.username})`"
                  :value="u.id" /></template
              ><template v-else
                ><ElOption
                  v-for="r in context?.roles"
                  :key="r.id"
                  :label="r.name"
                  :value="r.id" /></template></ElSelect></ElFormItem
          ><ElFormItem label="允许操作"
            ><ElCheckboxGroup v-model="grant.actions"
              ><template
                v-for="(label, key) in actionsForType(grantType)"
                :key="key"
                ><ElCheckbox v-if="key !== 'create'" :value="key">{{
                  label
                }}</ElCheckbox></template
              ></ElCheckboxGroup
            ></ElFormItem
          ><ElFormItem label="有效期（留空为长期）"
            ><ElDatePicker
              v-model="grant.expiresAt"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm:ssZ"
              clearable /></ElFormItem
          ><ElFormItem label="启用授权"
            ><ElSwitch v-model="grant.enabled" /></ElFormItem
          ><ElFormItem label="这条授权允许访问的字段"
            ><FieldPolicyEditor
              v-model="grant.fields"
              :labels="fieldsForType(grantType)"
              :complete-read="grantType.startsWith('fin_')" /></ElFormItem></ElForm
        ><template #footer
          ><ElButton @click="grantOpen = false">取消</ElButton
          ><ElButton :icon="actionIcons.save" type="primary" :loading="saving" @click="save"
            >保存授权</ElButton
          ></template
        ></ElDrawer
      >
    </template>
  </RbacPage>
</template>
