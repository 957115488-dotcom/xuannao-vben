<script setup lang="ts">
import { ElButton, ElEmpty, ElMessage } from 'element-plus';
import FilePreviewButton from '#/components/file-preview/FilePreviewButton.vue';
import { downloadBlob } from '../oa/xlsx';
defineProps<{
  files: any[];
  editable?: boolean;
  busy?: boolean;
  load?: (file: any) => Promise<Blob>;
}>();
defineEmits<{ add: []; remove: [index: number] }>();
const size = (n: number) =>
  !n
    ? '—'
    : n >= 1048576
      ? `${(n / 1048576).toFixed(1)} MB`
      : `${Math.max(1, Math.round(n / 1024))} KB`;
async function download(file: any, load: (file: any) => Promise<Blob>) {
  try {
    downloadBlob(await load(file), file.name);
  } catch (e: any) {
    ElMessage.error(e.message || '下载失败，请重试');
  }
}
</script>
<template>
  <div class="finance-attachments">
    <div v-if="editable" class="finance-line-heading">
      <span class="finance-hint">共 {{ files.length }} 份附件</span>
      <ElButton :loading="busy" @click="$emit('add')">添加附件</ElButton>
    </div>
    <p v-if="editable" class="finance-hint">
      支持 PDF、图片、Word、Excel、TXT；单个文件不超过 50MB。
    </p>
    <div
      v-for="(file, index) in files"
      :key="file.id || file.uploadId || index"
      class="finance-file-row"
    >
      <span class="finance-file-type">{{
        file.name.split('.').pop()?.toUpperCase().slice(0, 5) || 'FILE'
      }}</span>
      <span class="finance-file-name" :title="file.name">{{ file.name }}</span>
      <span class="finance-hint"
        >{{ size(file.size) }}{{ !file.id ? ' · 待保存' : '' }}</span
      >
      <template v-if="load && (file.id || file.local)">
        <FilePreviewButton :name="file.name" :load="() => load!(file)" />
        <ElButton link type="primary" @click="download(file, load)"
          >下载</ElButton
        >
      </template>
      <ElButton
        v-if="editable"
        :disabled="busy"
        link
        type="danger"
        @click="$emit('remove', index)"
        >移除</ElButton
      >
    </div>
    <ElEmpty
      v-if="!files.length && !editable"
      :image-size="48"
      description="暂无附件"
    />
  </div>
</template>
