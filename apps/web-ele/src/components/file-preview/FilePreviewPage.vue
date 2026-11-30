<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { parseOffice, type PreviewSection } from './office';
const name = ref('文件预览'),
  state = ref('正在读取文件…'),
  error = ref('');
const file = ref<Blob>(),
  url = ref(''),
  text = ref(''),
  sections = ref<PreviewSection[]>([]),
  selected = ref(0),
  kind = ref('');
const urls: string[] = [];
const section = computed(() => sections.value[selected.value]);
const makeUrl = (blob: Blob) => {
  const value = URL.createObjectURL(blob);
  urls.push(value);
  return value;
};
let channel: BroadcastChannel | undefined, ping: number, timeout: number;
async function display(blob: Blob, filename: string) {
  name.value = filename;
  document.title = `${filename} · 文件预览`;
  file.value = blob;
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  try {
    const images: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      gif: 'image/gif',
    };
    if (ext === 'pdf') {
      kind.value = 'pdf';
      url.value = makeUrl(new Blob([blob], { type: 'application/pdf' }));
    } else if (images[ext]) {
      kind.value = 'image';
      url.value = makeUrl(new Blob([blob], { type: images[ext] }));
    } else if (['txt', 'csv', 'json', 'log', 'md', 'xml'].includes(ext)) {
      kind.value = 'text';
      text.value = await blob.text();
    } else if (['docx', 'xlsx', 'pptx'].includes(ext)) {
      kind.value = ext;
      state.value = '正在解析文件…';
      sections.value = parseOffice(
        new Uint8Array(await blob.arrayBuffer()),
        ext,
        makeUrl,
      );
    } else {
      kind.value = 'unsupported';
      error.value = '此格式暂不支持在线预览，请下载后打开。';
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '文件解析失败，请下载后查看';
  } finally {
    state.value = '';
  }
}
function download() {
  if (!file.value) return;
  const link = document.createElement('a');
  link.href = makeUrl(file.value);
  link.download = name.value;
  link.click();
}
onMounted(() => {
  const id = location.hash.slice(1);
  if (!/^[\da-f-]{36}$/i.test(id)) {
    state.value = '';
    error.value = '请从文件旁的预览图标打开此页面。';
    return;
  }
  channel = new BroadcastChannel(`file-preview:${id}`);
  channel.onmessage = ({ data }) => {
    if (data?.type === 'loading') {
      clearInterval(ping);
      clearTimeout(timeout);
      name.value = data.name;
      timeout = window.setTimeout(() => {
        state.value = '';
        error.value = '读取超时，请关闭此页后重新预览。';
      }, 310_000);
    }
    if (data?.type === 'file' && data.blob instanceof Blob) {
      clearTimeout(timeout);
      void display(data.blob, String(data.name));
    }
    if (data?.type === 'error') {
      clearInterval(ping);
      clearTimeout(timeout);
      state.value = '';
      error.value = data.message;
    }
  };
  channel.postMessage({ type: 'ready' });
  ping = window.setInterval(() => channel?.postMessage({ type: 'ready' }), 500);
  timeout = window.setTimeout(() => {
    clearInterval(ping);
    state.value = '';
    error.value = '预览会话已失效，请回到原页面重新点击预览图标。';
  }, 15_000);
});
onBeforeUnmount(() => {
  channel?.close();
  clearInterval(ping);
  clearTimeout(timeout);
  urls.forEach((value) => URL.revokeObjectURL(value));
});
</script>
<template>
  <div class="preview-page">
    <header>
      <strong :title="name">{{ name }}</strong
      ><span v-if="file">{{ (file.size / 1024).toFixed(1) }} KB</span
      ><button v-if="file" type="button" @click="download">下载原文件</button>
    </header>
    <div v-if="state || error" class="message" role="status">
      {{ error || state }}
    </div>
    <template v-else>
      <iframe
        v-if="kind === 'pdf'"
        :src="url"
        title="PDF 文件预览"
        class="pdf"
      />
      <div v-else-if="kind === 'image'" class="image">
        <img :src="url" :alt="name" />
      </div>
      <pre v-else-if="kind === 'text'" class="text">{{ text }}</pre>
      <template v-else>
        <div class="document-toolbar">
          <span>内容预览 · 复杂排版、公式重算及动画请下载原文件查看</span
          ><select
            v-if="sections.length > 1"
            v-model="selected"
            aria-label="选择工作表或幻灯片"
          >
            <option
              v-for="(item, index) in sections"
              :key="index"
              :value="index"
            >
              {{ item.name }}
            </option>
          </select>
        </div>
        <main :class="['document', kind]">
          <h2>{{ section?.name }}</h2>
          <p v-if="section?.truncated" class="limit">
            当前显示前 1000 行、50 列，完整内容请下载原文件。
          </p>
          <template v-for="(block, index) in section?.blocks" :key="index">
            <div v-if="block.rows" class="table-scroll">
              <table>
                <tbody>
                  <tr v-for="(row, r) in block.rows" :key="r">
                    <th v-if="kind === 'xlsx'">
                      {{ block.rowNumbers?.[r] || r + 1 }}
                    </th>
                    <td v-for="(cell, c) in row" :key="c">{{ cell }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <img v-else-if="block.image" :src="block.image" alt="文档图片" />
            <p v-else>{{ block.text || '\u00a0' }}</p>
          </template>
        </main>
      </template>
    </template>
  </div>
</template>
<style scoped>
.preview-page {
  min-height: 100vh;
  background: #f3f5f8;
  color: #233044;
  font:
    14px/1.65 Arial,
    'Microsoft YaHei',
    sans-serif;
}
header {
  display: flex;
  align-items: center;
  gap: 16px;
  height: 58px;
  padding: 0 24px;
  background: white;
  border-bottom: 1px solid #dce1e9;
}
header strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
header span {
  color: #7b8494;
  white-space: nowrap;
}
header button {
  margin-left: auto;
  color: #006be6;
  white-space: nowrap;
  cursor: pointer;
}
.message {
  padding: 100px 24px;
  text-align: center;
}
.pdf {
  border: 0;
  width: 100%;
  height: calc(100vh - 58px);
}
.image {
  padding: 24px;
  text-align: center;
}
.image img {
  max-width: 100%;
  height: auto;
  margin: auto;
}
.text,
.document {
  padding: 32px;
  margin: 20px auto;
  max-width: 1000px;
  background: white;
  border: 1px solid #dce1e9;
}
.text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.document p {
  white-space: pre-wrap;
  margin: 8px 0;
}
.document img {
  max-width: 100%;
  margin: 16px 0;
}
.document h2 {
  font-size: 18px;
  font-weight: 600;
  margin-bottom: 16px;
}
.document.xlsx {
  max-width: none;
  margin: 12px;
  padding: 12px;
}
.table-scroll {
  overflow: auto;
}
table {
  border-collapse: collapse;
  min-width: 100%;
}
td,
th {
  padding: 6px 10px;
  border: 1px solid #dce1e9;
  white-space: pre-wrap;
  min-width: 80px;
  max-width: 500px;
  overflow-wrap: anywhere;
}
th {
  min-width: 35px;
  background: #f3f5f8;
}
.document-toolbar {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 24px;
  color: #657184;
}
.document-toolbar select {
  background: white;
  color: #233044;
  padding: 4px 10px;
  border: 1px solid #dce1e9;
}
.limit {
  color: #a96900;
}
</style>
