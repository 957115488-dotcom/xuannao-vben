<script setup lang="ts">
import type { CustomerDraft } from './assistant-conversation';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';
import { useRouter } from 'vue-router';

import { useAccessStore } from '@vben/stores';

import {
  ElAlert,
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElSwitch,
} from 'element-plus';

import { requestClient } from '#/api/request';

import {
  conversationCommand,
  describeCustomer,
} from './assistant-conversation';

interface Status {
  ready: boolean;
  admin: boolean;
  writable: string[];
  config?: {
    enabled: boolean;
    baseUrl: string;
    model: string;
    hasKey: boolean;
  };
}
interface RecordLink {
  id: string;
  name: string;
  path: string;
}
interface Result {
  action: 'draft' | 'help' | 'search';
  message: string;
  customer?: CustomerDraft;
  items?: RecordLink[];
}
interface Message {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  links?: RecordLink[];
  confirmation?: string;
}
const access = useAccessStore();
const router = useRouter();
const configuring = ref(false);
const open = ref(false);
const saving = ref(false);
const sending = ref(false);
const showSettings = ref(false);
const input = ref('');
const settingsError = ref('');
const statusProblem = ref('');
const draft = ref<CustomerDraft>();
const status = ref<Status>();
const canConfirm = ref(false);
const requestId = ref('');
const pendingPayload = ref<{ requestId: string; customer: CustomerDraft }>();
const messages = ref<Message[]>([]);
const messageList = ref<HTMLElement>();
const composer = ref<InstanceType<typeof ElInput>>();
const busy = computed(() => sending.value || saving.value || configuring.value);
const config = reactive({
  enabled: false,
  baseUrl: '',
  model: '',
  apiKey: '',
  clearKey: false,
});
const chatRequest = { timeout: 40_000, assistantConversation: true };
let generation = 0;
async function scrollToLatest() {
  await nextTick();
  messageList.value?.scrollTo({ top: messageList.value.scrollHeight });
}
function append(
  role: Message['role'],
  text: string,
  extra: Partial<Message> = {},
) {
  messages.value.push({ id: crypto.randomUUID(), role, text, ...extra });
  if (messages.value.length > 40)
    messages.value.splice(0, messages.value.length - 40);
  void scrollToLatest();
}
function clearConversation() {
  if (busy.value || pendingPayload.value) return;
  generation++;
  messages.value = [];
  draft.value = undefined;
  requestId.value = '';
  canConfirm.value = false;
  input.value = '';
  void nextTick(() => composer.value?.focus());
}
watch(
  () => access.accessToken,
  () => {
    generation++;
    messages.value = [];
    draft.value = undefined;
    requestId.value = '';
    canConfirm.value = false;
    pendingPayload.value = undefined;
    input.value = '';
    status.value = undefined;
    open.value = false;
    showSettings.value = false;
    config.apiKey = '';
    statusProblem.value = '';
    settingsError.value = '';
  },
);
async function refreshStatus() {
  const current = generation;
  try {
    const value = await requestClient.get<Status>(
      '/assistant/status',
      chatRequest,
    );
    if (current !== generation) return;
    status.value = value;
    statusProblem.value = '';
    if (value.config)
      Object.assign(config, value.config, { apiKey: '', clearKey: false });
  } catch {
    if (current === generation) {
      status.value = undefined;
      statusProblem.value =
        '暂时连接不上助手服务。你的输入已保留，请稍后重试。';
    }
  }
}
async function start() {
  open.value = true;
  void refreshStatus();
}
function launchFromPage() {
  void start();
}
onMounted(() =>
  window.addEventListener('xuannao:assistant-open', launchFromPage),
);
onBeforeUnmount(() => {
  generation++;
  window.removeEventListener('xuannao:assistant-open', launchFromPage);
});
async function onOpened() {
  await nextTick();
  composer.value?.focus();
  void scrollToLatest();
}
async function configure() {
  configuring.value = true;
  settingsError.value = '';
  const current = generation;
  try {
    await requestClient.put(
      '/assistant/config',
      {
        enabled: config.enabled,
        baseUrl: config.baseUrl,
        model: config.model,
        apiKey: config.apiKey,
        clearKey: config.clearKey,
      },
      chatRequest,
    );
    if (current !== generation) return;
    config.apiKey = '';
    await refreshStatus();
    showSettings.value = false;
    ElMessage.success('助手设置已保存');
  } catch {
    if (current === generation)
      settingsError.value = '配置未保存，请检查接口地址、模型名和密钥。';
  } finally {
    configuring.value = false;
  }
}
async function saveCustomer() {
  const customer = pendingPayload.value?.customer || draft.value;
  if (!customer) {
    append('assistant', '还没有待保存的客户。先告诉我客户情况吧。');
    return;
  }
  if (!customer.name?.trim()) {
    append('assistant', '这家客户叫什么名字？补充后我再帮你保存。');
    return;
  }
  if (
    !customer.contactName?.trim() &&
    (customer.contactPhone || customer.contactPosition)
  ) {
    append('assistant', '联系人怎么称呼？补充姓名后就可以保存了。');
    return;
  }
  if (!canConfirm.value && !pendingPayload.value) {
    append('assistant', '请先补充或核对客户资料，我整理好后再请你确认。');
    return;
  }
  const current = generation;
  pendingPayload.value ||= {
    requestId: requestId.value,
    customer: { ...customer },
  };
  saving.value = true;
  try {
    const result = await requestClient.post<{
      id: string;
      path: null | string;
      message: string;
    }>('/assistant/customers', pendingPayload.value, chatRequest);
    if (current !== generation) return;
    append('assistant', `${customer.name}已录入公海，等待销售人员领取。`, {
      links: result.path
        ? [{ id: result.id, name: '查看客户', path: result.path }]
        : undefined,
    });
    pendingPayload.value = undefined;
    draft.value = undefined;
    canConfirm.value = false;
    requestId.value = '';
    window.dispatchEvent(new Event('xuannao:customer-created'));
  } catch (error_) {
    if (current !== generation) return;
    const response = (
      error_ as { response?: { status?: number; data?: { message?: string } } }
    ).response;
    if (response?.status && response.status >= 400 && response.status < 500) {
      pendingPayload.value = undefined;
      append(
        'assistant',
        response.data?.message ||
          '这次没有保存成功，请核对资料和录入权限后再试。',
      );
    } else
      append(
        'assistant',
        '还没收到保存结果。回复“重试”，我会核对同一次提交，不会重复录入。',
      );
  } finally {
    saving.value = false;
  }
}
async function send(text?: string) {
  if (busy.value) return;
  const message = (text ?? input.value).trim();
  if (!message) return;
  const current = generation;
  const command = conversationCommand(message);
  append('user', message);
  input.value = '';
  if (pendingPayload.value) {
    if (command === 'save' || command === 'retry') await saveCustomer();
    else {
      append(
        'assistant',
        '上次保存的结果还需要核对。先回复“重试”，确认结果后再继续。',
      );
      input.value = message;
    }
    return;
  }
  if (command === 'save' || command === 'retry') {
    await saveCustomer();
    return;
  }
  if (command === 'cancel' && draft.value) {
    draft.value = undefined;
    requestId.value = '';
    canConfirm.value = false;
    append('assistant', '好的，这份草稿已取消，没有保存。');
    return;
  }
  sending.value = true;
  try {
    if (!status.value?.ready) await refreshStatus();
    if (current !== generation) return;
    if (!status.value?.ready) {
      append(
        'assistant',
        statusProblem.value ||
          '助手暂时还没准备好，请联系管理员完成设置。你的输入已保留。',
      );
      input.value = message;
      return;
    }
    canConfirm.value = false;
    const response = await requestClient.post<Result>(
      '/assistant/message',
      { message, ...(draft.value ? { draft: draft.value } : {}) },
      chatRequest,
    );
    if (current !== generation) return;
    if (response.action === 'draft' && response.customer) {
      draft.value = response.customer;
      requestId.value = crypto.randomUUID();
      canConfirm.value = true;
      const complete =
        !!draft.value.name?.trim() &&
        (!!draft.value.contactName?.trim() ||
          !(draft.value.contactPhone || draft.value.contactPosition));
      append('assistant', describeCustomer(draft.value), {
        confirmation: complete ? requestId.value : undefined,
      });
    } else append('assistant', response.message, { links: response.items });
  } catch (error_) {
    if (current !== generation) return;
    const response = (
      error_ as { response?: { status?: number; data?: { message?: string } } }
    ).response;
    append(
      'assistant',
      response?.status === 403
        ? response.data?.message || '当前账号没有执行这个操作的权限。'
        : '这次没能处理完成，没有自动保存客户。你的输入已保留，可以再试一次。',
    );
    input.value = message;
  } finally {
    sending.value = false;
    void scrollToLatest();
  }
}
function keydown(event: Event | KeyboardEvent) {
  if (!(event instanceof KeyboardEvent)) return;
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    void send();
  }
}
function viewRecord(path: string) {
  open.value = false;
  void router.push(path);
}
</script>

