<script setup lang="ts">
import type { CustomerDraft } from './assistant-conversation';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { useRouter } from 'vue-router';

import { useAccessStore } from '@vben/stores';

import { ElDialog, ElInput } from 'element-plus';

import { requestClient } from '#/api/request';

import {
  conversationCommand,
  describeCustomer,
} from './assistant-conversation';

interface Status {
  ready: boolean;
  contextVersion: string;
}
interface RecordLink {
  id: string;
  name: string;
  path: string;
}
interface OperationItem {
  index: number;
  operationId: string;
  label: string;
  dataset: string;
  operation: string;
  recordId: string;
  changes: { field: string; value: unknown }[];
  secretFields: string[];
}
interface LoginCredential {
  username: string;
  password: string;
}
interface Result {
  credentials?: LoginCredential[];
  action:
    | 'data'
    | 'draft'
    | 'help'
    | 'operations'
    | 'receipt'
    | 'reply'
    | 'research'
    | 'search';
  planId?: string;
  operations?: OperationItem[];
  autoExecute?: boolean;
  message: string;
  customer?: CustomerDraft;
  items?: RecordLink[];
  queryContext?: string;
  saveRequested?: boolean;
  requiresClarification?: boolean;
  sources?: { title: string; url: string }[];
}
interface Message {
  credentials?: LoginCredential[];
  id: string;
  role: 'assistant' | 'user';
  text: string;
  links?: RecordLink[];
  confirmation?: string;
  operationPlan?: string;
  operations?: OperationItem[];
  sources?: { title: string; url: string }[];
}
const access = useAccessStore();
const router = useRouter();
const open = ref(false);
const saving = ref(false);
const sending = ref(false);
const longWait = ref(false);
let waitHintTimer: ReturnType<typeof setTimeout> | undefined;
watch(sending, (value) => {
  clearTimeout(waitHintTimer);
  longWait.value = false;
  if (value)
    waitHintTimer = setTimeout(() => {
      longWait.value = true;
    }, 15_000);
});
const input = ref('');
const statusProblem = ref('');
const draft = ref<CustomerDraft>();
const status = ref<Status>();
const contextVersion = ref('');
const canConfirm = ref(false);
const requestId = ref('');
const operationPlan = ref('');
const executionPending = ref(false);
const operationSecrets = ref<Record<string, { password: string }>>({});
const pendingPayload = ref<{ requestId: string; customer: CustomerDraft }>();
const messages = ref<Message[]>([]);
const history = ref<{ role: 'assistant' | 'user'; content: string }[]>([]);
function rememberTurn(user: string, assistant: string) {
  history.value.push(
    { role: 'user', content: user },
    { role: 'assistant', content: assistant },
  );
  while (
    history.value.length > 16 ||
    history.value.reduce((size, item) => size + item.content.length, 0) > 24_000
  )
    history.value.splice(0, 2);
}
const messageList = ref<HTMLElement>();
const composer = ref<InstanceType<typeof ElInput>>();
const busy = computed(() => sending.value || saving.value);
const chatRequest = { timeout: 75_000, assistantConversation: true };
const modelRequest = { ...chatRequest, timeout: 240_000 };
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

