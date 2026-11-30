<script setup lang="ts">
import { computed, ref } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';
import { ElAlert, ElButton, ElDatePicker, ElDescriptions, ElDescriptionsItem, ElEmpty, ElForm, ElFormItem, ElInput, ElMessage, ElOption, ElSelect } from 'element-plus';
import Drawer from '#/components/people-office/PeopleOfficeDrawer';
import { api, fieldLabels, type Resource, type Context } from '#/api/rbac';
import { businessModules } from '#/api/business';
import { requestClient } from '#/api/request';
import resourceFields from '#/api/resource-fields.json';
import BusinessHub from './BusinessHub.vue';
import BusinessRecords from './BusinessRecords.vue';
import CustomerContacts from './CustomerContacts.vue';
import CustomerOwnership from './CustomerOwnership.vue';
import { confirmDiscard } from './confirm-discard';
import { customerReturn } from './customer-navigation';

const emit = defineEmits<{ changed: []; leaving: []; closed: [] }>();
const route = useRoute(), router = useRouter();
const open = ref(false), busy = ref(false), saving = ref(false), error = ref('');
const customer = ref<Resource>(), context = ref<Context>(), active = ref('basic'), revision = ref(0);
const editMode = ref(''), values = ref<Record<string, any>>({}), snapshot = ref('');
const partners = ref<{id: string; name: string}[]>([]);
const related = ref<{path: string; label: string; key: string; recordId?: string; create: boolean}>();
const inline = ref<InstanceType<typeof BusinessRecords>>();
const project = ref<Resource>();
const inlineKeys = ['customercare', 'salesactivities'];
const writable = computed(() => customer.value?._access.actions.includes('update')
  ? customer.value._access.writable.filter(key => ['name', 'status', 'phone', 'email', 'notes', ...Object.keys(resourceFields.customer)].includes(key)) : []);