<template>
  <Teleport to="body">
    <button
      v-show="!open && !access.loginExpired"
      class="assistant-orb"
      type="button"
      aria-label="打开 AI 助手"
      aria-haspopup="dialog"
      :aria-expanded="open"
      title="AI 助手"
      @click="start"
    >
      <span aria-hidden="true">AI</span>
    </button>
  </Teleport>
  <ElDialog
    v-model="open"
    class="assistant-chat-dialog"
    title="玄脑 AI 助手"
    width="min(420px, calc(100vw - 32px))"
    top="0"
    append-to-body
    :modal="false"
    :modal-penetrable="true"
    :lock-scroll="false"
    :close-on-click-modal="false"
    @opened="onOpened"
  >
    <template #header>
      <div class="assistant-heading">
        <strong>玄脑 AI</strong>
        <div class="assistant-heading-actions">
          <button
            class="assistant-icon-button"
            type="button"
            title="开始新对话"
            aria-label="开始新对话"
            :disabled="busy || !!pendingPayload"
            @click="clearConversation"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <button
            v-if="status?.admin"
            class="assistant-icon-button"
            type="button"
            title="助手设置"
            aria-label="助手设置"
            :disabled="busy"
            @click="showSettings = true"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16M4 17h16M8 4v6M16 14v6" />
            </svg>
          </button>
        </div>
      </div>
    </template>
    <div class="assistant-chat">
      <div
        ref="messageList"
        class="assistant-messages"
        role="log"
        aria-label="对话消息"
        aria-live="polite"
      >
        <div class="assistant-row">
          <div class="assistant-bubble">你好，想让我帮你做什么？</div>
        </div>
        <div
          v-for="message in messages"
          :key="message.id"
          class="assistant-row"
          :class="{ 'is-user': message.role === 'user' }"
        >
          <div class="assistant-bubble">
            <p>{{ message.text }}</p>
            <div v-if="message.links?.length" class="assistant-links">
              <button
                v-for="(link, index) in message.links"
                :key="link.id"
                type="button"
                @click="viewRecord(link.path)"
              >
                {{ message.links.length > 1 ? `${index + 1}. ` : ''
                }}{{ link.name }}
              </button>
            </div>
            <button
              v-if="
                message.confirmation &&
                message.confirmation === requestId &&
                canConfirm &&
                !pendingPayload
              "
              class="assistant-confirm"
              type="button"
              :disabled="busy"
              @click="send('确认保存')"
            >
              确认保存
            </button>
          </div>
        </div>
        <div v-if="sending || saving" class="assistant-row">
          <div class="assistant-bubble assistant-thinking">
            {{ saving ? '正在保存…' : '正在回复…' }}
          </div>
        </div>
      </div>
      <form class="assistant-composer" @submit.prevent="send()">
        <ElInput
          ref="composer"
          v-model="input"
          type="textarea"
          :autosize="{ minRows: 1, maxRows: 4 }"
          maxlength="4000"
          aria-label="给 AI 助手的消息"
          placeholder="说说你想做什么…"
          @keydown="keydown"
        />
        <button
          class="assistant-send"
          type="submit"
          aria-label="发送"
          title="发送"
          :disabled="busy || !input.trim()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 19V5m-6 6 6-6 6 6" />
          </svg>
        </button>
      </form>
    </div>
  </ElDialog>
  <ElDialog
    v-model="showSettings"
    title="助手设置"
    width="min(480px, calc(100vw - 32px))"
    append-to-body
    :close-on-click-modal="false"
  >
    <ElForm
      v-if="status?.admin"
      label-position="top"
      @submit.prevent="configure"
    >
      <ElFormItem label="启用助手">
        <ElSwitch v-model="config.enabled" aria-label="启用助手" />
      </ElFormItem>
      <ElFormItem label="接口基础地址">
        <ElInput
          v-model="config.baseUrl"
          aria-label="接口基础地址"
          placeholder="https://服务地址/v1"
        />
      </ElFormItem>
      <ElFormItem label="模型名">
        <ElInput v-model="config.model" aria-label="模型名" />
      </ElFormItem>
      <ElFormItem label="API 密钥">
        <ElInput
          v-model="config.apiKey"
          type="password"
          aria-label="API 密钥"
          autocomplete="new-password"
          :placeholder="
            status.config?.hasKey
              ? '已配置；留空保留，更换地址需重新填写'
              : '本地无鉴权模型可留空'
          "
        />
      </ElFormItem>
      <ElFormItem label="清除原密钥">
        <ElSwitch v-model="config.clearKey" aria-label="清除原密钥" />
      </ElFormItem>
      <ElAlert
        v-if="settingsError"
        :title="settingsError"
        type="error"
        :closable="false"
      />
      <ElButton type="primary" native-type="submit" :loading="configuring">
        保存设置
      </ElButton>
    </ElForm>
  </ElDialog>
