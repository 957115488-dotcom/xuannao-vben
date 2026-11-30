<script setup lang="ts">
import { isNavigationFailure, useRoute, useRouter } from 'vue-router';
import { ElButton } from 'element-plus';
import { customerReturn } from './customer-navigation';
const route = useRoute(), router = useRouter();
async function goBack() {
  customerReturn.pending = true;
  if (isNavigationFailure(await router.push(customerReturn.from))) customerReturn.pending = false;
}
</script>
<template>
  <ElButton v-if="customerReturn.from && route.path === customerReturn.target" @click="goBack">返回{{ customerReturn.label || '客户' }}</ElButton>
</template>
