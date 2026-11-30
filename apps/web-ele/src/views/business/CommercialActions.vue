<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { computed, ref, watch } from 'vue';
import { ElButton, ElDatePicker, ElForm, ElFormItem, ElInput, ElMessage, ElOption, ElSelect } from 'element-plus';
import { requestClient } from '#/api/request';
import type { BusinessContext, BusinessRow } from '#/api/business';
const props = defineProps<{ moduleKey: string; record: BusinessRow; context?: BusinessContext }>();
const emit = defineEmits<{ changed: [] }>();
const open = ref(false);
const saving = ref(false);
const projectId = ref('');
const values = ref({ name: '', projectManagerId: '', contact: '', content: '', nextFollowUpDate: '' });
const isProject = computed(() => props.moduleKey === 'contracts');
const enabled = computed(() => isProject.value ? props.record.status === 'effective' : props.moduleKey === 'opportunities' && ['draft','active'].includes(props.record.status || '') && props.record._access.writable.includes('notes') && Array.isArray(props.record.followups));
watch(() => props.record.id, () => { projectId.value = ''; open.value = false; });
function start() {
  values.value = { name: `${props.record.name || ''}交付项目`, projectManagerId: props.context?.me.id || '', contact: '', content: '', nextFollowUpDate: props.record.nextFollowUpDate || '' };
  open.value = true;
}
async function submit() {
  if (saving.value) return;
  if (isProject.value ? !values.value.name.trim() || !values.value.projectManagerId : !values.value.contact.trim() || !values.value.content.trim() || !values.value.nextFollowUpDate) { ElMessage.warning('请填写所有必填信息'); return; }
  saving.value = true;
  try {
    const result = await requestClient.post<{ id: string }>(`/business/${props.moduleKey}/${props.record.id}/${isProject.value ? 'project' : 'followups'}`, {
      version: props.record.version,
      ...(isProject.value ? { name: values.value.name, projectManagerId: values.value.projectManagerId } : { contact: values.value.contact, content: values.value.content, nextFollowUpDate: values.value.nextFollowUpDate }),
    });
    if (isProject.value) projectId.value = result.id;
    open.value = false;
    ElMessage.success(isProject.value ? '项目已就绪，可打开继续办理' : '跟进记录已保存');
    emit('changed');
  } catch { /* request client presents validation failures */ }
  finally { saving.value = false; }
}
</script>
<template>
  <div v-if="enabled || projectId" class="commercial-actions">
    <ElButton v-if="enabled" type="primary" @click="start">{{ isProject ? '从生效合同创建项目' : '登记跟进' }}</ElButton>
    <RouterLink v-if="projectId" :to="`/business/delivery/projects?recordId=${encodeURIComponent(projectId)}`">打开交付项目 →</RouterLink>
  </div>
  <ElDialog v-model="open" :title="isProject ? '从生效合同创建项目' : '登记商机跟进'" width="min(620px, 95vw)" append-to-body :close-on-click-modal="false">
    <ElForm label-position="top">
      <template v-if="isProject">
        <p>自动带入客户、合同、交付范围和计划日期。重复操作将返回已创建的项目。</p>
        <ElFormItem label="项目名称" required><ElInput v-model="values.name" :maxlength="100" /></ElFormItem>
        <ElFormItem label="项目经理" required><ElSelect v-model="values.projectManagerId" filterable><ElOption v-for="member in context?.members" :key="member.id" :label="member.name" :value="member.id" /></ElSelect></ElFormItem>
      </template>
      <template v-else>
        <ElFormItem label="沟通对象" required><ElInput v-model="values.contact" :maxlength="200" /></ElFormItem>
        <ElFormItem label="沟通结果与下一步行动" required><ElInput v-model="values.content" type="textarea" :rows="5" :maxlength="2000" /></ElFormItem>
        <ElFormItem label="下次跟进日期" required><ElDatePicker v-model="values.nextFollowUpDate" type="date" value-format="YYYY-MM-DD" /></ElFormItem>
      </template>
    </ElForm>
    <template #footer><ElButton @click="open = false">取消</ElButton><ElButton type="primary" :loading="saving" @click="submit">确认</ElButton></template>
  </ElDialog>
</template>
<style scoped>.commercial-actions { display: flex; align-items: center; gap: 16px; margin: 16px 0; }</style>