watch(
  () => access.accessToken,
  () => {
    generation++;
    messages.value = [];
    history.value = [];
    draft.value = undefined;
    requestId.value = '';
    operationPlan.value = '';
    executionPending.value = false;
    operationSecrets.value = {};
    canConfirm.value = false;
    pendingPayload.value = undefined;
    input.value = '';
    status.value = undefined;
    contextVersion.value = '';
    open.value = false;
    statusProblem.value = '';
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
    if (contextVersion.value && contextVersion.value !== value.contextVersion) {
      history.value = [];
      messages.value = [];
      draft.value = undefined;
      canConfirm.value = false;
      if (!executionPending.value) {
        operationPlan.value = '';
        operationSecrets.value = {};
      }
      // Preserve the idempotency key if a previous save is still unconfirmed.
      if (!pendingPayload.value) requestId.value = '';
      append(
        'assistant',
        '账号信息或权限已更新，旧对话上下文已清除。现在按你的最新权限继续服务。',
      );
    }
    contextVersion.value = value.contextVersion;
    status.value = value;
    statusProblem.value = '';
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
function launchStatusRefresh() {
  void refreshStatus();
}
function launchFromPage() {
  void start();
}
onMounted(() => {
  window.addEventListener('xuannao:assistant-open', launchFromPage);
  window.addEventListener(
    'xuannao:assistant-config-changed',
    launchStatusRefresh,
  );
});
onBeforeUnmount(() => {
  clearTimeout(waitHintTimer);
  generation++;
  window.removeEventListener('xuannao:assistant-open', launchFromPage);
  window.removeEventListener(
    'xuannao:assistant-config-changed',
    launchStatusRefresh,
  );
});
async function onOpened() {
  await nextTick();
  composer.value?.focus();
  void scrollToLatest();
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
    (customer.contactPhone ||
      customer.contactPosition ||
      customer.contactEmail ||
      customer.contactRole)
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
    append('assistant', `${customer.name}${result.message}。`, {
      links: result.path
        ? [{ id: result.id, name: '查看客户', path: result.path }]
        : undefined,
    });
    rememberTurn(
      '确认保存当前客户草稿',
      `平台保存结果：${customer.name}${result.message}。当前草稿已清空。`,
    );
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
function displayValue(value: unknown): string {
  if (value === '' || value === null) return '（清空）';
  if (value === 'mine') return '我的客户';
  if (value === 'pool') return '公海客户';
  if (Array.isArray(value))
    return value.length
      ? value.map((item) => displayValue(item)).join('\n')
      : '（清空列表）';
  if (typeof value === 'object' && value) {
    const labels: Record<string, string> = {
      name: '名称',
      phone: '电话',
      email: '邮箱',
      position: '职务',
      role: '角色',
      quantity: '数量',
      price: '单价',
      amount: '金额',
      date: '日期',
    };
    return Object.entries(value)
      .filter(([, item]) => item !== '' && item !== null)
      .map(([key, item]) => (labels[key] || key) + '：' + displayValue(item))
      .join('；');
  }
  return String(value);
}
async function executeOperations(cancel = false) {
  if (!operationPlan.value) return;
  const current = generation;
  saving.value = true;
  executionPending.value = true;
  try {
    const result = await requestClient.post<Result>(
      '/assistant/operations',
      {
        planId: operationPlan.value,
        confirm: !cancel,
        cancel,
        ...(cancel ? {} : { secrets: operationSecrets.value }),
      },
      { ...chatRequest, timeout: 240_000 },
    );
    if (current !== generation) return;
    append('assistant', result.message, {
      links: result.items,
      credentials: result.credentials,
    });
    rememberTurn(
      cancel ? '取消当前操作清单' : '执行当前操作清单',
      result.message,
    );
    operationPlan.value = '';
    executionPending.value = false;
    operationSecrets.value = {};
    window.dispatchEvent(new CustomEvent('xuannao:assistant-record-saved'));
  } catch (error) {
    if (current !== generation) return;
    const statusCode = (error as { response?: { status?: number } }).response
      ?.status;
    const detail = (error as { response?: { data?: { message?: string } } })
      .response?.data?.message;
    const stillRunning = statusCode === 409 && detail?.includes('仍在执行');
    if (statusCode && statusCode < 500 && !stillRunning) {
      executionPending.value = false;
      if (statusCode === 404 || statusCode === 409) {
        operationPlan.value = '';
        operationSecrets.value = {};
      }
    }
    append(
      'assistant',
      detail ||
        '尚未收到操作结果。请点击确认执行查询同一份清单的结果，不会重复执行已完成项。',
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
  if (
    executionPending.value &&
    operationPlan.value &&
    !['retry', 'save'].includes(command) &&
    !/^(确认执行|执行|确认)$/.test(message)
  ) {
    append(
      'assistant',
      '上一份操作结果尚未核对。请先回复“重试”查询同一清单的结果，避免重复执行。',
    );
    input.value = message;
    return;
  }
  if (
    operationPlan.value &&
    (command === 'save' ||
      command === 'retry' ||
      command === 'cancel' ||
      /^(确认执行|执行|确认)$/.test(message))
  ) {
    await executeOperations(command === 'cancel');
    return;
  }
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
  if ((command === 'save' || command === 'retry') && draft.value) {
    await saveCustomer();
    return;
  }
  if (command === 'cancel' && draft.value) {
    draft.value = undefined;
    requestId.value = '';
    canConfirm.value = false;
    append('assistant', '好的，这份草稿已取消，没有保存。');
    rememberTurn(message, '当前客户草稿已取消，没有保存。');
    return;
  }
  sending.value = true;
  try {
    await refreshStatus();
    if (current !== generation) return;
    if (
      messages.value.at(-1)?.role !== 'user' ||
      messages.value.at(-1)?.text !== message
    )
      append('user', message);
    if (!status.value?.ready) {
      append(
        'assistant',
        statusProblem.value ||
          'AI 助手当前已停用。请管理员进入“系统管理 → AI 接口配置”，点击“保存并启用”。你的输入已保留。',
      );
      input.value = message;
      return;
    }
    const previousConfirmation = canConfirm.value;
    canConfirm.value = false;
    const response = await requestClient.post<Result>(
      '/assistant/message',
      {
        message,
        contextVersion: status.value.contextVersion,
        history: history.value,
        ...(operationPlan.value ? { planId: operationPlan.value } : {}),
        ...(draft.value ? { draft: draft.value } : {}),
      },
      modelRequest,
    );
    if (current !== generation) return;
    if (
      response.action === 'operations' &&
      response.planId &&
      response.operations
    ) {
      if (operationPlan.value)
        await requestClient.post(
          '/assistant/operations',
          { planId: operationPlan.value, cancel: true },
          chatRequest,
        );
      operationPlan.value = response.planId;
      operationSecrets.value = Object.fromEntries(
        response.operations
          .filter((item) => item.secretFields.includes('password'))
          .map((item) => [item.operationId, { password: '' }]),
      );
      draft.value = undefined;
      canConfirm.value = false;
      append('assistant', response.message, {
        operationPlan: response.planId,
        operations: response.operations,
      });
      rememberTurn(message, response.message);
      if (response.autoExecute) await executeOperations();
    } else if (
      (response.action === 'draft' || response.action === 'research') &&
      response.customer
    ) {
      draft.value = response.customer;
      requestId.value = crypto.randomUUID();
      canConfirm.value = !response.requiresClarification;
      const complete =
        !response.requiresClarification &&
        !!draft.value.name?.trim() &&
        (!!draft.value.contactName?.trim() ||
          !(
            draft.value.contactPhone ||
            draft.value.contactPosition ||
            draft.value.contactEmail ||
            draft.value.contactRole
          ));
      const draftMessage = response.requiresClarification
        ? describeCustomer(
            draft.value,
            false,
            `${response.message}\n你已提供的资料已保留，暂未保存。`,
          )
        : `${response.action === 'research' ? `${response.message}\n\n` : ''}${describeCustomer(draft.value, response.saveRequested && complete)}`;
      append('assistant', draftMessage, {
        confirmation:
          complete && !response.saveRequested ? requestId.value : undefined,
        sources: response.sources,
      });
      rememberTurn(message, draftMessage);
      if (response.saveRequested && complete) await saveCustomer();
    } else {
      canConfirm.value = previousConfirmation;
      append('assistant', response.message, {
        links: response.items,
        sources: response.sources,
      });
      rememberTurn(
        message,
        response.action === 'data'
          ? response.queryContext ||
              '平台查询结果已展示。后续涉及业务数据必须重新查询，不能引用上次数据。'
          : response.message,
      );
    }
  } catch (error_) {
    if (current !== generation) return;
    const response = (
      error_ as { response?: { status?: number; data?: { message?: string } } }
    ).response;
    if (response?.status === 409) await refreshStatus();
    if (current !== generation) return;
    append(
      'assistant',
      response?.data?.message ||
        '暂时连接不上助手服务，你的输入已保留，请稍后重试。',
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
      <strong class="assistant-heading">玄脑 AI</strong>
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
            <div v-if="message.credentials?.length">
              <p>
                已创建员工登录账号。请妥善交付初始密码，聊天关闭后请勿依赖此处保管。
              </p>
              <label
                v-for="credential in message.credentials"
                :key="credential.username"
              >
                {{ credential.username }} 初始密码（不会发送给模型）
                <ElInput
                  :model-value="credential.password"
                  type="password"
                  show-password
                  readonly
                  autocomplete="off"
                  aria-label="员工初始密码"
                />
              </label>
            </div>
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
            <div v-if="message.sources?.length" class="assistant-links">
              <a
                v-for="(source, index) in message.sources"
                :key="`${source.url}-${index}`"
                :href="source.url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-primary"
                >公开资料来源 {{ index + 1 }}：{{ source.title }}</a>
            </div>
            <div
              v-if="message.operations?.length"
              class="assistant-operation-details"
            >
              <details
                v-for="item in message.operations"
                :key="item.operationId"
                :open="
                  item.secretFields.length > 0 &&
                  message.operationPlan === operationPlan
                "
              >
                <summary>
                  {{ item.index }}. {{ item.operation }}{{ item.dataset }}：{{
                    item.label
                  }}
                </summary>
                <dl>
                  <template v-for="change in item.changes" :key="change.field">
                    <dt>{{ change.field }}</dt>
                    <dd>{{ displayValue(change.value) }}</dd>
                  </template>
                </dl>
                <label
                  v-if="
                    item.secretFields.includes('password') &&
                    operationSecrets[item.operationId] &&
                    message.operationPlan === operationPlan
                  "
                >
                  新账号初始密码（仅提交服务端，不发送给模型）
                  <ElInput
                    v-model="operationSecrets[item.operationId]!.password"
                    type="password"
                    show-password
                    autocomplete="new-password"
                    aria-label="新账号初始密码"
                  />
                </label>
              </details>
              <div
                v-if="message.operationPlan === operationPlan"
                class="assistant-operation-actions"
              >
                <button
                  class="assistant-confirm"
                  type="button"
                  :disabled="busy"
                  @click="executeOperations()"
                >
                  确认执行
                </button>
                <button
                  class="assistant-confirm"
                  type="button"
                  :disabled="busy"
                  @click="executeOperations(true)"
                >
                  取消操作
                </button>
              </div>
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
            {{
              saving
                ? '正在保存…'
                : longWait
                  ? '模型仍在处理，请稍候…'
                  : '正在回复…'
            }}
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

<style scoped>
.assistant-operation-details {
  margin-top: 12px;
  font-size: 13px;
}

.assistant-operation-details details {
  padding: 8px 0;
  border-top: 1px solid var(--el-border-color);
}

.assistant-operation-details dt {
  margin-top: 6px;
  font-weight: 600;
}

.assistant-operation-details dd {
  margin: 2px 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.assistant-operation-actions {
  display: flex;
  gap: 8px;
}
</style>
