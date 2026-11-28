<script setup lang="ts">
import { ref, watch } from 'vue';
import { ElButton, ElDatePicker, ElFormItem, ElInput, ElMessage, ElOption, ElSelect, ElUpload } from 'element-plus';
import { fallbackContractTypeOptions } from '#/api/hr';
import type { OaAttachment, OaDictionaryItem } from '#/api/oa';
import { oaApi } from '#/api/oa';

const props = defineProps<{ contractTypes?: OaDictionaryItem[]; initial: OaAttachment[]; disabled?: boolean; today?: string }>();
interface Material {
  id?: string;
  employeeId?: string;
  name: string;
  size: number;
  category: string;
  originalCategory?: string;
  contractReadonly?: boolean;
  contract: Record<string, string>;
  file?: File;
  uploadId?: string;
  original?: string;
}
const categories: Record<string, string> = { contract: '合同', idPhoto: '证件照', certificate: '证书资料', other: '其他资料' };
const contractTypeOptions = ref<OaDictionaryItem[]>(
  Object.entries(fallbackContractTypeOptions).map(([value, label]) => ({ label, value })),
);
const defaultContractType = () => contractTypeOptions.value[0]?.value || '';
const dateFields = [
  { key: 'contractStartDate', label: '合同开始日期', required: true },
  { key: 'contractEndDate', label: '合同结束日期', required: true },
  { key: 'contractRemindAt', label: '合同提醒日期', required: false },
];
const materials = ref<Material[]>([]);
const signature = (item: Material) => JSON.stringify({ category: item.category, contract: item.contract });
const defaults = () => ({ contractNo: '', contractType: defaultContractType(), contractStartDate: props.today || '', contractEndDate: '', contractRemindAt: '' });
watch(() => props.initial, (items) => {
  materials.value = items.map((item) => {
    const material: Material = { id: item.id, employeeId: item.employeeId, name: item.name, size: item.size,
      category: item.category, originalCategory: item.category, contractReadonly: !!item.contractId && !item.canEditContract,
      contract: item.contract ? { ...item.contract } : item.category === 'contract' ? {} : defaults() };
    material.original = signature(material);
    return material;
  });
}, { immediate: true });

watch(() => props.contractTypes, (items) => {
  if (!items) return;
  contractTypeOptions.value = items;
  for (const item of materials.value) {
    if (!item.id && item.category === 'contract' && !item.contract.contractType)
      item.contract.contractType = defaultContractType();
  }
}, { immediate: true });

function chooseFile(file: { raw?: File }, index?: number) {
  if (props.disabled || !file.raw) return;
  const raw = file.raw;
  if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(raw.type) || !/\.(pdf|jpe?g|png|webp)$/i.test(raw.name)) {
    ElMessage.warning('入职资料仅支持 PDF、JPG、PNG 或 WEBP'); return;
  }
  if (!raw.size || raw.size > 50 * 1024 * 1024) { ElMessage.warning('文件不能为空，单个不能超过 50MB'); return; }
  if (index === undefined) materials.value.push({ file: raw, name: raw.name, size: raw.size, category: 'other', contract: defaults() });
  else {
    const item = materials.value[index]!;
    if (item.category === 'idPhoto' && !raw.type.startsWith('image/')) { ElMessage.warning('证件照必须使用图片'); return; }
    Object.assign(item, { file: raw, name: raw.name, size: raw.size, uploadId: undefined });
  }
}
function ensureContractType(item: Material) {
  if (item.category === 'contract' && !item.contract.contractType)
    item.contract.contractType = defaultContractType();
}
async function download(item: Material) {
  try {
    let blob: Blob;
    if (item.file) blob = item.file;
    else {
      if (!item.id || !item.employeeId) return;
      const file = await oaApi.attachment(item.employeeId, item.id);
      blob = new Blob([Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0))], { type: file.mimeType });
    }
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = item.name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { /* The request client displays the error. */ }
}
async function payload() {
  const changed = materials.value.filter((item) => !item.id || item.file || signature(item) !== item.original);
  for (const item of changed) {
    if (item.category === 'idPhoto' && item.file && !item.file.type.startsWith('image/')) throw new Error('证件照请上传 JPG、PNG 或 WEBP 图片');
    if (item.category === 'contract' && Object.keys(item.contract).length) {
      const c = item.contract;
      if (!c.contractNo?.trim() || !c.contractType || !c.contractStartDate || !c.contractEndDate) throw new Error(`请完整填写 ${item.name} 的合同信息`);
      if (c.contractEndDate <= c.contractStartDate) throw new Error('合同结束日期必须晚于开始日期');
      if (c.contractRemindAt && (c.contractRemindAt < c.contractStartDate || c.contractRemindAt > c.contractEndDate)) throw new Error('合同提醒日期必须在合同期限内');
    }
  }
  const result = [];
  for (const item of changed) {
    if (item.file && !item.uploadId) item.uploadId = (await oaApi.uploadMaterial(item.file)).uploadId;
    result.push({
    ...(item.id ? { id: item.id } : {}), category: item.category,
    ...(item.uploadId ? { uploadId: item.uploadId } : {}),
    ...(item.category === 'contract' && Object.keys(item.contract).length ? { contract: { ...item.contract, contractRemindAt: item.contract.contractRemindAt || '' } } : {}),
    });
  }
  return result;
}
defineExpose({ payload });
</script>

