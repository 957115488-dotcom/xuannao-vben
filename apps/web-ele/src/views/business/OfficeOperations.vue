<script setup lang="ts">
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElTag,
  ElTabs,
  ElTabPane,
} from 'element-plus';
import OfficeAttachments from './OfficeAttachments.vue';
import OfficeMemberSelect from './OfficeMemberSelect.vue';
import type { BusinessContext, BusinessMember } from '#/api/business';
import { businessApi } from '#/api/business';
import { requestClient } from '#/api/request';
import ElTable from '#/components/dense-table/DenseTable.vue';
import ElTableColumn from '#/components/dense-table/DenseColumn.vue';

type Field = {
  key: string;
  label: string;
  kind: string;
  required: boolean;
  options?: { id: string; name: string }[];
};
type Action = { key: string; label: string; fields: Field[] };
type OfficeData = {
  version: number;
  actions: Action[];
  records: Record<string, any>[];
  messages: string[];
  items: Record<string, any>[];
  stock?: number;
  finance?: { accepted: number; committed: number; paid: number; available: number };
  plans?: Record<string, any>[];
  tasks?: Record<string, any>[];
  receipts?: Record<string, any>[];
  links: { id: string; label: string; path: string; query: string }[];
};
const props = defineProps<{ moduleKey: string; recordId: string; version: number; context?: BusinessContext }>();
const emit = defineEmits<{ changed: [] }>();
const router = useRouter();
const data = ref<OfficeData>();
const loading = ref(false),
  saving = ref(false),
  error = ref(''),
  open = ref(false);
const selected = ref<Action>();
const values = ref<Record<string, any>>({});
const fileInput = ref<HTMLInputElement>();
const tab = ref('basic');
const visibleFields = computed(() => (selected.value?.fields || []).filter(f => f.key !== 'stockId' || values.value.disposition === 'supply'));
const fieldRequired = (f: Field) => f.required || (f.key === 'stockId' && values.value.disposition === 'supply');
const ledgerLabels = computed(() => [...new Set((data.value?.records || []).map(r => r.label))]);
const personField = (f: Field) => f.kind === 'select' && ['userId','handlerId','reviewerId','custodianId'].includes(f.key);
const actionMembers = (f: Field): BusinessMember[] => (f.options || []).map(o => props.context?.members.find(m => m.id === o.id) || { id: o.id, name: o.name, department: '', deptId: '', employeeNo: '' });
const path = computed(() => `/business/${props.moduleKey}/${props.recordId}/office`);
const names: Record<string, string> = {
  name: '名称',
  quantity: '订购数量',
  received: '净验收数量',
  price: '单价',
  code: '编号',
  location: '位置',
  status: '状态',
  startAt: '开始时间',
  endAt: '结束时间',
};
const itemColumns = computed(() =>
  Object.entries(names).filter(([key]) => data.value?.items.some((r) => r[key] !== undefined)),
);
let sequence = 0;
async function load() {
  const seq = ++sequence;
  loading.value = true;
  error.value = '';
  data.value = undefined;
  try {
    const result = await requestClient.get<OfficeData>(path.value);
    if (seq === sequence) data.value = result;
  } catch {
    if (seq === sequence) error.value = '办理信息暂不可用，或当前账号没有完整业务字段权限。';
  } finally {
    if (seq === sequence) loading.value = false;
  }
}
function begin(action: Action) {
  selected.value = action;
  values.value = { note: '' };
  for (const f of action.fields)
    values.value[f.key] =
      f.kind === 'files'
        ? []
        : f.kind === 'confirm'
          ? false
          : ['number', 'money', 'quantity'].includes(f.kind)
            ? f.kind === 'number'
              ? 1
              : 0
            : '';
  open.value = true;
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement,
    files = Array.from(input.files || []);
  input.value = '';
  if (
    files.some((f) => !f.size || f.size > 50 * 1024 * 1024) ||
    (values.value.files?.length || 0) + files.length > 20
  ) {
    ElMessage.warning('最多20个附件，单个不超过50MB');
    return;
  }
  saving.value = true;
  try {
    for (const file of files) {
      const result = await businessApi.upload(file);
      values.value.files.push({ uploadId: result.uploadId, name: file.name, size: file.size });
    }
  } finally {
    saving.value = false;
  }
}
async function save() {
  if (saving.value || !selected.value || !data.value) return;
  if (!values.value.note.trim()) {
    ElMessage.warning('请填写办理说明');
    return;
  }
  for (const f of visibleFields.value) {
    const v = values.value[f.key];
    if (
      fieldRequired(f) &&
      (v === '' ||
        v === undefined ||
        (Array.isArray(v) && !v.length) ||
        (f.kind === 'confirm' && v !== true))
    ) {
      ElMessage.warning(`请填写或确认${f.label}`);
      return;
    }
  }
  saving.value = true;
  try {
    const payload = { ...values.value };
    if (payload.disposition !== 'supply') delete payload.stockId;
    if (payload.files)
      payload.files = payload.files.map((f: { uploadId: string }) => ({ uploadId: f.uploadId }));
    await requestClient.post(path.value, {
      ...payload,
      version: data.value.version,
      action: selected.value.key,
    });
    open.value = false;
    ElMessage.success('办理成功');
    emit('changed');
    await load();
  } finally {
    saving.value = false;
  }
}
watch(
  () => [props.recordId, props.version],
  () => {
    open.value = false;
    void load();
  },
  { immediate: true },
);
watch(() => props.recordId, () => { tab.value = 'basic'; });
</script>