const formFields = computed(() => editMode.value === 'contacts' ? writable.value.filter(key => key === 'contacts') : basicFields.filter(key => writable.value.includes(key)));
const dirty = computed(() => !!editMode.value && JSON.stringify(values.value) !== snapshot.value);
const basicFields = ['name', ...Object.keys(resourceFields.customer).filter(key => key !== 'contacts'), 'status', 'deptId', 'ownerId', 'phone', 'email', 'notes'];
let ticket = 0;
async function show(id: string, tab = 'basic', edit = false) {
  const current = ++ticket;
  open.value = true; busy.value = true; error.value = ''; customer.value = undefined;
  active.value = tab; editMode.value = ''; related.value = undefined;
  try {
    const [record, ctx] = await Promise.all([api.resource(id), api.context()]);
    if (current !== ticket) return;
    if (record.type !== 'customer') throw new Error('not a customer');
    customer.value = record; context.value = ctx;
    if (edit) await startEdit(tab === 'contacts' ? 'contacts' : 'basic');
  } catch { if (current === ticket) error.value = '客户资料不可访问，请关闭后重试。'; }
  finally { if (current === ticket) busy.value = false; }
}
async function canLeave() {
  if (!(await confirmDiscard(dirty.value, saving.value))) return false;
  return await inline.value?.canLeave() ?? true;
}
async function close(done: () => void) { if (await canLeave()) { ticket++; done(); } }
onBeforeRouteLeave(async () => !open.value || await canLeave());
onBeforeRouteUpdate(async () => !open.value || await canLeave());
async function startEdit(mode: string) {
  if (!customer.value) return;
  error.value = '';
  try {
    const fresh = await api.resource(customer.value.id);
    customer.value = fresh;
    if (!writable.value.length || mode === 'contacts' && !writable.value.includes('contacts')) return;
    if (mode !== 'contacts' && writable.value.includes('financePartnerId')) {
      partners.value = (await requestClient.get<{partners: {id: string; name: string}[]}>('/rbac/resource-business-context')).partners;
    }
    editMode.value = mode;
    values.value = Object.fromEntries(formFields.value.map(key => [key, structuredClone(fresh[key] ?? (key === 'contacts' ? [] : ''))]));
    snapshot.value = JSON.stringify(values.value);
  } catch { error.value = '无法加载编辑资料，请重试。'; }
}
async function cancelEdit() { if (await confirmDiscard(dirty.value, saving.value)) editMode.value = ''; }
async function changed() {
  emit('changed'); revision.value++;
  if (!customer.value) return;
  try { customer.value = await api.resource(customer.value.id); }
  catch { customer.value = undefined; error.value = '当前客户已不在可访问范围内，请关闭后查看列表。'; }
}
async function save() {
  if (!customer.value) return;
  saving.value = true;
  try {
    await api.save('resources', customer.value.id, Object.fromEntries(formFields.value.map(key => [key, values.value[key]])));
    editMode.value = ''; ElMessage.success('客户资料已保存'); await changed();
  } catch { /* API displays validation errors; keep the form for correction. */ }
  finally { saving.value = false; }
}
function display(record: Resource, key: string) {
  if (!Object.hasOwn(record, key)) return record._access.fields[key] === 'full' ? '待补全' : '无权查看';
  const value = record[key];
  if (value === '***') return '已脱敏';
  if (key === 'deptId') return context.value?.depts.find(row => row.id === value)?.name || '—';
  if (key === 'ownerId' || key === 'projectManagerId') return context.value?.users.find(row => row.id === value)?.realName || '—';
  if (key === 'customerId') return customer.value?.name || '—';
  if (key === 'status') return value === 'active' ? '正常' : '归档';
  return value || '—';
}
async function openRelated(link: {path: string; label: string}) {
  const url = new URL(link.path, 'http://local');
  const key = businessModules.find(module => url.pathname === `/business/${module.area}/${module.key}`)?.key || (url.pathname === '/business/delivery/projects' ? 'project' : '');
  if (!key) return;
  related.value = { ...link, key, recordId: url.searchParams.get('recordId') || undefined, create: url.searchParams.get('create') === '1' };
  project.value = undefined;
  if (key === 'project' && related.value.recordId) {
    try { const record = await api.resource(related.value.recordId); if (related.value?.path === link.path) project.value = record; }
    catch { error.value = '关联项目不可访问，请返回后刷新。'; }
  }
}
async function back() { if (await canLeave()) { related.value = undefined; error.value = ''; } }
async function enterPage() {
  if (!related.value || !customer.value || !(await canLeave())) return;
  customerReturn.from = route.fullPath;
  customerReturn.recordId = customer.value.id;
  customerReturn.tab = active.value;
  customerReturn.pending = false;
  customerReturn.target = related.value.path.split('?')[0]!;
  customerReturn.label = customer.value.name || '客户';
  emit('leaving');
  await router.push(related.value.path);
}
defineExpose({ show });
</script>
<template>
  <Drawer v-model="open" read-only :title="customer?.name || '客户详情'" size="min(1120px, 96vw)" :before-close="close" :close-on-click-modal="!editMode" :close-on-press-escape="!saving" destroy-on-close @closed="emit('closed')">
    <p v-if="busy">正在加载…</p>
    <ElAlert v-if="error" :title="error" type="error" :closable="false" />
    <template v-if="customer && !busy">
      <section v-if="editMode">
        <h3 class="mb-4 text-lg font-semibold">{{ editMode === 'contacts' ? '维护客户联系人' : '编辑客户资料' }}</h3>
        <ElForm label-position="top" class="people-office-form">
          <ElFormItem v-for="key in formFields" :key="key" :label="fieldLabels[key]" :class="{'is-wide': ['name', 'notes', 'contacts'].includes(key)}">
            <CustomerContacts v-if="key === 'contacts'" v-model="values[key]" />
            <ElSelect v-else-if="key === 'customerPhase'" v-model="values[key]"><ElOption v-for="phase in ['潜在客户','合作客户','休眠客户','流失客户']" :key="phase" :label="phase" :value="phase" /></ElSelect>
            <ElSelect v-else-if="key === 'status'" v-model="values[key]"><ElOption label="正常" value="active" /><ElOption label="归档" value="archived" /></ElSelect>
            <ElSelect v-else-if="key === 'financePartnerId'" v-model="values[key]" clearable filterable><ElOption v-for="partner in partners" :key="partner.id" :label="partner.name" :value="partner.id" /></ElSelect>
            <ElDatePicker v-else-if="key === 'nextReviewDate'" v-model="values[key]" value-format="YYYY-MM-DD" />
            <ElInput v-else v-model="values[key]" :type="key === 'notes' ? 'textarea' : 'text'" :maxlength="key === 'notes' ? 2000 : 200" />
          </ElFormItem>
        </ElForm>
      </section>
      <div v-show="!editMode && !related">
        <BusinessHub v-model:active="active" source="customer" :record-id="customer.id" :revision="revision" basic-label="客户资料" local-navigation @open="openRelated" @refresh="changed">
          <template #actions><CustomerOwnership :customer-id="customer.id" @changed="changed" /><ElButton v-if="writable.some(key => key !== 'contacts')" @click="startEdit('basic')">编辑客户资料</ElButton></template>
          <ElDescriptions :column="1" border><ElDescriptionsItem v-for="key in basicFields" :key="key" :label="fieldLabels[key]"><span class="customer-value">{{ display(customer, key) }}</span></ElDescriptionsItem></ElDescriptions>
          <template #contacts>
            <ElButton v-if="writable.includes('contacts')" class="mb-4" type="primary" @click="startEdit('contacts')">维护联系人</ElButton>
            <div v-if="Array.isArray(customer.contacts)" class="customer-contact-list">
              <article v-for="(contact, index) in customer.contacts" :key="index"><h3>{{ contact.name || '未填写姓名' }}</h3><dl><template v-for="(label, key) in {position:'职务',role:'业务角色',phone:'电话',email:'邮箱'}" :key="key"><dt>{{ label }}</dt><dd>{{ contact[key] || '—' }}</dd></template></dl></article>
              <ElEmpty v-if="!customer.contacts.length" description="尚未添加联系人" />
            </div>
            <p v-else>{{ display(customer, 'contacts') }}</p>
          </template>
        </BusinessHub>
      </div>
      <section v-if="related && !editMode">
        <div class="customer-related-toolbar"><ElButton @click="back">返回客户{{ active === 'contacts' ? '联系人' : '详情' }}</ElButton><ElButton v-if="!inlineKeys.includes(related.key)" type="primary" @click="enterPage">进入办理页面</ElButton></div>
        <BusinessRecords v-if="related.key !== 'project' && (related.recordId || inlineKeys.includes(related.key))" :key="related.path" ref="inline" :module-key="related.key" :embedded="{customerId: customer.id, recordId: related.recordId, create: related.create, readOnly: !inlineKeys.includes(related.key)}" @changed="changed" @done="related = undefined" />
        <ElDescriptions v-else-if="project" :column="1" border><ElDescriptionsItem v-for="key in ['name', ...Object.keys(resourceFields.project), 'status', 'notes']" :key="key" :label="fieldLabels[key]">{{ display(project, key) }}</ElDescriptionsItem></ElDescriptions>
        <p v-else>{{ related.label }} · {{ customer.name }}</p>
      </section>
    </template>
    <template v-if="editMode" #footer><div class="customer-panel-actions"><ElButton :disabled="saving" @click="cancelEdit">取消</ElButton><ElButton type="primary" :loading="saving" @click="save">保存</ElButton></div></template>
  </Drawer>
</template>
<style scoped>
.customer-panel-actions, .customer-related-toolbar { display: flex; justify-content: flex-end; gap: 8px; margin: 16px 0; }
.customer-panel-actions { margin: 0; }
.people-office-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 20px; }
.people-office-form .is-wide { grid-column: 1 / -1; }
:deep(.el-descriptions__label) { width: 144px; white-space: nowrap; }
@media (max-width: 640px) { .people-office-form { grid-template-columns: minmax(0, 1fr); } }
.customer-related-toolbar { justify-content: space-between; }
.customer-value { white-space: pre-wrap; overflow-wrap: anywhere; }
.customer-contact-list { display: grid; gap: 12px; }
.customer-contact-list article { border: 1px solid var(--el-border-color-light); border-radius: 8px; padding: 16px; }
.customer-contact-list h3 { font-weight: 600; margin-bottom: 10px; }
.customer-contact-list dl { display: grid; grid-template-columns: 70px minmax(0, 1fr); gap: 8px; }
.customer-contact-list dt { color: var(--el-text-color-secondary); }
.customer-contact-list dd { margin: 0; overflow-wrap: anywhere; }
</style>