<template>
  <div class="employee-materials">
    <ElUpload :auto-upload="false" :show-file-list="false" accept=".pdf,.jpg,.jpeg,.png,.webp" multiple :disabled="disabled" :on-change="(file) => chooseFile(file)">
      <ElButton :disabled="disabled">选择资料文件</ElButton>
    </ElUpload>
    <div v-for="(item, index) in materials" :key="item.id || index" class="material-card">
      <div class="material-header">
        <ElSelect v-model="item.category" :disabled="disabled || item.originalCategory === 'contract'" aria-label="资料类型" @change="ensureContractType(item)">
          <ElOption v-for="(label, value) in categories" :key="value" :label="label" :value="value" />
        </ElSelect>
        <ElButton link type="primary" class="material-name" @click="download(item)">{{ item.name }}</ElButton>
        <span>{{ (item.size / 1024).toFixed(1) }} KB</span>
        <ElUpload :auto-upload="false" :show-file-list="false" accept=".pdf,.jpg,.jpeg,.png,.webp" :disabled="disabled || item.contractReadonly" :on-change="(file) => chooseFile(file, index)">
          <ElButton link :disabled="disabled || item.contractReadonly">替换</ElButton>
        </ElUpload>
        <ElButton v-if="!item.id" link type="danger" :disabled="disabled" @click="materials.splice(index, 1)">移除</ElButton>
      </div>
      <div v-if="item.category === 'contract' && Object.keys(item.contract).length" class="material-contract">
        <ElFormItem label="合同编号" required><ElInput v-model="item.contract.contractNo" :disabled="disabled || item.contractReadonly" :maxlength="64" /></ElFormItem>
        <ElFormItem label="合同类型" required><ElSelect v-model="item.contract.contractType" :disabled="disabled || item.contractReadonly"><ElOption v-for="type in contractTypeOptions" :key="type.value" :value="type.value" :label="type.label" /></ElSelect></ElFormItem>
        <ElFormItem v-for="field in dateFields" :key="field.key" :label="field.label" :required="field.required">
          <ElDatePicker v-model="item.contract[field.key]" type="date" value-format="YYYY-MM-DD" :disabled="disabled || item.contractReadonly" />
        </ElFormItem>
      </div>
    </div>
    <p class="materials-tip">支持 PDF、JPG、PNG、WEBP；单个文件不超过 50MB，不限制总大小和文件数量。每个合同文件单独填写信息，提交后分别生成合同档案。</p>
  </div>
</template>

<style scoped>
.employee-materials { width: 100%; }
.materials-tip { padding-top: 12px; margin: 16px 0 0; color: var(--el-text-color-regular); border-top: 1px solid var(--el-border-color-lighter); font-size: 14px; line-height: 1.8; }
.material-card { padding: 12px; margin-top: 10px; border: 1px solid var(--el-border-color); border-radius: 6px; }
.material-header { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.material-header > .el-select { width: 110px; }
.material-name { max-width: 280px; white-space: normal; overflow-wrap: anywhere; }
.material-contract { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin-top: 12px; }
@media (max-width: 720px) { .material-contract { grid-template-columns: minmax(0, 1fr); } }
</style>
