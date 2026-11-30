<script lang="ts" setup>
import { bt, businessLocale } from '#/locales/business';
import type { NotificationItem } from '@vben/layouts';

import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationLoginExpiredModal } from '@vben/common-ui';
import { useWatermark } from '@vben/hooks';
import {
  BasicLayout,
  LockScreen,
  Notification,
  UserDropdown,
} from '@vben/layouts';
import { preferences, usePreferences } from '@vben/preferences';
import { useAccessStore, useUserStore } from '@vben/stores';

import { useAuthStore } from '#/store';
import LoginForm from '#/views/_core/authentication/login.vue';
import AttendanceClock from './attendance-clock.vue';
import AiAssistant from './ai-assistant.vue';
const assistant = ref<InstanceType<typeof AiAssistant>>();
const assistantAdmin = ref(false);
import ChangePassword from './change-password.vue';
const changePassword = ref<InstanceType<typeof ChangePassword>>();
import { requestClient } from '#/api/request';
import TrainingMaterials from '#/views/oa/TrainingMaterials.vue';
import { ElButton, ElDialog, ElNotification, ElTag } from 'element-plus';

const notifications = ref<NotificationItem[]>([]);
const noticeDetail = ref<{ id: string; title: string; message: string; acknowledgementRequired?: boolean; acknowledgedAt?: string; documentEdition?: string; attachments: { id: string; name: string; size: number; mimeType: string }[] }>();
const acknowledging=ref(false);
async function acknowledgeNotice() {
  if(!noticeDetail.value||acknowledging.value)return;
  acknowledging.value=true;
  try {const result=await requestClient.post<{acknowledgedAt:string}>(`/notifications/${encodeURIComponent(noticeDetail.value.id)}/acknowledge`,{});noticeDetail.value.acknowledgedAt=result.acknowledgedAt;}finally{acknowledging.value=false;}
}
const noticeDetailOpen = ref(false);
let notificationTimer: ReturnType<typeof setInterval> | undefined;
let noticesLoaded = false;
let fetchingNotices = false;
async function refreshNotifications() {
  if (fetchingNotices || !accessStore.accessToken || accessStore.loginExpired)
    return;
  fetchingNotices = true;
  const requestToken = accessStore.accessToken;
  try {
    const { items } = await requestClient.get<{ items: Record<string, any>[] }>(
      '/notifications',
    );
    if (requestToken !== accessStore.accessToken) return;
    const known = new Set(notifications.value.map((item) => item.id));
    notifications.value = items.map((item) => ({
      ...item,
      id: item.id,
      title: item.title,
      message: item.endAt ? `${item.message} 截止：${new Date(item.endAt).toLocaleString('zh-CN', { hour12: false })}` : item.message,
      avatar: preferences.app.defaultAvatar,
      date: new Date(item.createdAt).toLocaleString('zh-CN', { hour12: false }),
    }));
    if (noticesLoaded)
      for (const item of notifications.value
        .filter((item) => !item.isRead && !known.has(item.id))
        .slice(0, 3)) {
        ElNotification({
          title: item.title,
          message: item.message,
          type: 'info',
          onClick: () => handleClick(item),
        });
      }
    noticesLoaded = true;
  } catch {
    /* A later poll retries transient failures. */
  } finally {
    fetchingNotices = false;
  }
}
onMounted(() => {
  void refreshNotifications();
  notificationTimer = setInterval(() => void refreshNotifications(), 15_000);
});
onBeforeUnmount(() => clearInterval(notificationTimer));

const router = useRouter();
const userStore = useUserStore();
const authStore = useAuthStore();
const accessStore = useAccessStore();
watch(
  () => accessStore.accessToken,
  () => {
    notifications.value = [];
    noticeDetail.value = undefined;
    noticeDetailOpen.value = false;
    noticesLoaded = false;
    ElNotification.closeAll();
    void refreshNotifications();
  },
);
const { destroyWatermark, updateWatermark } = useWatermark();
const { isDark } = usePreferences();
const showDot = computed(() =>
  notifications.value.some((item) => !item.isRead),
);

const menus = computed(() => [{ handler: () => changePassword.value?.show(), icon: 'lucide:key-round', text: '修改密码' }, ...(assistantAdmin.value ? [{ handler: () => assistant.value?.openSettings(), icon: 'lucide:settings-2', text: 'AI 助手设置' }] : [])]);

const avatar = computed(() => {
  return userStore.userInfo?.avatar ?? preferences.app.defaultAvatar;
});

async function handleLogout() {
  await authStore.logout(false);
}

async function updateNotice(operation: string, id?: number | string) {
  try {
    await requestClient.put('/notifications', { operation, id });
    await refreshNotifications();
  } catch {
    /* Request client displays failures. */
  }
}
const handleNoticeClear = () => updateNotice('clear');
const markRead = (id: number | string) => updateNotice('read', id);
const remove = (id: number | string) => updateNotice('remove', id);
const handleMakeAll = () => updateNotice('read-all');
const viewAll = () => router.push('/oa/my-training-exams');

