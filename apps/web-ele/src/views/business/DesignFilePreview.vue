<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ElButton } from 'element-plus';
import { businessApi, type BusinessFile } from '#/api/business';
import { fileBlob, openFilePreview } from '#/components/file-preview/open';
import { bt } from '#/locales/business';
const props=defineProps<{moduleKey:string;recordId:string;file:BusinessFile}>();
const url=ref(''),busy=ref(false),error=ref('');let ticket=0;
const isImage=computed(()=>/\.(png|jpe?g|webp)$/i.test(props.file.name));
const isPdf=computed(()=>/\.pdf$/i.test(props.file.name));
function release(){if(url.value)URL.revokeObjectURL(url.value);url.value='';}
async function load(){const current=++ticket;release();error.value='';if(!props.file.id||(!isImage.value&&!isPdf.value)){busy.value=false;return;}busy.value=true;try{const data=await businessApi.file(props.moduleKey,props.recordId,props.file.id);if(current!==ticket)return;const ext=props.file.name.split('.').pop()!.toLowerCase();const types:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',pdf:'application/pdf'};url.value=URL.createObjectURL(new Blob([fileBlob(data)],{type:types[ext]}));}catch{if(current===ticket)error.value='预览读取失败，请重试';}finally{if(current===ticket)busy.value=false;}}
watch(()=>[props.moduleKey,props.recordId,props.file.id],()=>void load(),{immediate:true});
onBeforeUnmount(()=>{ticket++;release();});
</script>
<template><div class="design-file" v-loading="busy"><div v-if="error" role="alert">{{bt(error)}} <ElButton link type="primary" @click="load">{{bt('重试')}}</ElButton></div><img v-else-if="url&&isImage" :src="url" :alt="file.name" /><iframe v-else-if="url&&isPdf" :src="url" :title="file.name" /><ElButton v-else-if="!busy&&file.id" @click="openFilePreview(file.name,async()=>fileBlob(await businessApi.file(moduleKey,recordId,file.id!)))">{{bt('打开附件预览')}}</ElButton></div></template>
<style scoped>.design-file{min-height:90px;text-align:center;overflow:auto}.design-file img{display:block;max-width:100%;height:auto;margin:auto}.design-file iframe{width:100%;height:58vh;border:0}.design-file>div{padding:28px;font-size:13px;color:var(--el-text-color-secondary)}</style>
