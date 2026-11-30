<script setup lang="ts">
import { bt } from '#/locales/business';
import { openFilePreview } from './open';
const props = defineProps<{
  name: string;
  load?: () => Blob | Promise<Blob>;
  disabled?: boolean;
}>();
const emit = defineEmits<{ preview: [] }>();
function preview() {
  if (props.load) openFilePreview(props.name, props.load);
  else emit('preview');
}
</script>
<template>
  <button
    type="button"
    class="file-preview-button"
    :disabled="disabled"
    :title="bt('在线预览 {name}', {name})"
    :aria-label="bt('在线预览 {name}（新标签页）', {name})"
    @click.stop="preview"
  >
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      aria-hidden="true"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  </button>
</template>
<style scoped>
.file-preview-button {
  display: inline-flex;
  flex: 0 0 28px;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 4px;
  color: var(--el-color-primary, #006be6);
  vertical-align: middle;
  cursor: pointer;
}
.file-preview-button:hover,
.file-preview-button:focus-visible {
  background: var(--el-color-primary-light-9, #ecf5ff);
  outline: 2px solid var(--el-color-primary-light-7, #a0cfff);
  outline-offset: -2px;
}
.file-preview-button:disabled {
  cursor: default;
  opacity: 0.4;
}
</style>
