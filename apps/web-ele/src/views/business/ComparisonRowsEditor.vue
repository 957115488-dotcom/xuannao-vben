<script setup lang="ts">
import { computed } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { actionIcons } from '#/components/people-office/icons';
export interface ComparisonItem {dimension:string;ours:string;theirs:string;ourEvidence:string;theirEvidence:string}
const model=defineModel<ComparisonItem[]>();
const props=defineProps<{disabled?:boolean}>();
const rows=computed(()=>Array.isArray(model.value)?model.value:[]);
function update(index:number,key:keyof ComparisonItem,value:string){model.value=rows.value.map((row,i)=>i===index?{...row,[key]:value}:row);}
function add(){model.value=[...rows.value,{dimension:'',ours:'',theirs:'',ourEvidence:'',theirEvidence:''}];}
</script>
<template>
  <div class="comparison-editor">
    <div class="editor-scroll"><table aria-label="编辑双方逐项对比"><thead><tr><th>序号</th><th>对比维度</th><th>我们的产品</th><th>竞品</th><th>操作</th></tr></thead><tbody>
      <tr v-for="(row,index) in rows" :key="index"><td>{{index+1}}</td>
        <td><ElInput :model-value="row.dimension" :disabled="disabled" maxlength="80" :aria-label="`第${index+1}项对比维度`" placeholder="如核心功能" @update:model-value="update(index,'dimension',$event)" /></td>
        <td><ElInput :model-value="row.ours" :disabled="disabled" type="textarea" :rows="2" maxlength="2000" :aria-label="`第${index+1}项我们的表现`" placeholder="填写实际表现，未知请写待核实" @update:model-value="update(index,'ours',$event)" /><ElInput :model-value="row.ourEvidence" :disabled="disabled" maxlength="2000" :aria-label="`第${index+1}项我们的依据`" placeholder="依据 / 来源（选填）" @update:model-value="update(index,'ourEvidence',$event)" /></td>
        <td><ElInput :model-value="row.theirs" :disabled="disabled" type="textarea" :rows="2" maxlength="2000" :aria-label="`第${index+1}项竞品表现`" placeholder="填写实际表现，未知请写待核实" @update:model-value="update(index,'theirs',$event)" /><ElInput :model-value="row.theirEvidence" :disabled="disabled" maxlength="2000" :aria-label="`第${index+1}项竞品依据`" placeholder="依据 / 来源（选填）" @update:model-value="update(index,'theirEvidence',$event)" /></td>
        <td><ElButton :disabled="disabled" link type="danger" :aria-label="`删除第${index+1}项对比`" @click="model=rows.filter((_,i)=>i!==index)">删除</ElButton></td>
      </tr>
    </tbody></table></div>
    <ElButton :disabled="disabled||rows.length>=30" :icon="actionIcons.add" @click="add">增加对比维度</ElButton>
  </div>
</template>
<style scoped>
.comparison-editor{width:100%}.editor-scroll{overflow:auto;margin-bottom:10px}.comparison-editor table{width:100%;min-width:680px;border-collapse:collapse;font-size:12px}.comparison-editor th{white-space:nowrap;background:var(--el-fill-color-light);text-align:left;padding:9px;font-weight:500}.comparison-editor td{padding:9px;border:1px solid var(--el-border-color-lighter);vertical-align:top}.comparison-editor th:first-child{width:42px}.comparison-editor th:nth-child(2){width:140px}.comparison-editor th:last-child{width:65px}.comparison-editor td :deep(.el-input){margin-top:6px}.comparison-editor td:nth-child(2) :deep(.el-input){margin:0}
</style>