const handleClick = async (item: NotificationItem) => {
  await markRead(item.id);
  if ((item as NotificationItem & { noticeId?: string }).noticeId) {
    const requestToken = accessStore.accessToken;
    try {
      const detail = await requestClient.get<NonNullable<typeof noticeDetail.value>>('/notifications/' + encodeURIComponent(String(item.id)));
      if (requestToken !== accessStore.accessToken) return;
      noticeDetail.value = detail;
      noticeDetailOpen.value = true;
    } catch { /* Request client reports failures. */ }
    return;
  }
  // 如果通知项有链接，点击时跳转
  if (item.link) {
    navigateTo(item.link, item.query, item.state);
  }
};

function navigateTo(
  link: string,
  query?: Record<string, any>,
  state?: Record<string, any>,
) {
  if (link.startsWith('http://') || link.startsWith('https://')) {
    // 外部链接，在新标签页打开
    window.open(link, '_blank');
  } else {
    // 内部路由链接，支持 query 参数和 state
    router.push({
      path: link,
      query: query || {},
      state,
    });
  }
}

watch(
  () => ({
    enable: preferences.app.watermark,
    content: preferences.app.watermarkContent,
    isDark: isDark.value,
  }),
  async ({ enable, content, isDark: isDarkValue }) => {
    if (enable) {
      const watermarkColor = isDarkValue
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(0, 0, 0, 0.12)';

      await updateWatermark({
        advancedStyle: {
          colorStops: [
            {
              color: watermarkColor,
              offset: 0,
            },
            {
              color: watermarkColor,
              offset: 1,
            },
          ],
          type: 'linear',
        },
        content:
          content ||
          `${userStore.userInfo?.username} - ${userStore.userInfo?.realName}`,
      });
    } else {
      destroyWatermark();
    }
  },
  {
    immediate: true,
  },
);
</script>

<template>
  <BasicLayout
    style="--vben-back-top-bottom: 96px"
    :avatar
    :text="userStore.userInfo?.realName"
    @clear-preferences-and-logout="handleLogout"
    @logout="handleLogout"
  >
    <template #user-dropdown>
      <UserDropdown
        :avatar
        :menus
        :text="userStore.userInfo?.realName"
        :description="userStore.userInfo?.username || ''"
        @clear-preferences-and-logout="handleLogout"
        @logout="handleLogout"
      />
    </template>
    <template #notification>
      <Notification
        :dot="showDot"
        :notifications="notifications"
        @clear="handleNoticeClear"
        @read="(item) => item.id && markRead(item.id)"
        @remove="(item) => item.id && remove(item.id)"
        @make-all="handleMakeAll"
        @on-click="handleClick"
        @view-all="viewAll"
      />
    </template>
    <template #header-right>
      <ChangePassword ref="changePassword" />
      <AttendanceClock />
    </template>
    <template #extra>
      <AuthenticationLoginExpiredModal
        v-model:open="accessStore.loginExpired"
        :avatar
      >
        <LoginForm />
      </AuthenticationLoginExpiredModal>
    </template>
    <template #lock-screen>
      <LockScreen :avatar @to-login="handleLogout" />
    </template>
  </BasicLayout>
  <AiAssistant ref="assistant" @admin-access="assistantAdmin = $event" />
  <ElDialog v-model="noticeDetailOpen" :title="noticeDetail?.title || bt('通知详情')" width="min(760px, 94vw)" top="6vh" destroy-on-close>
    <div v-if="noticeDetail" style="max-height: 65vh; overflow: auto">
      <p style="white-space: pre-wrap; overflow-wrap: anywhere; margin-bottom: 16px">{{ noticeDetail.message }}</p>
      <p v-if="noticeDetail.documentEdition" style="margin-bottom:12px"><ElTag>{{ bt('制度版本') }} {{ noticeDetail.documentEdition }}</ElTag></p>
      <TrainingMaterials v-if="noticeDetail.attachments.length" :key="noticeDetail.id" :initial="noticeDetail.attachments" :editable="false" :busy="false" :title="bt('通知附件')" :download-base="'/notifications/' + encodeURIComponent(noticeDetail.id) + '/attachments'" />
    </div>
    <template #footer><ElTag v-if="noticeDetail?.acknowledgedAt" type="success">{{ bt('已签收') }} · {{ new Date(noticeDetail.acknowledgedAt).toLocaleString(businessLocale) }}</ElTag><ElButton v-else-if="noticeDetail?.acknowledgementRequired" type="primary" :loading="acknowledging" @click="acknowledgeNotice">{{ bt('我已阅读并确认签收') }}</ElButton><ElButton @click="noticeDetailOpen=false">{{ bt('关闭') }}</ElButton></template>
  </ElDialog>
</template>
