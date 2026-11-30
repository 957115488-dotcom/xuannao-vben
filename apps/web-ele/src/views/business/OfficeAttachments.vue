<script setup lang="ts">
import { actionIcons } from '#/components/people-office/icons';
import { ElButton, ElEmpty, ElPopover } from 'element-plus';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { fileBlob } from '#/components/file-preview/open';
import { businessApi } from '#/api/business';
import type { BusinessFile } from '#/api/business';
defineProps<{ files: BusinessFile[]; editable?: boolean; busy?: boolean; moduleKey?: string; recordId?: string; compact?: boolean; title?: string; required?: boolean }>();
defineEmits<{ add: []; remove: [index: number] }>();
const size = (value: number) => value ? value >= 1048576 ? `${(value / 1048576).toFixed(1)} MB` : `${Math.ceil(value / 1024)} KB` : '待保存';
const extension = (name: string) => name.split('.').pop()?.toUpperCase().slice(0, 5) || 'FILE';
async function download(key: string, recordId: string, file: BusinessFile) {
  if (!file.id) return;
  const url = URL.createObjectURL(fileBlob(await businessApi.file(key, recordId, file.id)));
  const link = document.createElement('a'); link.href = url; link.download = file.name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
</script>
<template>
  <div class="office-attachments" :class="{ 'is-compact': compact }">
    <header v-if="editable"><span>{{ title || '附件' }} <small>{{ files.length ? `共 ${files.length} 份` : required ? '必填' : '选填' }}</small></span><ElButton size="small" :icon="actionIcons.add" :disabled="busy" @click="$emit('add')">添加附件</ElButton></header>
    <p v-if="editable" class="attachment-hint"><component :is="actionIcons.info" :size="14" aria-hidden="true" /> PDF / Word / Excel / 图片 / TXT / CSV · 单个文件 ≤ 50MB</p>
    <component :is="compact ? ElPopover : 'div'" v-if="files.length" trigger="click" width="440" :disabled="!compact">
      <template v-if="compact" #reference><ElButton link type="primary">{{ files.length }} 份附件</ElButton></template>
      <div class="attachment-list">
        <div v-for="(file, index) in files" :key="file.id || file.uploadId || index" class="attachment-row">
          <span class="attachment-type">{{ extension(file.name) }}</span>
          <span class="attachment-name" :title="file.name">{{ file.name }}</span>
          <small>{{ size(file.size) }}{{ file.uploadId && !file.id ? ' · 待保存' : '' }}</small>
          <div class="attachment-actions">
            <template v-if="moduleKey && recordId && file.id">
              <FilePreviewButton :name="file.name" :load="async () => fileBlob(await businessApi.file(moduleKey!, recordId!, file.id!))" />
              <ElButton link type="primary" @click="download(moduleKey, recordId, file)">下载</ElButton>
            </template>
            <ElButton v-if="editable" link type="danger" :disabled="busy" @click="$emit('remove', index)">移除</ElButton>
          </div>
        </div>
      </div>
    </component>
    <span v-else-if="compact" class="attachment-hint">—</span>
    <ElEmpty v-else-if="!editable" :image-size="40" description="暂无附件" />
  </div>
</template>
<style scoped>
.office-attachments { width: 100%; min-width: 0; }
header { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
small, .attachment-hint { color: var(--el-text-color-secondary); font-size: 12px; font-weight: 400; }
header small { margin-left: 8px; }
.attachment-hint { margin: 4px 0 8px; line-height: 20px; }
.attachment-list { max-height: 146px; overflow: auto; }
.is-compact .attachment-list { max-height: 260px; }
.attachment-row { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 6px 8px; border-bottom: 1px solid var(--el-border-color-lighter); }
.attachment-type { flex: 0 0 42px; font-size: 10px; text-align: center; color: var(--el-color-primary); background: var(--el-color-primary-light-9); padding: 3px; border-radius: 4px; }
.attachment-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.attachment-row small, .attachment-actions { flex-shrink: 0; }
.attachment-actions { display: flex; align-items: center; gap: 8px; }
.attachment-actions :deep(.el-button) { margin: 0; }
@media(max-width:540px) { .attachment-row > small { display: none; } }
</style>
