<script setup lang="ts">
import { computed } from 'vue';
import type { BusinessFile } from '#/api/business';
import { documentBlocks } from './document-blocks';
import DesignFilePreview from './DesignFilePreview.vue';
const props=defineProps<{text?:string;moduleKey?:string;recordId?:string;files?:BusinessFile[]}>();
const blocks=computed(()=>documentBlocks(props.text==='***'?'已脱敏':props.text||'暂未填写'));
const attachment=(id?:string)=>props.files?.find(file=>file.id===id);
</script>
<template><div class="document-content"><template v-for="(block,index) in blocks" :key="index"><component v-if="block.kind==='heading'" :is="`h${(block.level||1)+2}`">{{block.text}}</component><ul v-else-if="block.kind==='list'"><li v-for="(item,i) in block.items" :key="i">{{item}}</li></ul><div v-else-if="block.kind==='table'" class="table-scroll"><table><tbody><tr v-for="(row,i) in block.rows" :key="i"><component v-for="(cell,j) in row" :key="j" :is="i===0?'th':'td'">{{cell}}</component></tr></tbody></table></div><figure v-else-if="block.kind==='image'"><DesignFilePreview v-if="moduleKey&&recordId&&attachment(block.fileId)" :module-key="moduleKey" :record-id="recordId" :file="attachment(block.fileId)!" /><span v-else>图片附件不可用</span><figcaption>{{block.text}}</figcaption></figure><p v-else>{{block.text}}</p></template></div></template>
<style scoped>.document-content{font-size:14px;line-height:1.85;color:var(--el-text-color-primary);overflow-wrap:anywhere}.document-content p{margin:0 0 8px;white-space:pre-wrap}.document-content h3,.document-content h4,.document-content h5{font-weight:600;margin:16px 0 8px}.document-content ul{list-style:disc;padding-left:22px;margin:8px 0}.table-scroll{overflow:auto;margin:12px 0}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid var(--el-border-color);padding:8px 12px;min-width:100px;white-space:pre-wrap;text-align:left}th{background:var(--el-fill-color-light)}figure{margin:16px 0}figcaption{font-size:12px;text-align:center;color:var(--el-text-color-secondary)}</style>
