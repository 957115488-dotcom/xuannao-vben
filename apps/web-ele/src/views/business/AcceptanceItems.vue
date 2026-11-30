<script setup lang="ts">
import { ElButton, ElInput, ElOption, ElSelect } from 'element-plus';
interface Item {name:string;criteria:string;result:string;rectification:string}
const model = defineModel<Item[]>({default:()=>[]});
</script>
<template>
  <div class="acceptance-items">
    <fieldset v-for="(item,index) in model" :key="index">
      <legend>验收事项 {{ index + 1 }}</legend>
      <label>交付事项<ElInput v-model="item.name" :maxlength="200" /></label>
      <label>验收标准<ElInput v-model="item.criteria" type="textarea" :maxlength="2000" /></label>
      <label>验收结果<ElSelect v-model="item.result"><ElOption v-for="value in ['待验收','通过','不通过']" :key="value" :label="value" :value="value" /></ElSelect></label>
      <label>整改要求（不通过时必填）<ElInput v-model="item.rectification" type="textarea" :maxlength="2000" /></label>
      <ElButton type="danger" link @click="model = model.filter((_,i)=>i!==index)">移除此项</ElButton>
    </fieldset>
    <ElButton :disabled="model.length>=100" @click="model = [...model,{name:'',criteria:'',result:'待验收',rectification:''}]">添加验收事项</ElButton>
  </div>
</template>
<style scoped>.acceptance-items{width:100%}fieldset{border:1px solid var(--el-border-color);padding:12px;margin-bottom:12px;display:grid;gap:10px}label{display:grid;gap:5px}</style>
