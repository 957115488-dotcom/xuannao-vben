<script setup lang="ts">
import ElDrawer from '#/components/people-office/PeopleOfficeDrawer';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';

import ListTable from '#/components/dense-table/ListTable';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTag,
} from 'element-plus';
import RbacPage from './RbacPage.vue';
import { computed, onMounted, ref, watch } from 'vue';
import type { Role } from '#/api/rbac';
import {
  actionsForType,
  api,
  fieldsForType,
  newPolicies,
  scopeLabels,
  typeLabels,
} from '#/api/rbac';
import FieldPolicyEditor from './FieldPolicyEditor.vue';
import { clone, useRbacContext } from './useRbacContext';
import { completePolicies } from './policy-model';
const { context, loading, saving, failure, refresh, saveRecord, remove } =
  useRbacContext(true);
const roleOpen = ref(false);
const role = ref<Role>({
  id: '',
  name: '',
  enabled: true,
  description: '',
  policies: newPolicies(),
});
const policyType = ref('project');
const activePolicy = computed(() => role.value.policies[policyType.value]!);
const readOnlyScope = computed(() => ['published','finance_source'].includes(activePolicy.value.scope));
watch(() => activePolicy.value.scope, () => {
  if(readOnlyScope.value)activePolicy.value.actions=activePolicy.value.actions.filter(action=>['read','export'].includes(action));
});
function editRole(value?: Role) {
  role.value = value
    ? {
        ...clone(value),
        policies: completePolicies(newPolicies(), value.policies),
      }
    : {
        id: '',
        name: '',
        enabled: true,
        description: '',
        policies: newPolicies(),
      };
  policyType.value = Object.keys(typeLabels).find(type => role.value.policies[type]?.actions.length && role.value.policies[type]?.scope !== 'none') || 'project';
  if (role.value.system) {
    for (const [type, policy] of Object.entries(role.value.policies)) {
      policy.scope = 'all';
      policy.actions = Object.keys(actionsForType(type));
      for (const key of Object.keys(policy.fields)) policy.fields[key] = { read: 'full', write: true };
    }
  }
  roleOpen.value = true;
}
async function save() {
  if (!role.value.name.trim()) {
    ElMessage.warning('请填写必填项');
    return;
  }
  if (await saveRecord('roles', role.value)) roleOpen.value = false;
}
onMounted(refresh);
const listQuery = ref('');
const listRows = computed(() => (context.value?.roles || []).filter(r => [r.name,r.description].some(v => String(v || '').toLowerCase().includes(listQuery.value.trim().toLowerCase()))));
const membersOpen = ref(false);
const membersRole = ref<Role>();
const memberIds = ref<string[]>([]);
const originalMemberIds = ref<string[]>([]);
const membersSaving = ref(false);
const membersChanged = computed(() => JSON.stringify([...memberIds.value].sort()) !== JSON.stringify([...originalMemberIds.value].sort()));
const memberCount = (id: string) => context.value?.users.filter(user => user.roleIds.includes(id)).length || 0;
const authorizedModules = (value: Role) => value.system ? Object.keys(typeLabels) : Object.keys(typeLabels).filter(type => value.policies[type]?.scope !== 'none' && value.policies[type]?.actions.length);
function editMembers(value: Role) {
  membersRole.value = value;
  originalMemberIds.value = (context.value?.users || []).filter(user => user.roleIds.includes(value.id)).map(user => user.id);
  memberIds.value = [...originalMemberIds.value];
  membersOpen.value = true;
}
async function reloadMembers() {
  if (await refresh()) {
    const latest = context.value?.roles.find(r => r.id === membersRole.value?.id);
    if (latest) editMembers(latest); else membersOpen.value = false;
  }
}
async function saveMembers() {
  if (!membersRole.value || membersSaving.value || membersRole.value.system) return;
  membersSaving.value = true;
  try {
    const result = await api.assignRoleMembers(membersRole.value.id, memberIds.value, originalMemberIds.value);
    ElMessage.success(`成员已保存：新增 ${result.added} 人，移除 ${result.removed} 人`);
    membersOpen.value = false;
    await refresh();
  } catch { /* The request client displays validation and conflict messages. */ }
  finally { membersSaving.value = false; }
}
const { draft: filterDraft, apply: applyFilters, reset: resetDraft } = useFilterDraft({ listQuery });
function resetFilters() { listQuery.value = ''; resetDraft(); }
</script>

