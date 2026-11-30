<script setup lang="ts">
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { Download } from '@vben/icons';
import { ElTooltip } from 'element-plus';
import type { HrAttachment } from '#/api/hr';

defineProps<{
  attachment?: HrAttachment;
  showCategory?: boolean;
}>();
defineEmits<{
  download: [attachment: HrAttachment];
  preview: [attachment: HrAttachment];
}>();

const categories: Record<string, string> = {
  idPhoto: '证件照',
  other: '其他资料',
};

function fileType(attachment: HrAttachment) {
  if (attachment.mimeType.startsWith('image/')) return 'IMG';
  if (attachment.mimeType === 'application/pdf') return 'PDF';
  return attachment.name.split('.').pop()?.slice(0, 5).toUpperCase() || 'FILE';
}

function fileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
</script>

<template>
  <div class="attachment-list">
    <ElTooltip v-if="attachment" :content="attachment.name" placement="top">
      <button
        class="attachment-card"
        type="button"
        :aria-label="`下载 ${attachment.name}`"
        @click="$emit('download', attachment)"
      >
        <span
          class="file-type"
          :class="{ 'is-pdf': fileType(attachment) === 'PDF' }"
          aria-hidden="true"
        >
          {{ fileType(attachment) }}
        </span>
        <span class="file-info">
          <span class="file-name">{{ attachment.name }}</span>
          <span class="file-meta">
            <span v-if="showCategory"
              >{{ categories[attachment.category] || '其他资料' }} · </span
            >{{ fileSize(attachment.size) }}
          </span>
        </span>
        <span class="download-hint" aria-hidden="true">
          <Download :size="18" :stroke-width="1.75" />
        </span>
      </button>
    </ElTooltip>
    <FilePreviewButton
      v-if="attachment"
      :name="attachment.name"
      @preview="$emit('preview', attachment)"
    />
    <span v-if="!attachment" class="empty">未上传</span>
  </div>
</template>

<style scoped>
.attachment-list {
  display: flex;
  min-width: 0;
  align-items: center;
  padding: 4px 0;
}

.attachment-card {
  display: flex;
  width: 100%;
  min-width: 0;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  cursor: pointer;
  background: var(--el-fill-color-blank);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  font: inherit;
  text-align: left;
}

.attachment-card:hover,
.attachment-card:focus-visible {
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary);
}

.attachment-card:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}

.file-type {
  display: flex;
  width: 36px;
  height: 40px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
}

.file-type.is-pdf {
  color: var(--el-color-danger);
  background: var(--el-color-danger-light-9);
}

.file-info {
  flex: 1;
  min-width: 0;
}

.file-name {
  min-width: 0;
  display: block;
  overflow: hidden;
  color: var(--el-text-color-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 20px;
}

.file-meta,
.empty {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 18px;
}

.file-meta {
  display: block;
  white-space: nowrap;
}

.download-hint {
  display: inline-flex;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  color: var(--el-color-primary);
  border-radius: 6px;
}

.attachment-card:hover .download-hint,
.attachment-card:focus-visible .download-hint {
  background: var(--el-color-primary-light-8);
}
</style>
