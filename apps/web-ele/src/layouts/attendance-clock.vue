<script setup lang='ts'>
import { bt } from '#/locales/business';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ElButton, ElMessage } from 'element-plus';

import type { OaContext } from '#/api/oa';
import { oaApi } from '#/api/oa';
import { showOffWorkDialog } from '#/views/oa/attendance-clock';

const context = ref<OaContext>();
const saving = ref(false);
const todayRecord = computed(() => context.value?.todayRecord ?? null);
const openSession = computed(
  () => !!todayRecord.value?.checkIn && !todayRecord.value?.checkOut,
);
const showCheckIn = computed(
  () => !!context.value?.canCheckIn && !openSession.value,
);
const showCheckOut = computed(
  () => !!context.value?.canCheckOut && openSession.value,
);

async function loadContext() {
  try {
    context.value = await oaApi.context();
  } catch {
    context.value = undefined;
  }
}

async function clock(action: 'in' | 'out') {
  saving.value = true;
  try {
    const result = await oaApi.clock(action);
    if (action === 'out') await showOffWorkDialog(result.todayWorkedMs);
    else ElMessage.success(bt('签到成功'));
    await loadContext();
    window.dispatchEvent(new CustomEvent('oa:clock'));
  } catch {
    // The request client displays the error.
  } finally {
    saving.value = false;
  }
}

function handleCheckIn() {
  void clock('in');
}

function handleCheckOut() {
  void clock('out');
}

function handleClockChange() {
  void loadContext();
}

onMounted(() => {
  void loadContext();
  window.addEventListener('oa:clock', handleClockChange);
  window.addEventListener('focus', handleClockChange);
});
onBeforeUnmount(() => {
  window.removeEventListener('oa:clock', handleClockChange);
  window.removeEventListener('focus', handleClockChange);
});
</script>

<template>
  <div v-if='showCheckIn || showCheckOut' class='attendance-clock'>
    <ElButton
      v-if='showCheckOut'
      size='small'
      :loading='saving'
      @click='handleCheckOut'
    >
      {{ bt('签退') }}
    </ElButton>
    <ElButton
      v-else-if='showCheckIn'
      size='small'
      type='primary'
      :loading='saving'
      @click='handleCheckIn'
    >
      {{ bt('签到') }}
    </ElButton>
  </div>
</template>

<style scoped>
.attendance-clock {
  align-items: center;
  display: flex;
  margin-right: 0.25rem;
}
</style>