<template>
  <RbacPage
    title="角色权限"
    description="先配置角色的操作、数据范围和字段权限，再分配成员；保存后对成员的后续请求生效。"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton :icon="actionIcons.add" v-if="context" type="primary" @click="editRole()"
        >新增角色</ElButton
      ></template
    >
    <template v-if="context">

      <ListTable v-loading="loading" table-key="roles-1" :data="listRows" row-key="id"
         @filters-apply="applyFilters" @filters-reset="resetFilters">
<template #filter-prefix><ElInput data-filter-key="listQuery" v-model="filterDraft.listQuery" :prefix-icon="actionIcons.search" clearable placeholder="搜索列表内容" aria-label="搜索列表内容" @keyup.enter="applyFilters" /></template>
<ElTableColumn
          prop="name"
          label="角色名称"
          min-width="160"
        /><ElTableColumn
          prop="description"
          label="说明"
          min-width="250"
        /><ElTableColumn :sort-value="row => authorizedModules(row as Role).length" label="授权模块与数据范围" min-width="260"
          ><template #default="{ row }"
            ><span v-if="row.system">全部模块 · 全部数据</span>
            <template v-else><div v-for="t in authorizedModules(row).slice(0, 3)" :key="t">{{ typeLabels[t] }}：{{ scopeLabels[row.policies[t].scope] }}</div><span v-if="authorizedModules(row).length > 3">共 {{ authorizedModules(row).length }} 个授权模块</span><span v-if="!authorizedModules(row).length">尚未配置授权</span></template></template
          ></ElTableColumn
        ><ElTableColumn :sort-keys="['enabled']" :sort-labels="{true:'启用',false:'停用'}" label="状态" width="90"
          ><template #default="{ row }"
            ><ElTag :type="row.enabled ? 'success' : 'info'">{{
              row.enabled ? '启用' : '停用'
            }}</ElTag></template
          ></ElTableColumn
        ><ElTableColumn label="已分配成员" :sort-value="row => memberCount(row.id)" width="130"><template #default="{ row }"><ElButton link :type="memberCount(row.id) ? 'primary' : 'warning'" @click="editMembers(row as Role)">{{ memberCount(row.id) }} 人</ElButton></template></ElTableColumn
        ><ElTableColumn label="操作" width="250"
          ><template #default="{ row }"
            ><ElButton link type="primary" @click="editRole(row as Role)">{{
              row.system ? '查看策略' : '配置权限'
            }}</ElButton
            ><ElButton link type="primary" @click="editMembers(row as Role)">{{ row.system ? '查看成员' : '分配成员' }}</ElButton
            ><ElButton :icon="actionIcons.remove"
              v-if="!row.system"
              link
              type="danger"
              @click="remove('roles', row.id, row.name)"
              >删除</ElButton
            ></template
          ></ElTableColumn
        ></ListTable
      >
    </template>
    <template #dialogs>
      <ElDialog v-model="membersOpen" :title="`角色成员 · ${membersRole?.name || ''}`" width="min(640px, 96vw)" :close-on-click-modal="!!membersRole?.system && !membersSaving" :show-close="!membersSaving" :close-on-press-escape="!membersSaving">
        <ElAlert v-if="membersRole?.system" title="内置管理员角色受保护，此处仅查看成员。" type="info" :closable="false" />
        <ElAlert v-else-if="membersRole && !membersRole.enabled" title="该角色已停用，分配后暂不产生权限。" type="warning" :closable="false" />
        <ElForm label-position="top" style="margin-top:16px">
          <ElFormItem label="成员账号（可按姓名、账号、部门搜索）">
            <ElSelect v-model="memberIds" multiple filterable collapse-tags collapse-tags-tooltip :max-collapse-tags="6" style="width:100%" :disabled="membersSaving || membersRole?.system" placeholder="选择需要使用此角色的账号">
              <ElOption v-for="user in context?.users" :key="user.id" :value="user.id" :disabled="user.username === 'vben'" :label="`${user.realName}（${user.username}）· ${context?.depts.find(d => d.id === user.deptId)?.name || '未分配部门'}${user.enabled ? '' : ' · 账号停用'}`" />
            </ElSelect>
          </ElFormItem>
        </ElForm>
        <p>已选择 {{ memberIds.length }} 人。只调整当前角色，保留每个账号的其他角色。</p>
        <template #footer><ElButton :disabled="membersSaving" @click="membersOpen = false">关闭</ElButton><ElButton :icon="actionIcons.refresh" :disabled="membersSaving" :loading="loading" @click="reloadMembers">重新加载</ElButton><ElButton :icon="actionIcons.save" v-if="!membersRole?.system" type="primary" :loading="membersSaving" :disabled="!membersChanged || loading" @click="saveMembers">保存成员</ElButton></template>
      </ElDialog>
      <ElDrawer :read-only="!!role.system"
        v-model="roleOpen"
        :title="role.id ? `角色权限 · ${role.name}` : '新增角色'"
        size="min(760px, 96vw)"
      >
        <ElAlert v-if="role.system" title="内置管理员拥有全部管理权限，此处仅供查看。" type="info" :closable="false" />
        <ElForm label-position="top"
          ><ElFormItem label="角色名称 *"
            ><ElInput v-model="role.name" :disabled="role.system" maxlength="100" /></ElFormItem
          ><ElFormItem label="说明"
            ><ElInput v-model="role.description" :disabled="role.system" maxlength="500" /></ElFormItem
          ><ElFormItem label="启用角色"
            ><ElSwitch v-model="role.enabled" :disabled="role.system"
          /></ElFormItem>
          <ElFormItem label="业务模块"><ElSelect v-model="policyType" filterable placeholder="搜索需要配置的业务模块" style="width:100%"><ElOption v-for="(label, key) in typeLabels" :key="key" :label="label" :value="key" /></ElSelect></ElFormItem>
          <ElFormItem label="允许操作"
            ><ElCheckboxGroup v-model="activePolicy.actions" :disabled="role.system"
              ><ElCheckbox
                v-for="(label, key) in actionsForType(policyType)"
                :key="key"
                :value="key"
                :disabled="readOnlyScope && !['read','export'].includes(key)"
                >{{ label }}</ElCheckbox
              ></ElCheckboxGroup
            ></ElFormItem
          >
          <ElFormItem label="数据范围"
            ><ElSelect v-model="activePolicy.scope" :disabled="role.system"
              ><ElOption
                v-for="(label, key) in scopeLabels"
                :key="key"
                :label="label"
                :value="key" /></ElSelect
          ></ElFormItem>
          <ElFormItem
            v-if="activePolicy.scope === 'custom'"
            label="允许的部门（仅所选部门）"
            ><ElSelect v-model="activePolicy.deptIds" :disabled="role.system" multiple
              ><ElOption
                v-for="d in context?.depts"
                :key="d.id"
                :label="d.name"
                :value="d.id" /></ElSelect
          ></ElFormItem>
          <ElFormItem label="字段权限"
            ><FieldPolicyEditor
              :labels="fieldsForType(policyType)"
              :complete-read="policyType.startsWith('fin_')"
              v-model="activePolicy.fields"
              :disabled="role.system"
          /></ElFormItem> </ElForm
        ><ElAlert
          title="多角色采用授权合并。资源单独授权也会增加权限；撤销访问时需同时检查这些授权来源。"
          type="info"
          :closable="false"
        />
        <template #footer
          ><ElButton @click="roleOpen = false">关闭</ElButton
          ><ElButton :icon="actionIcons.save"
            v-if="!role.system"
            type="primary"
            :loading="saving"
            @click="save"
            >保存角色权限</ElButton
          ></template
        >
      </ElDrawer>
    </template>
  </RbacPage>
</template>
