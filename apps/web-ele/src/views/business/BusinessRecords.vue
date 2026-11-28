<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDialog,
  ElDrawer,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag,
  ElTimeline,
  ElTimelineItem,
} from 'element-plus';
import type {
  BusinessContext,
  BusinessField,
  BusinessFile,
  BusinessRow,
  BusinessStep,
} from '#/api/business';
import { businessApi, businessModules } from '#/api/business';
import RbacPage from '../rbac/RbacPage.vue';
import { downloadXlsx } from '../oa/xlsx';
import DepartmentSelect from './DepartmentSelect.vue';
import MemberExchange from './MemberExchange.vue';

const props = defineProps<{ moduleKey: string }>();
const module = businessModules.find((item) => item.key === props.moduleKey)!;
const context = ref<BusinessContext>();
const rows = ref<BusinessRow[]>([]);
const total = ref(0);
const page = ref(1);
const size = ref(20);
const initialQuery = useRoute().query.q;
const query = ref(typeof initialQuery === 'string' ? initialQuery : '');
const status = ref('');
const department = ref('');
const loading = ref(false);
const saving = ref(false);
const failure = ref('');
const summary = ref({ total: 0, pending: 0, completed: 0, amount: 0 });
const createRequestId = ref('');
const actionMembers = ref<string[]>([]);
const editorOpen = ref(false);
const editing = ref<BusinessRow>();
const values = ref<Record<string, any>>({});
const detail = ref<BusinessRow>();
const detailOpen = ref(false);
const actionOpen = ref(false);
const actionRow = ref<BusinessRow>();
const actionStep = ref<BusinessStep>();
const actionNote = ref('');
const actionReference = ref('');
const formRef = ref<InstanceType<typeof ElForm>>();
const uploadInput = ref<HTMLInputElement>();
const permitted = computed(
  () => editing.value?._access.writable || context.value?.create.writable || [],
);
const fields = computed(() =>
  module.fields.filter((field) => permitted.value.includes(field.key)),
);
const visibleColumns = computed(() =>
  module.fields
    .filter(
      (field) =>
        !['name', 'notes', 'files', 'deptId', 'memberIds'].includes(
          field.key,
        ) &&
        !['textarea', 'items'].includes(field.kind) &&
        rows.value.some((row) => Object.hasOwn(row, field.key)),
    )
    .slice(0, 4),
);
const hasAmount = computed(() =>
  module.fields.some((field) => ['money', 'items'].includes(field.kind)),
);
const lineTotal = computed(
  () =>
    (values.value.items || []).reduce(
      (sum: number, item: any) =>
        sum +
        Math.round((Number(item.price) || 0) * 100) *
          (Number(item.quantity) || 0),
      0,
    ) / 100,
);
const needsReference = computed(() =>
  ['settle', 'issue', 'stamp', 'receive'].includes(actionStep.value?.key || ''),
);
const rules = computed(() =>
  Object.fromEntries(
    fields.value
      .filter((field) => field.required)
      .map((field) => [
        field.key,
        [
          {
            required: true,
            message: `请填写${field.label}`,
            trigger: ['blur', 'change'],
          },
        ],
      ]),
  ),
);
const filterParams = () => ({
  q: query.value,
  status: status.value,
  deptId: department.value,
});
let requestId = 0;
async function load() {
  const current = ++requestId;
  loading.value = true;
  failure.value = '';
  try {
    const result = await businessApi.list(module.key, {
      ...filterParams(),
      page: page.value,
      size: size.value,
    });
    if (current !== requestId) return;
    rows.value = result.items;
    total.value = result.total;
    summary.value = result.summary;
  } catch {
    if (current === requestId) {
      rows.value = [];
      total.value = 0;
      failure.value = '加载失败，请刷新重试。';
    }
  } finally {
    if (current === requestId) loading.value = false;
  }
}
async function refresh() {
  failure.value = '';
  loading.value = true;
  try {
    context.value = await businessApi.context(module.key);
    await load();
  } catch {
    failure.value = '业务信息加载失败，请检查连接后重试。';
  } finally {
    loading.value = false;
  }
}
function search() {
  page.value = 1;
  void load();
}
function display(field: BusinessField, value: any): string {
  if (value === undefined || value === null || value === '') return '—';
  if (value === '***') return '已脱敏';
  if (field.kind === 'department')
    return (
      context.value?.departments.find((item) => item.id === value)?.name ||
      '已停用部门'
    );
  if (field.kind === 'relation')
    return (
      context.value?.relations[field.key]?.find((item) => item.id === value)
        ?.name || '关联记录不可见'
    );
  if (field.kind === 'members')
    return Array.isArray(value)
      ? value
          .map(
            (id) =>
              context.value?.members.find((item) => item.id === id)?.name ||
              '不可见成员',
          )
          .join('、') || '—'
      : '—';
  if (field.kind === 'money')
    return Number(value).toLocaleString('zh-CN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  if (field.kind === 'datetime')
    return new Date(value).toLocaleString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      hour12: false,
    });
  if (field.kind === 'items')
    return Array.isArray(value)
      ? value
          .map((item) => `${item.name} × ${item.quantity} = ${item.total}`)
          .join('；')
      : '—';
  if (field.kind === 'files')
    return Array.isArray(value)
      ? value.map((item) => item.name).join('；')
      : '—';
  return String(value);
}
async function edit(row?: BusinessRow) {
  try {
    await refresh();
    if (!context.value || failure.value) return;
    editing.value = row
      ? await businessApi.detail(module.key, row.id)
      : undefined;
    const result: Record<string, any> = {};
    for (const field of module.fields) {
      result[field.key] =
        editing.value && Object.hasOwn(editing.value, field.key)
          ? JSON.parse(JSON.stringify(editing.value[field.key]))
          : field.kind === 'department'
            ? context.value.me.deptId
            : ['files', 'items', 'members'].includes(field.kind)
              ? []
              : ['money', 'number'].includes(field.kind)
                ? field.kind === 'number'
                  ? 1
                  : 0
                : field.kind === 'select'
                  ? field.options?.[0] || ''
                  : '';
    }
    values.value = result;
    createRequestId.value = crypto.randomUUID();
    editorOpen.value = true;
  } catch {
    /* Request client displays the error. */
  }
}
async function save() {
  if (!(await formRef.value?.validate().catch(() => false))) return;
  saving.value = true;
  try {
    const body: Record<string, unknown> = Object.fromEntries(
      permitted.value.map((key) => [key, values.value[key]]),
    );
    if (editing.value) body.version = editing.value.version;
    else body.requestId = createRequestId.value;
    await businessApi.save(module.key, editing.value?.id, body);
    editorOpen.value = false;
    ElMessage.success('已保存');
    await load();
  } catch {
    /* Preserve the editor for correction or retry. */
  } finally {
    saving.value = false;
  }
}
async function showDetail(row: BusinessRow) {
  try {
    detail.value = await businessApi.detail(module.key, row.id);
    detailOpen.value = true;
  } catch {
    /* handled */
  }
}
function startAction(row: BusinessRow, step: BusinessStep) {
  actionMembers.value = Array.isArray(row.memberIds) ? [...row.memberIds] : [];
  actionRow.value = row;
  actionStep.value = step;
  actionNote.value = '';
  actionReference.value = '';
  actionOpen.value = true;
}
async function performAction() {
  if (
    !actionNote.value.trim() ||
    (needsReference.value && !actionReference.value.trim())
  ) {
    ElMessage.warning('请填写办理说明及凭证信息');
    return;
  }
  if (!actionRow.value || !actionStep.value) return;
  saving.value = true;
  try {
    const result = await businessApi.transition(
      module.key,
      actionRow.value.id,
      {
        version: actionRow.value.version,
        action: actionStep.value.key,
        note: actionNote.value.trim(),
        ...(module.key === 'assets' && actionStep.value.key === 'checkout'
          ? { memberIds: actionMembers.value }
          : {}),
        ...(needsReference.value
          ? { reference: actionReference.value.trim() }
          : {}),
      },
    );
    if (detail.value?.id === result.id) detail.value = result;
    actionOpen.value = false;
    ElMessage.success('办理成功');
    await load();
  } catch {
    /* handled */
  } finally {
    saving.value = false;
  }
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  input.value = '';
  if (
    (values.value.files?.length || 0) + files.length > 100 ||
    files.some(
      (file) =>
        !file.size ||
        file.size > 50 * 1024 * 1024 ||
        !/\.(pdf|png|jpe?g|webp|docx|xlsx|txt|csv)$/i.test(file.name),
    )
  ) {
    ElMessage.warning('单个附件不超过 50MB，每单最多 100 个文件');
    return;
  }
  saving.value = true;
  try {
    for (const file of files) {
      const result = await businessApi.upload(file);
      values.value.files.push({
        name: file.name,
        size: file.size,
        uploadId: result.uploadId,
      });
    }
  } catch {
    /* Retain successfully uploaded files for retry. */
  } finally {
    saving.value = false;
  }
}
async function download(file: BusinessFile) {
  if (!detail.value || !file.id) return;
  try {
    const result = await businessApi.file(module.key, detail.value.id, file.id);
    const bytes = Uint8Array.from(atob(result.data || ''), (char) =>
      char.charCodeAt(0),
    );
    const url = URL.createObjectURL(
      new Blob([bytes], { type: 'application/octet-stream' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = result.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    /* handled */
  }
}
async function exportRows() {
  try {
    const data = await businessApi.export(module.key, filterParams());
    const columns = module.fields.filter((field) =>
      data.some((row) => Object.hasOwn(row, field.key)),
    );
    const statusVisible = data.some((row) => Object.hasOwn(row, 'status'));
    downloadXlsx(
      module.title,
      module.title,
      [
        ...columns.map((field) => field.label),
        ...(statusVisible ? ['状态'] : []),
      ],
      data.map((row) => [
        ...columns.map((field) => display(field, row[field.key])),
        ...(statusVisible
          ? [context.value?.statuses[row.status || ''] || '—']
          : []),
      ]),
    );
    ElMessage.success(`已导出 ${data.length} 条授权记录`);
  } catch {
    /* handled */
  }
}
onMounted(refresh);
</script>

<template>
  <RbacPage
    :title="module.title"
    :description="module.description"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions
      ><ElButton
        v-if="rows.some((row) => row._access.export)"
        @click="exportRows"
        >导出</ElButton
      ><ElButton v-if="context?.create.allowed" type="primary" @click="edit()"
        >新增{{ module.title }}</ElButton
      ></template
    >
    <div class="business-summary">
      <div>
        <span>筛选结果</span><strong>{{ summary.total }}</strong>
      </div>
      <div>
        <span>待审批 / 验收</span><strong>{{ summary.pending }}</strong>
      </div>
      <div>
        <span>已完成</span><strong>{{ summary.completed }}</strong>
      </div>
      <div v-if="hasAmount">
        <span>可见金额合计</span
        ><strong
          >¥
          {{
            summary.amount.toLocaleString('zh-CN', { minimumFractionDigits: 2 })
          }}</strong
        >
      </div>
    </div>
    <div class="toolbar">
      <div class="filters">
        <ElInput
          v-model="query"
          placeholder="搜索可见标题 / 编号 / 内容"
          clearable
          style="width: 230px"
          @keyup.enter="search"
          @clear="search"
        /><ElSelect
          v-model="status"
          placeholder="全部状态"
          clearable
          style="width: 140px"
          @change="search"
          ><ElOption
            v-for="(label, key) in context?.statuses"
            :key="key"
            :label="label"
            :value="key"
        /></ElSelect>
        <div style="width: 200px">
          <DepartmentSelect
            v-model="department"
            :departments="context?.departments || []"
            placeholder="全部部门"
            @change="search"
          />
        </div>
        <ElButton type="primary" @click="search">查询</ElButton
        ><ElButton
          @click="
            query = '';
            status = '';
            department = '';
            search();
          "
          >重置</ElButton
        >
      </div>
    </div>
    <ElTable
      :data="rows"
      row-key="id"
      border
      stripe
      empty-text="暂无记录，可新增业务单据"
      style="width: 100%"
    >
      <ElTableColumn label="标题" min-width="210" fixed
        ><template #default="{ row }"
          ><ElButton
            link
            type="primary"
            @click="showDetail(row as BusinessRow)"
            >{{ row.name || '查看记录' }}</ElButton
          ></template
        ></ElTableColumn
      >
      <ElTableColumn
        v-for="field in visibleColumns"
        :key="field.key"
        :label="field.label"
        min-width="150"
        show-overflow-tooltip
        ><template #default="{ row }">{{
          display(field, row[field.key])
        }}</template></ElTableColumn
      >
      <ElTableColumn label="所属部门" min-width="130"
        ><template #default="{ row }">{{
          display(
            { key: 'deptId', label: '部门', kind: 'department' },
            row.deptId,
          )
        }}</template></ElTableColumn
      >
      <ElTableColumn label="状态" width="110"
        ><template #default="{ row }"
          ><ElTag
            :type="
              row.status === 'completed'
                ? 'success'
                : ['pending', 'review'].includes(row.status)
                  ? 'warning'
                  : 'info'
            "
            >{{ context?.statuses[row.status] || '—' }}</ElTag
          ></template
        ></ElTableColumn
      >
      <ElTableColumn label="操作" min-width="250" fixed="right"
        ><template #default="{ row }"
          ><ElButton link @click="showDetail(row as BusinessRow)">详情</ElButton
          ><ElButton
            v-if="row._access.writable.length"
            link
            type="primary"
            @click="edit(row as BusinessRow)"
            >编辑</ElButton
          ><ElButton
            v-for="step in row._access.transitions"
            :key="step.key"
            link
            :type="step.key === 'cancel' ? 'danger' : 'primary'"
            @click="startAction(row as BusinessRow, step)"
            >{{ step.label }}</ElButton
          ></template
        ></ElTableColumn
      >
    </ElTable>
    <div class="table-footer">
      <span>统计与导出仅包含当前账号获授权的数据</span
      ><ElPagination
        v-model:current-page="page"
        v-model:page-size="size"
        :page-sizes="[10, 20, 50, 100]"
        :total="total"
        layout="total, sizes, prev, pager, next"
        @current-change="load"
        @size-change="search"
      />
    </div>
    <template #dialogs>
      <ElDialog
        v-model="editorOpen"
        :title="`${editing ? '编辑' : '新增'}${module.title}`"
        width="min(960px, 96vw)"
        top="4vh"
        :close-on-click-modal="false"
        destroy-on-close
      >
        <ElForm
          ref="formRef"
          :model="values"
          :rules="rules"
          label-position="top"
          class="business-form"
        >
          <ElFormItem
            v-for="field in fields"
            :key="field.key"
            :label="field.label"
            :prop="field.key"
            :class="{
              'full-field': ['textarea', 'members', 'items', 'files'].includes(
                field.kind,
              ),
            }"
          >
            <DepartmentSelect
              v-if="field.kind === 'department'"
              v-model="values[field.key]"
              :departments="context?.departments || []"
            />
            <MemberExchange
              v-else-if="field.kind === 'members'"
              v-model="values[field.key]"
              :members="context?.members || []"
            />
            <ElSelect
              v-else-if="field.kind === 'relation'"
              v-model="values[field.key]"
              filterable
              clearable
              :placeholder="`选择${field.label}`"
              style="width: 100%"
              ><ElOption
                v-for="option in context?.relations[field.key]"
                :key="option.id"
                :label="option.name"
                :value="option.id"
            /></ElSelect>
            <ElSelect
              v-else-if="field.kind === 'select'"
              v-model="values[field.key]"
              style="width: 100%"
              ><ElOption
                v-for="option in field.options"
                :key="option"
                :label="option"
                :value="option"
            /></ElSelect>
            <ElDatePicker
              v-else-if="field.kind === 'date'"
              v-model="values[field.key]"
              type="date"
              value-format="YYYY-MM-DD"
              style="width: 100%"
            />
            <ElDatePicker
              v-else-if="field.kind === 'datetime'"
              v-model="values[field.key]"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm:ssZ"
              style="width: 100%"
            />
            <ElInputNumber
              v-else-if="['money', 'number'].includes(field.kind)"
              v-model="values[field.key]"
              :precision="field.kind === 'money' ? 2 : 0"
              :min="field.kind === 'money' ? 0 : 1"
              :max="field.kind === 'money' ? 1e10 : 1000000"
              controls-position="right"
              style="width: 100%"
            />
            <div v-else-if="field.kind === 'items'" class="line-editor">
              <ElTable :data="values.items" border
                ><ElTableColumn label="明细名称" min-width="180"
                  ><template #default="{ row }"
                    ><ElInput
                      v-model="row.name"
                      maxlength="200"
                      placeholder="商品 / 费用名称" /></template></ElTableColumn
                ><ElTableColumn label="数量" width="145"
                  ><template #default="{ row }"
                    ><ElInputNumber
                      v-model="row.quantity"
                      :min="1"
                      :max="1000000"
                      :precision="0"
                      controls-position="right"
                      style="width: 120px" /></template></ElTableColumn
                ><ElTableColumn label="单价" width="165"
                  ><template #default="{ row }"
                    ><ElInputNumber
                      v-model="row.price"
                      :min="0"
                      :max="1e10"
                      :precision="2"
                      controls-position="right"
                      style="width: 140px" /></template></ElTableColumn
                ><ElTableColumn label="金额" width="120"
                  ><template #default="{ row }">{{
                    (
                      (Math.round((row.price || 0) * 100) *
                        (row.quantity || 0)) /
                      100
                    ).toFixed(2)
                  }}</template></ElTableColumn
                ><ElTableColumn width="70"
                  ><template #default="{ $index }"
                    ><ElButton
                      link
                      type="danger"
                      @click="values.items.splice($index, 1)"
                      >删除</ElButton
                    ></template
                  ></ElTableColumn
                ></ElTable
              >
              <div class="line-footer">
                <ElButton
                  :disabled="values.items.length >= 100"
                  @click="
                    values.items.push({ name: '', quantity: 1, price: 0 })
                  "
                  >添加明细</ElButton
                ><strong>合计：¥ {{ lineTotal.toFixed(2) }}</strong>
              </div>
            </div>
            <div v-else-if="field.kind === 'files'" class="file-editor">
              <ElButton :loading="saving" @click="uploadInput?.click()">添加附件</ElButton>
              <input
                :ref="el => { uploadInput = el as HTMLInputElement; }"
                hidden
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.txt,.csv"
                :disabled="saving"
                aria-label="添加业务附件"
                @change="upload"
              />
              <p class="muted">
                单个不超过 50MB，每单最多 100 个文件；支持
                PDF、图片、Office、TXT、CSV。附件随单据保存。
              </p>
              <div
                v-for="(file, index) in values.files"
                :key="file.id || index"
                class="file-row"
              >
                <span
                  >{{ file.name }}（{{ Math.ceil(file.size / 1024) }} KB）</span
                ><ElButton
                  link
                  type="danger"
                  @click="values.files.splice(index, 1)"
                  >移除</ElButton
                >
              </div>
            </div>
            <ElInput
              v-else
              v-model="values[field.key]"
              :type="field.kind === 'textarea' ? 'textarea' : 'text'"
              :rows="3"
              :maxlength="field.kind === 'textarea' ? 10000 : 200"
              show-word-limit
              :placeholder="`填写${field.label}`"
            />
          </ElFormItem> </ElForm
        ><template #footer
          ><ElButton :disabled="saving" @click="editorOpen = false"
            >取消</ElButton
          ><ElButton type="primary" :loading="saving" @click="save"
            >保存</ElButton
          ></template
        >
      </ElDialog>
      <ElDrawer
        v-model="detailOpen"
        :title="detail?.name || '业务详情'"
        size="min(760px, 96vw)"
      >
        <template v-if="detail"
          ><ElDescriptions :column="1" border
            ><ElDescriptionsItem label="状态">{{
              context?.statuses[detail.status || ''] || '—'
            }}</ElDescriptionsItem
            ><ElDescriptionsItem
              v-for="field in module.fields.filter(
                (field) =>
                  field.kind !== 'files' && Object.hasOwn(detail!, field.key),
              )"
              :key="field.key"
              :label="field.label"
              ><span style="white-space: pre-wrap">{{
                display(field, detail[field.key])
              }}</span></ElDescriptionsItem
            ><ElDescriptionsItem
              v-if="typeof detail.amount === 'number'"
              label="金额合计"
              >¥ {{ detail.amount.toFixed(2) }}</ElDescriptionsItem
            ></ElDescriptions
          >
          <ElAlert
            v-if="detail.execution"
            class="mt-4"
            :closable="false"
            :title="`已执行 ¥ ${detail.execution.spent.toFixed(2)}，结余 ¥ ${detail.execution.remaining.toFixed(2)}`"
            :description="detail.execution.scope"
          />
          <h3 class="section-title">附件</h3>
          <template v-if="Array.isArray(detail.files) && detail.files.length"
            ><div v-for="file in detail.files" :key="file.id">
              <ElButton link type="primary" @click="download(file)">{{
                file.name
              }}</ElButton>
            </div></template
          ><ElEmpty v-else :image-size="45" description="暂无可见附件" />
          <h3 class="section-title">办理记录</h3>
          <ElTimeline
            ><ElTimelineItem
              v-for="(entry, index) in detail.history"
              :key="index"
              :timestamp="new Date(entry.at).toLocaleString('zh-CN')"
              ><strong>{{ entry.actor }} · {{ entry.action }}</strong>
              <p style="white-space: pre-wrap">
                {{ entry.note }}
              </p></ElTimelineItem
            ></ElTimeline
          >
          <div class="detail-actions">
            <ElButton
              v-for="step in detail._access.transitions"
              :key="step.key"
              :type="step.key === 'cancel' ? 'danger' : 'primary'"
              plain
              @click="startAction(detail, step)"
              >{{ step.label }}</ElButton
            >
          </div>
        </template>
      </ElDrawer>
      <ElDialog
        v-model="actionOpen"
        :title="actionStep?.label"
        width="min(520px, 94vw)"
        :close-on-click-modal="false"
        ><p class="mb-4">{{ actionRow?.name || '当前单据' }}</p>
        <ElForm label-position="top"
          ><ElFormItem
            v-if="module.key === 'assets' && actionStep?.key === 'checkout'"
            label="领用人员"
            required
            ><MemberExchange
              v-model="actionMembers"
              :members="context?.members || []" /></ElFormItem
          ><ElFormItem
            v-if="needsReference"
            label="办理凭证号 / 发票号码"
            required
            ><ElInput v-model="actionReference" maxlength="200" /></ElFormItem
          ><ElFormItem label="办理说明" required
            ><ElInput
              v-model="actionNote"
              type="textarea"
              :rows="4"
              maxlength="2000"
              show-word-limit
              placeholder="记录审批意见、办理结果或取消原因" /></ElFormItem></ElForm
        ><template #footer
          ><ElButton :disabled="saving" @click="actionOpen = false"
            >取消</ElButton
          ><ElButton type="primary" :loading="saving" @click="performAction"
            >确认{{ actionStep?.label }}</ElButton
          ></template
        ></ElDialog
      >
    </template>
  </RbacPage>
</template>
<style scoped>
.business-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.business-summary > div {
  padding: 12px 16px;
  background: var(--el-fill-color-light);
  border-radius: 8px;
}
.business-summary span {
  display: block;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-bottom: 6px;
}
.business-summary strong {
  font-size: 20px;
  font-weight: 600;
}
.business-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 20px;
}
.full-field {
  grid-column: 1 / -1;
}
.line-editor,
.file-editor {
  width: 100%;
}
.line-footer,
.file-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
}
.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 20px;
}
.detail-actions :deep(.el-button) {
  margin-left: 0;
}
@media (max-width: 700px) {
  .business-form {
    grid-template-columns: 1fr;
  }
  .business-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
