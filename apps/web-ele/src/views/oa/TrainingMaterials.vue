<script setup lang="ts">
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { fileBlob } from '#/components/file-preview/open';

import { computed, onBeforeUnmount, ref } from 'vue';
import { Download } from '@vben/icons';
import {
  ElButton,
  ElMessage,
  ElPopover,
  ElTooltip,
  ElUpload,
} from 'element-plus';
import { requestClient } from '#/api/request';

type TrainingFile = {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  uploadedAt?: string;
};
type DraftFile = Partial<TrainingFile> & {
  key: string;
  name: string;
  size: number;
  file?: File;
  uploadId?: string;
};
const props = defineProps<{
  initial: TrainingFile[];
  trainingId?: string;
  editable: boolean;
  busy: boolean;
  compact?: boolean;
  previewCount?: number;
  inline?: boolean;
  title?: string;
  uploadBase?: string;
  downloadBase?: string;
}>();
const compactFiles = computed(() =>
  props.initial.map((file) => ({ ...file, key: file.id })),
);
const files = ref<DraftFile[]>(
  props.initial.map((file) => ({ ...file, key: file.id })),
);
const types: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
};
const downloading = ref('');
let saved = false;
function fileType(name: string) {
  return name.split('.').pop()?.slice(0, 5).toUpperCase() || 'FILE';
}
function sizeLabel(size: number) {
  return size >= 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`;
}
function choose(file: { raw?: File }) {
  if (!props.editable || props.busy || !file.raw) return;
  const raw = file.raw;
  const mimeType = types[raw.name.split('.').pop()!.toLowerCase()];
  if (!mimeType)
    return void ElMessage.warning(
      '请选择 PDF、PPTX、DOCX、XLSX、TXT 或图片文件',
    );
  if (!raw.size || raw.size > 50 * 1024 * 1024)
    return void ElMessage.warning('文件不能为空，单个文件不超过 50MB');
  if (
    files.value.some((item) => item.name === raw.name && item.size === raw.size)
  )
    return void ElMessage.warning('已选择同名同大小的文件');
  files.value.push({
    key: crypto.randomUUID(),
    name: raw.name,
    size: raw.size,
    mimeType,
    file: raw,
  });
}
async function discard(uploadId: string) {
  try {
    await requestClient.delete(
      `${props.uploadBase || '/oa/training-material-uploads'}/${uploadId}`,
    );
  } catch {
    /* Saved references are protected by the server; unbound files expire. */
  }
}
function remove(item: DraftFile) {
  files.value = files.value.filter((file) => file.key !== item.key);
  if (item.uploadId) void discard(item.uploadId);
}
async function loadFile(item: DraftFile): Promise<Blob> {
  if (item.file) return item.file;
  const result = await requestClient.get<TrainingFile & { data: string }>(
    props.downloadBase
      ? `${props.downloadBase}/${item.id}`
      : `/oa/training/${props.trainingId}/materials/${item.id}`,
    { timeout: 300_000 },
  );
  return fileBlob(result);
}
async function download(item: DraftFile) {
  downloading.value = item.key;
  try {
    const url = URL.createObjectURL(await loadFile(item)),
      link = document.createElement('a');
    link.href = url;
    link.download = item.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } finally {
    downloading.value = '';
  }
}
async function payload() {
  for (const item of files.value) {
    if (item.file && !item.uploadId) {
      const result = await requestClient.post<{ uploadId: string }>(
        props.uploadBase || '/oa/training-material-uploads',
        item.file,
        {
          headers: {
            'Content-Type': item.mimeType,
            'X-File-Name': encodeURIComponent(item.name),
          },
          timeout: 300_000,
        },
      );
      item.uploadId = result.uploadId;
    }
  }
  return files.value.map((item) =>
    item.id ? { id: item.id } : { uploadId: item.uploadId },
  );
}
function markSaved() {
  saved = true;
}
onBeforeUnmount(() => {
  if (!saved)
    for (const item of files.value)
      if (item.uploadId) void discard(item.uploadId);
});
defineExpose({ payload, markSaved });
</script>

<template>
  <div v-if="compact" class="compact-materials">
    <template v-if="compactFiles.length">
      <div class="compact-file-preview">
        <div
          v-for="file in compactFiles.slice(0, previewCount ?? 2)"
          :key="file.id"
          class="preview-file-row"
        >
          <ElTooltip
            :content="file.name"
            :show-after="300"
            placement="top"
            popper-class="training-file-tooltip"
            ><button
              class="compact-file"
              type="button"
              :aria-label="`下载 ${file.name}`"
              :aria-busy="downloading === file.key"
              :disabled="!!downloading"
              @click="download(file).catch(() => {})"
            >
              <span class="compact-type" aria-hidden="true">{{
                fileType(file.name)
              }}</span>
              <span class="compact-name">{{ file.name }}</span>
              <span class="compact-download" aria-hidden="true"
                ><span
                  v-if="downloading === file.key"
                  class="download-spinner"
                ></span
                ><Download v-else :size="15" :stroke-width="1.6"
              /></span></button></ElTooltip
          ><FilePreviewButton :name="file.name" :load="() => loadFile(file)" />
        </div>
      </div>
      <div class="compact-footer">
        <span>共 {{ compactFiles.length }} 份资料</span>
        <ElPopover
          v-if="compactFiles.length > (previewCount ?? 2)"
          trigger="click"
          :width="420"
          placement="bottom-start"
          popper-class="training-file-popover"
        >
          <template #reference
            ><button class="all-files" type="button">查看全部</button></template
          >
          <div class="file-popover-heading">
            <strong>{{ title || '培训资料' }}</strong
            ><span>{{ compactFiles.length }} 份</span>
          </div>
          <div class="compact-file-list">
            <div
              v-for="file in compactFiles"
              :key="file.id"
              class="preview-file-row"
            >
              <button
                class="expanded-file"
                type="button"
                :aria-label="`下载 ${file.name}`"
                :aria-busy="downloading === file.key"
                :disabled="!!downloading"
                @click="download(file).catch(() => {})"
              >
                <span class="compact-type" aria-hidden="true">{{
                  fileType(file.name)
                }}</span>
                <span class="expanded-info"
                  ><span>{{ file.name }}</span
                  ><small>{{ sizeLabel(file.size) }}</small></span
                >
                <span class="compact-download" aria-hidden="true"
                  ><span
                    v-if="downloading === file.key"
                    class="download-spinner"
                  ></span
                  ><Download v-else :size="16" :stroke-width="1.6"
                /></span></button
              ><FilePreviewButton
                :name="file.name"
                :load="() => loadFile(file)"
              />
            </div>
          </div>
        </ElPopover>
      </div>
    </template>
    <span v-else class="empty-files">暂无资料</span>
  </div>
  <section v-else-if="inline" class="inline-materials">
    <div class="inline-toolbar">
      <div class="inline-heading">
        {{ title || '附件'
        }}<span>{{ files.length ? `${files.length} 个文件` : '选填' }}</span>
      </div>
      <ElUpload
        v-if="editable"
        multiple
        :auto-upload="false"
        :show-file-list="false"
        accept=".pdf,.pptx,.docx,.xlsx,.txt,.jpg,.jpeg,.png,.webp"
        :disabled="busy"
        :on-change="choose"
      >
        <ElButton size="small" :disabled="busy">＋ 添加附件</ElButton>
      </ElUpload>
    </div>
    <div v-if="files.length" class="inline-file-list">
      <div v-for="file in files" :key="file.key" class="inline-file-row">
        <span class="inline-file-type">{{ fileType(file.name) }}</span>
        <ElTooltip
          :content="file.name"
          :show-after="300"
          placement="top"
          popper-class="training-file-tooltip"
        >
          <span class="inline-file-name">{{ file.name }}</span>
        </ElTooltip>
        <span class="inline-file-size">{{ sizeLabel(file.size) }}</span>
        <span class="inline-file-state">{{
          file.id ? '已保存' : '待保存'
        }}</span>
        <div class="inline-file-actions">
          <FilePreviewButton :name="file.name" :load="() => loadFile(file)" />
          <ElButton
            link
            type="primary"
            :loading="downloading === file.key"
            @click="download(file).catch(() => {})"
            >下载</ElButton
          >
          <ElButton
            v-if="editable"
            link
            type="danger"
            :disabled="busy"
            @click="remove(file)"
            >移除</ElButton
          >
        </div>
      </div>
    </div>
    <p class="inline-file-hint">
      支持 PDF、Word、Excel、PPT、TXT 和图片，单个文件不超过 50MB
    </p>
  </section>
  <section v-else class="training-materials">
    <header>
      <div>
        <h3>
          {{ title || '培训资料' }} <span>{{ files.length }} 个文件</span>
        </h3>
      </div>
    </header>
    <ElUpload
      v-if="editable"
      drag
      multiple
      :auto-upload="false"
      :show-file-list="false"
      accept=".pdf,.pptx,.docx,.xlsx,.txt,.jpg,.jpeg,.png,.webp"
      :disabled="busy"
      :on-change="choose"
    >
      <div class="upload-title">＋ 点击选择文件，或拖拽文件到这里</div>
      <div class="upload-tip">
        支持 PDF、PPTX、DOCX、XLSX、TXT 和 JPG/PNG/WEBP 图片，单个文件不超过
        50MB
      </div>
    </ElUpload>
    <div v-if="files.length" class="file-list">
      <div v-for="file in files" :key="file.key" class="file-row">
        <span class="file-type">{{
          file.name.split('.').pop()?.toUpperCase()
        }}</span>
        <div class="file-info">
          <span :title="file.name">{{ file.name }}</span
          ><small
            >{{ sizeLabel(file.size) }} ·
            {{ file.id ? '已保存' : '待保存' }}</small
          >
        </div>
        <FilePreviewButton :name="file.name" :load="() => loadFile(file)" />
        <ElButton
          link
          type="primary"
          :loading="downloading === file.key"
          @click="download(file).catch(() => {})"
          >下载</ElButton
        >
        <ElButton
          v-if="editable"
          link
          type="danger"
          :disabled="busy"
          @click="remove(file)"
          >移除</ElButton
        >
      </div>
    </div>
    <p v-else-if="!editable" class="empty-files">
      暂无{{ title || '培训资料' }}
    </p>
  </section>
</template>

<style scoped>
.preview-file-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.preview-file-row > .compact-file,
.preview-file-row > .expanded-file {
  flex: 1;
  min-width: 0;
}
.inline-materials {
  width: 100%;
  min-width: 0;
}
.inline-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 30px;
  margin-bottom: 8px;
}
.inline-heading {
  color: var(--el-text-color-regular);
  font-size: 14px;
  line-height: 22px;
}
.inline-heading > span {
  margin-left: 8px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.inline-file-list {
  max-height: 110px;
  overflow-y: auto;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}
.inline-file-row {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) 72px 48px 126px;
  align-items: center;
  gap: 10px;
  height: 36px;
  padding: 0 10px;
  box-sizing: border-box;
}
.inline-file-row + .inline-file-row {
  border-top: 1px solid var(--el-border-color-lighter);
}
.inline-file-type {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 22px;
  border-radius: 4px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
  font-size: 10px;
  line-height: 1;
}
.inline-file-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  line-height: 20px;
}
.inline-file-size,
.inline-file-state {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  white-space: nowrap;
  line-height: 20px;
}
.inline-file-size {
  text-align: right;
}
.inline-file-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  white-space: nowrap;
}
.inline-file-actions .el-button {
  margin-left: 0;
  padding: 4px;
  font-size: 12px;
}
.inline-file-hint {
  margin: 6px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 18px;
}
@media (max-width: 640px) {
  .inline-file-row {
    grid-template-columns: 36px minmax(0, 1fr) 80px;
    gap: 8px;
  }
  .inline-file-size,
  .inline-file-state {
    display: none;
  }
}
.compact-materials {
  width: 100%;
  min-width: 0;
  padding: 4px 0;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
}
.compact-file-preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.compact-file,
.expanded-file {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 4px 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-regular);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.compact-type {
  display: inline-flex;
  flex-shrink: 0;
  width: 32px;
  height: 24px;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
  font-size: 9px;
  font-weight: 500;
  line-height: 1;
}
.compact-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.compact-download {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}
.compact-file:hover,
.expanded-file:hover {
  background: var(--el-fill-color-light);
}
.compact-file:hover .compact-download,
.expanded-file:hover .compact-download {
  color: var(--el-color-primary);
}
.compact-file:focus-visible,
.expanded-file:focus-visible,
.all-files:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
.compact-file:disabled,
.expanded-file:disabled {
  cursor: progress;
  opacity: 0.6;
}
.compact-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 20px;
}
.all-files {
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--el-color-primary);
  font: inherit;
  cursor: pointer;
  white-space: nowrap;
}
.all-files:hover {
  text-decoration: underline;
}
.file-popover-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 13px;
}
.file-popover-heading strong {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.file-popover-heading > span {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.compact-file-list {
  max-height: 320px;
  overflow: auto;
  padding-top: 4px;
}
.expanded-file {
  padding: 10px 4px;
  gap: 10px;
  font-size: 13px;
  line-height: 20px;
}
.expanded-file + .expanded-file {
  border-top: 1px solid var(--el-border-color-lighter);
}
.expanded-info {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
  overflow-wrap: anywhere;
  white-space: normal;
}
.expanded-info small {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.download-spinner {
  width: 13px;
  height: 13px;
  border: 1.5px solid var(--el-border-color);
  border-top-color: var(--el-color-primary);
  border-radius: 50%;
  animation: training-file-spin 1s linear infinite;
}
@keyframes training-file-spin {
  to {
    transform: rotate(360deg);
  }
}
:global(.training-file-tooltip) {
  max-width: min(440px, 80vw);
  overflow-wrap: anywhere;
}
:global(.training-file-popover) {
  max-width: calc(100vw - 32px);
}
.training-materials {
  margin: 8px 0 24px;
}
.training-materials header {
  margin-bottom: 12px;
}
h3 {
  font-size: 16px;
  font-weight: 600;
  margin: 0;
}
h3 span {
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
  margin-left: 8px;
}
.training-materials :deep(.el-upload) {
  width: 100%;
}
.training-materials :deep(.el-upload-dragger) {
  padding: 20px 14px;
  border-radius: 10px;
  background: var(--el-fill-color-extra-light);
}
.upload-title {
  color: var(--el-color-primary);
  font-weight: 500;
  margin-bottom: 6px;
}
.upload-tip {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.6;
}
.file-list {
  margin-top: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  overflow: hidden;
}
.file-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
}
.file-row + .file-row {
  border-top: 1px solid var(--el-border-color-lighter);
}
.file-type {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 10px;
  font-weight: 600;
  width: 42px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  flex-shrink: 0;
}
.file-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.file-info > span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.file-info small,
.empty-files {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