<template>
  <section v-loading="loading" class="office-operations">
    <ElAlert v-if="error" :title="error" type="info" :closable="false" />
    <template v-if="data">
      <div v-if="data.stock !== undefined" class="operation-heading">
        <ElTag>当前库存 {{ data.stock }}</ElTag>
      </div>
      <ElAlert
        v-for="message in data.messages"
        :key="message"
        :title="message"
        type="warning"
        :closable="false"
        class="office-message"
      />
      <div v-if="data.actions.length" class="operation-buttons">
        <ElButton
          v-for="(action, index) in data.actions"
          :key="action.key"
          :type="
            ['cancel', 'retire', 'deactivate', 'archiveDocument'].includes(action.key)
              ? 'danger'
              : index === 0 ? 'primary' : 'default'
          "
          :plain="index !== 0"
          @click="begin(action)"
          >{{ action.label }}</ElButton
        >
      </div>

    </template>
    <ElTabs v-model="tab">
      <ElTabPane v-if="$slots.basic" label="基本信息" name="basic"><slot name="basic" /></ElTabPane>
      <ElTabPane v-if="$slots.supplemental" label="说明与附件" name="supplemental"><slot name="supplemental" /></ElTabPane>
      <ElTabPane v-if="data?.finance" label="应付与结算" name="finance">
        <div class="finance-summary"><div v-for="[key,label] in [['accepted',moduleKey === 'purchases' ? '净验收金额' : '合同金额'],['committed','已登记应付 / 历史付款'],['paid','实际已付'],['available','可新增应付']]" :key="key"><span>{{ label }}</span><strong>¥ {{ Number(data.finance[key as keyof typeof data.finance]).toLocaleString('zh-CN',{minimumFractionDigits:2}) }}</strong></div></div>
        <p class="office-muted">应付草稿由财务复核、记账后办理实际付款；金额按已记账收付款及退款实时汇总。</p>
        <div v-for="link in data.links.filter(l=>l.path.includes('/finance/'))" :key="link.id" class="office-related-link"><ElButton link type="primary" @click="router.push({path:link.path,query:{q:link.query,id:link.id}})">{{ link.label }}</ElButton></div>
      </ElTabPane>
      <ElTabPane v-if="data?.plans" label="履约与付款计划" name="plans">
        <ElTable :data="data.plans" border max-height="360" table-key="office-contract-plans">
          <ElTableColumn prop="name" label="履约事项" min-width="170" show-overflow-tooltip />
          <ElTableColumn prop="handler" label="负责人" width="100" />
          <ElTableColumn prop="dueDate" label="计划付款日" width="125" />
          <ElTableColumn prop="amount" label="计划金额" width="105" />
          <ElTableColumn prop="committed" label="已生成应付" width="110" />
          <ElTableColumn prop="paid" label="已付金额" width="100" />
          <ElTableColumn label="履约状态" width="110"><template #default="{row}"><ElTag :type="row.status==='accepted'?'success':'info'">{{ ({pending:'待验收',accepted:'已验收',cancelled:'已取消'} as Record<string,string>)[row.status] }}</ElTag></template></ElTableColumn>
          <ElTableColumn label="凭证" width="90"><template #default="{row}"><OfficeAttachments :files="row.files || []" :module-key="moduleKey" :record-id="recordId" compact /></template></ElTableColumn>
        </ElTable>
      </ElTabPane>
      <ElTabPane v-if="data?.tasks" :label="`交接清单（${data.tasks.filter(t=>t.status==='completed').length}/${data.tasks.length}）`" name="tasks">
        <ElTable :data="data.tasks" border max-height="360" table-key="office-handover-tasks">
          <ElTableColumn prop="name" label="交接事项" min-width="190" show-overflow-tooltip />
          <ElTableColumn prop="handler" label="负责人" width="110" />
          <ElTableColumn prop="dueDate" label="办理期限" width="125" />
          <ElTableColumn label="状态" width="100"><template #default="{row}"><ElTag :type="row.status==='completed'?'success':'warning'">{{ row.status==='completed'?'已完成':'待办理' }}</ElTag></template></ElTableColumn>
          <ElTableColumn prop="result" label="办理结果" min-width="180" show-overflow-tooltip />
          <ElTableColumn label="凭证" width="90"><template #default="{row}"><OfficeAttachments :files="row.files || []" :module-key="moduleKey" :record-id="recordId" compact /></template></ElTableColumn>
        </ElTable>
      </ElTabPane>
      <ElTabPane v-if="data?.receipts" :label="`阅读与签收（${data.receipts.filter(r=>r.acknowledgedAt).length}/${data.receipts.filter(r=>r.required).length}）`" name="receipts">
        <p class="office-muted">生成通知草稿后，在通知管理中选择接收群体并推送。打开通知记为已读，点击确认才记为已签收。</p>
        <ElTable :data="data.receipts" border max-height="360" table-key="office-document-receipts"><ElTableColumn prop="name" label="接收人" width="110" /><ElTableColumn prop="title" label="通知" min-width="180" show-overflow-tooltip /><ElTableColumn label="阅读状态" width="110"><template #default="{row}"><ElTag :type="row.readAt?'success':'info'">{{row.readAt?'已读':'未读'}}</ElTag></template></ElTableColumn><ElTableColumn label="签收状态" width="110"><template #default="{row}">{{row.required?(row.acknowledgedAt?'已签收':'待签收'):'无需签收'}}</template></ElTableColumn><ElTableColumn label="签收时间" min-width="170"><template #default="{row}">{{row.acknowledgedAt?new Date(row.acknowledgedAt).toLocaleString('zh-CN'):'—'}}</template></ElTableColumn></ElTable>
      </ElTabPane>
      <ElTabPane v-if="data && (data.items.length || data.links.length)" label="业务明细与关联" name="items">
      <div v-for="link in data.links" :key="link.id" class="office-related-link">
        <ElButton
          link
          type="primary"
          @click="router.push({ path: link.path, query: { q: link.query, ...(link.path.includes('/finance/')?{id:link.id}:{recordId:link.id}) } })"
          >{{ link.label }}</ElButton
        >
      </div>
      <ElTable
        v-if="data.items.length"
        :data="data.items"
        border
        class="office-message"
        table-key="office-related-items"
        ><ElTableColumn
          v-for="[key, label] in itemColumns"
          :key="key"
          :prop="key"
          :label="label"
          min-width="120"
          show-overflow-tooltip
      /></ElTable>
      </ElTabPane>
      <ElTabPane v-if="data?.records.length" :label="`业务流水（${data.records.length}）`" name="ledger">
        <ElTable
          :data="[...data.records].reverse()"
          border
          max-height="380"
          table-key="office-operation-ledger"
        >
          <ElTableColumn prop="label" label="操作" min-width="120" />
          <ElTableColumn prop="actor" label="经办人" min-width="90" />
          <ElTableColumn
            v-if="data.records.some((r) => r.person)"
            prop="person"
            label="相关人员"
            min-width="100"
          />
          <ElTableColumn
            v-if="data.records.some((r) => r.quantity !== undefined)"
            prop="quantity"
            label="数量"
            width="80"
          />
          <ElTableColumn
            v-if="data.records.some((r) => r.delta !== undefined)"
            prop="delta"
            label="库存变动"
            width="100"
          />
          <ElTableColumn
            v-if="data.records.some((r) => r.after !== undefined)"
            prop="after"
            label="变动后库存"
            width="110"
          />
          <ElTableColumn prop="reference" label="凭证号" min-width="120" />
          <ElTableColumn prop="note" label="说明" min-width="180" show-overflow-tooltip />
          <ElTableColumn label="时间" min-width="160"
            ><template #default="{ row }">{{
              new Date(row.at).toLocaleString('zh-CN')
            }}</template></ElTableColumn
          >
        </ElTable>
      </ElTabPane>
      <ElTabPane v-if="$slots.history" label="申请与审批记录" name="history"><slot name="history" :labels="ledgerLabels" /></ElTabPane>
    </ElTabs>
    <ElDialog
      v-model="open"
      :title="selected?.label"
      width="min(760px,94vw)"
      top="5vh"
      append-to-body
      destroy-on-close
      :close-on-click-modal="false"
      :show-close="!saving"
      :close-on-press-escape="!saving"
      class="office-dialog office-action-dialog"
    >
      <ElForm label-position="top" class="office-form office-action-form">
        <ElFormItem
          v-for="f in visibleFields"
          :key="f.key"
          :label="f.kind === 'files' ? '' : f.label"
          :required="fieldRequired(f)"
          :class="{ 'full-field': ['files','confirm'].includes(f.kind) || f.key === 'lineIndex' }"
        >
          <OfficeMemberSelect v-if="personField(f)" v-model="values[f.key]" :members="actionMembers(f)" :departments="context?.departments || []" :placeholder="`选择${f.label}`" :disabled="saving" />
          <ElSelect
            v-else-if="f.kind === 'select'"
            v-model="values[f.key]"
            filterable
            clearable
            :placeholder="`选择${f.label}`"
            style="width: 100%"
            ><ElOption v-for="o in f.options" :key="o.id" :label="o.name" :value="o.id"
          /></ElSelect>
          <ElInputNumber
            v-else-if="['number', 'quantity', 'money'].includes(f.kind)"
            v-model="values[f.key]"
            :min="f.kind === 'number' ? 1 : 0"
            :precision="f.kind === 'money' ? 2 : 0"
            controls-position="right"
            style="width: 100%"
          />
          <ElDatePicker
            v-else-if="f.kind === 'date'"
            v-model="values[f.key]"
            value-format="YYYY-MM-DD"
            :placeholder="`选择${f.label}`"
            style="width: 100%"
          />
          <ElCheckbox v-else-if="f.kind === 'confirm'" v-model="values[f.key]"
            >确认已完成</ElCheckbox
          >
          <div v-else-if="f.kind === 'files'" style="width: 100%">
            <OfficeAttachments :files="values.files" :title="f.label" :required="fieldRequired(f)" editable :busy="saving" @add="fileInput?.click()" @remove="values.files.splice($event, 1)" /><input
                :ref="(el) => { fileInput = el as HTMLInputElement; }"
              type="file"
              multiple
              hidden
              accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.txt,.csv"
              @change="upload"
            />
          </div>
          <ElInput v-else v-model="values[f.key]" maxlength="200" :placeholder="`填写${f.label}`" />
        </ElFormItem>
        <ElFormItem label="办理说明" required class="full-field"
          ><ElInput
            v-model="values.note"
            type="textarea"
            :rows="2"
            resize="none"
            maxlength="2000"
            show-word-limit
        /></ElFormItem>
      </ElForm>
      <template #footer
        ><ElButton :disabled="saving" @click="open = false">取消</ElButton
        ><ElButton type="primary" :loading="saving" @click="save">{{ selected?.label || '确认办理' }}</ElButton></template
      >
    </ElDialog>
  </section>
</template>
<style scoped>
.office-operations {
  min-width: 0;
}
.operation-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.operation-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}
.operation-buttons :deep(.el-button) {
  margin: 0;
}
.office-message {
  margin: 10px 0;
}
.office-muted {
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.office-action-form {
  width: 100%;
}
.office-related-link { margin-bottom: 8px; }
.office-related-link :deep(.el-button) { height: auto; white-space: normal; text-align: left; line-height: 1.6; }
.office-operations h4 {
  margin: 18px 0 10px;
}
.finance-summary { display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:12px 0; }
.finance-summary div { padding:12px;background:var(--el-fill-color-light);border-radius:6px; }
.finance-summary span { display:block;color:var(--el-text-color-secondary);font-size:12px;margin-bottom:6px; }
.finance-summary strong { font-size:17px; }
@media(max-width:700px) { .finance-summary {grid-template-columns:repeat(2,minmax(0,1fr));} }
</style>
