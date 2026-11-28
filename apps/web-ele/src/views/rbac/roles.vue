<script setup lang="ts">
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag,
} from 'element-plus';
import RbacPage from './RbacPage.vue';
import { computed, onMounted, ref } from 'vue';
import type { Role } from '#/api/rbac';
import {
  actionsForType,
  fieldsForType,
  newPolicies,
  scopeLabels,
  typeLabels,
} from '#/api/rbac';
import FieldPolicyEditor from './FieldPolicyEditor.vue';
import { clone, useRbacContext } from './useRbacContext';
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
function editRole(value?: Role) {
  role.value = value
    ? {
        ...clone(value),
        policies: { ...newPolicies(), ...clone(value.policies) },
      }
    : {
        id: '',
        name: '',
        enabled: true,
        description: '',
        policies: newPolicies(),
      };
  policyType.value = 'project';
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
</script>

<template>
  <RbacPage
    title="角色权限"
    description="按角色配置操作权限、数据范围和字段可见性。"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton v-if="context" type="primary" @click="editRole()"
        >新增角色</ElButton
      ></template
    >
    <template v-if="context">
      <ElTable :data="context.roles" row-key="id"
        ><ElTableColumn
          prop="name"
          label="角色名称"
          min-width="160"
        /><ElTableColumn
          prop="description"
          label="说明"
          min-width="250"
        /><ElTableColumn label="数据范围" min-width="260"
          ><template #default="{ row }"
            ><div v-for="(p, t) in row.policies" :key="t">
              {{ typeLabels[t] }}：{{ scopeLabels[p.scope] }}
            </div></template
          ></ElTableColumn
        ><ElTableColumn label="状态" width="90"
          ><template #default="{ row }"
            ><ElTag :type="row.enabled ? 'success' : 'info'">{{
              row.enabled ? '启用' : '停用'
            }}</ElTag></template
          ></ElTableColumn
        ><ElTableColumn label="操作" width="170"
          ><template #default="{ row }"
            ><ElButton link type="primary" @click="editRole(row as Role)">{{
              row.system ? '查看策略' : '配置权限'
            }}</ElButton
            ><ElButton
              v-if="!row.system"
              link
              type="danger"
              @click="remove('roles', row.id, row.name)"
              >删除</ElButton
            ></template
          ></ElTableColumn
        ></ElTable
      >
    </template>
    <template #dialogs>
      <ElDrawer
        v-model="roleOpen"
        :title="role.id ? `角色权限 · ${role.name}` : '新增角色'"
        size="min(760px, 96vw)"
      >
        <ElForm label-position="top" :disabled="role.system"
          ><ElFormItem label="角色名称 *"
            ><ElInput v-model="role.name" maxlength="100" /></ElFormItem
          ><ElFormItem label="说明"
            ><ElInput v-model="role.description" maxlength="500" /></ElFormItem
          ><ElFormItem label="启用角色"
            ><ElSwitch v-model="role.enabled"
          /></ElFormItem>
          <ElTabs v-model="policyType"
            ><ElTabPane
              v-for="(label, key) in typeLabels"
              :key="key"
              :label="label"
              :name="key"
          /></ElTabs>
          <ElFormItem label="允许操作"
            ><ElCheckboxGroup v-model="activePolicy.actions"
              ><ElCheckbox
                v-for="(label, key) in actionsForType(policyType)"
                :key="key"
                :value="key"
                >{{ label }}</ElCheckbox
              ></ElCheckboxGroup
            ></ElFormItem
          >
          <ElFormItem label="数据范围"
            ><ElSelect v-model="activePolicy.scope"
              ><ElOption
                v-for="(label, key) in scopeLabels"
                :key="key"
                :label="label"
                :value="key" /></ElSelect
          ></ElFormItem>
          <ElFormItem
            v-if="activePolicy.scope === 'custom'"
            label="允许的部门（仅所选部门）"
            ><ElSelect v-model="activePolicy.deptIds" multiple
              ><ElOption
                v-for="d in context?.depts"
                :key="d.id"
                :label="d.name"
                :value="d.id" /></ElSelect
          ></ElFormItem>
          <ElFormItem label="字段权限"
            ><FieldPolicyEditor
              :labels="fieldsForType(policyType)"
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
          ><ElButton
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
