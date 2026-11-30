<script setup lang="ts">
import { watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
const route = useRoute(),
  router = useRouter();
watch(
  () => route.fullPath,
  () => {
    if (route.path === '/oa/payroll')
      void router.replace({
        path: route.query.slipId ? '/oa/my-payslips' : '/oa/payroll-batches',
        query: route.query,
      });
  },
  { immediate: true },
);
</script>
<template><div /></template>
