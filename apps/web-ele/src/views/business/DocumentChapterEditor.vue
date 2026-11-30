<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElButton, ElInput, ElSelect, ElOption } from 'element-plus';
import type { BusinessFile } from '#/api/business';
import { bt } from '#/locales/business';
import DocumentContent from './DocumentContent.vue';
const value=defineModel<string>({default:''});
const props=defineProps<{label:string;moduleKey?:string;recordId?:string;files?:BusinessFile[]}>();
const preview=ref(false),imageId=ref('');
const images=computed(()=>props.files?.filter(file=>file.id&&/\.(png|jpe?g|webp)$/i.test(file.name))||[]);
function append(text:string){value.value=`${value.value||''}\n\n${text}`.trim();}
function insertImage(id:string){const file=images.value.find(file=>file.id===id);if(file)append(`![${file.name.replace(/[\[\]]/g,'')}] (attachment:${id})`.replace('] (',']('));imageId.value='';}
</script>
<template><div class="chapter-editor"><div class="tools"><ElButton size="small" :disabled="preview" @click="append('## 小节标题')">{{bt('标题')}}</ElButton><ElButton size="small" :disabled="preview" @click="append('- 要点一\n- 要点二')">{{bt('列表')}}</ElButton><ElButton size="small" :disabled="preview" @click="append('| 项目 | 说明 |\n| --- | --- |\n| 内容 | 说明 |')">{{bt('表格')}}</ElButton><ElSelect v-if="images.length" v-model="imageId" size="small" :disabled="preview" :placeholder="bt('插入附件图片')" :aria-label="bt('插入附件图片')" style="width:150px" @change="insertImage"><ElOption v-for="file in images" :key="file.id" :value="file.id!" :label="file.name" /></ElSelect><ElButton size="small" class="preview-toggle" @click="preview=!preview">{{bt(preview?'继续编辑':'预览')}}</ElButton></div><DocumentContent v-if="preview" class="preview" :text="value" :module-key="moduleKey" :record-id="recordId" :files="files" /><ElInput v-else v-model="value" type="textarea" :rows="13" maxlength="10000" show-word-limit :aria-label="label" :placeholder="bt('填写{field}',{field:label})" /></div></template>
<style scoped>.chapter-editor{width:100%}.tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:10px}.tools :deep(.el-button){margin:0}.preview-toggle{margin-left:auto!important}.preview{padding:16px;border:1px solid var(--el-border-color);border-radius:6px;min-height:295px;max-height:48vh;overflow:auto}</style>