</template>

<style scoped>
.assistant-orb {
  position: fixed;
  right: max(24px, env(safe-area-inset-right));
  bottom: max(24px, env(safe-area-inset-bottom));
  z-index: 1900;
  display: grid;
  place-items: center;
  width: 60px;
  height: 60px;
  padding: 0;
  font-size: 18px;
  font-weight: 700;
  line-height: 1;
  color: #fff;
  letter-spacing: 1px;
  cursor: pointer;
  background: #4f64e8;
  border: 0;
  border-radius: 50%;
  box-shadow: none;
}

.assistant-orb:hover {
  background: #4053cb;
}

.assistant-orb:focus-visible,
.assistant-icon-button:focus-visible,
.assistant-send:focus-visible,
.assistant-confirm:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 3px;
}

:global(.assistant-chat-dialog.el-dialog) {
  position: fixed;
  right: max(24px, env(safe-area-inset-right));
  bottom: max(24px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  height: min(560px, calc(100dvh - 48px));
  padding: 0;
  margin: 0;
  overflow: hidden;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 16px;
}

:global(.assistant-chat-dialog .el-dialog__header) {
  padding: 16px 48px 14px 20px;
  margin: 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

:global(.assistant-chat-dialog .el-dialog__headerbtn) {
  top: 10px;
  right: 10px;
  width: 32px;
  height: 32px;
}

:global(.assistant-chat-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  padding: 0;
  overflow: hidden;
}

.assistant-heading {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  font-size: 16px;
}

.assistant-heading-actions {
  display: flex;
  gap: 4px;
}

.assistant-icon-button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 4px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 6px;
}

.assistant-icon-button:hover {
  background: var(--el-fill-color-light);
}

.assistant-icon-button svg,
.assistant-send svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.assistant-chat {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.assistant-messages {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  padding: 20px 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.assistant-row {
  display: flex;
  justify-content: flex-start;
}

.assistant-row.is-user {
  justify-content: flex-end;
}

.assistant-bubble {
  max-width: 92%;
  padding: 11px 14px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--el-text-color-primary);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  background: var(--el-fill-color-light);
  border-radius: 4px 14px 14px;
}

.is-user .assistant-bubble {
  color: #fff;
  background: #4f64e8;
  border-radius: 14px 4px 14px 14px;
}

.assistant-thinking {
  color: var(--el-text-color-secondary);
}

.assistant-links {
  display: grid;
  gap: 6px;
  margin-top: 10px;
}

.assistant-links button {
  padding: 0;
  color: var(--el-color-primary);
  text-align: left;
  cursor: pointer;
  background: none;
  border: 0;
}

.assistant-confirm {
  padding: 5px 12px;
  margin-top: 12px;
  color: var(--el-color-primary);
  cursor: pointer;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 16px;
}

.assistant-composer {
  display: flex;
  flex-shrink: 0;
  gap: 10px;
  align-items: flex-end;
  padding: 14px 16px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.assistant-composer :deep(.el-textarea__inner) {
  min-height: 38px;
  padding: 9px 12px;
  resize: none;
  background: var(--el-fill-color-light);
  border-radius: 12px;
  box-shadow: none;
}

.assistant-send {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 36px;
  height: 36px;
  margin-bottom: 1px;
  color: #fff;
  cursor: pointer;
  background: #4f64e8;
  border: 0;
  border-radius: 50%;
}

.assistant-send:disabled,
.assistant-icon-button:disabled,
.assistant-confirm:disabled {
  cursor: default;
  opacity: 0.45;
}

@media (max-width: 640px) {
  :global(.assistant-chat-dialog.el-dialog) {
    right: max(16px, env(safe-area-inset-right));
    bottom: max(16px, env(safe-area-inset-bottom));
    height: min(560px, calc(100dvh - 32px));
  }

  .assistant-orb {
    right: max(16px, env(safe-area-inset-right));
    bottom: max(16px, env(safe-area-inset-bottom));
    width: 54px;
    height: 54px;
  }
}
</style>
