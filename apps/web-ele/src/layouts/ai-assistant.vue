<script setup lang="ts">
import {
  computed,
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
  ElTag,
} from 'element-plus';

import { requestClient } from '#/api/request';

type Draft = Record<string, string>;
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
interface Result {
  action: 'draft' | 'help' | 'search';
  message: string;
  customer?: Draft;
  writable?: string[];
  items?: {
    id: string;
    name: string;
    region?: string;
    industry?: string;
    path: string;
  }[];
}
const labels: Record<string, string> = {
  name: '客户名称',
  industry: '行业',
  region: '地区',
  customerSource: '客户来源',
  phone: '企业电话',
  email: '企业邮箱',
  contactName: '联系人姓名',
  contactPhone: '联系人电话',
  contactPosition: '联系人职务',
  notes: '需求与备注',
};
const access = useAccessStore();
const router = useRouter();
const configuring = ref(false);
const loading = ref(false);
const open = ref(false);
const saving = ref(false);
const sending = ref(false);
const error = ref('');
const input = ref('');
const showSettings = ref(false);
const status = ref<Status>();
const messages = ref<{ role: string; text: string }[]>([]);
const result = ref<Result>();
const draft = ref<Draft>();
const requestId = ref('');
const saved = ref<{ id: string; path: null | string; message: string }>();
const config = reactive({
  enabled: false,
  baseUrl: '',
  model: '',
  apiKey: '',
  clearKey: false,
});
const pendingPayload = ref<{ requestId: string; customer: Draft }>();
const busy = computed(() => sending.value || saving.value || configuring.value);
const canField = (key: string) =>
  status.value?.writable.includes(key.startsWith('contact') ? 'contacts' : key);
const allowedFields = computed(() =>
  Object.entries(labels).filter(([key]) => canField(key)),
);
let generation = 0;
function clearConversation() {
  generation++;
  messages.value = [];
  result.value = undefined;
  draft.value = undefined;
  saved.value = undefined;
  pendingPayload.value = undefined;
  input.value = '';
  error.value = '';
  requestId.value = '';
}
watch(
  () => access.accessToken,
  () => {
    clearConversation();
    status.value = undefined;
    open.value = false;
    config.apiKey = '';
  },
);
async function refreshStatus() {
  const current = generation;
  loading.value = true;
  try {
    const value = await requestClient.get<Status>('/assistant/status');
    if (current !== generation) return;
    status.value = value;
    if (value.config)
      Object.assign(config, value.config, { apiKey: '', clearKey: false });
  } catch {
    if (current === generation)
      error.value = '助手状态读取失败，请重新打开后重试。';
  } finally {
    loading.value = false;
  }
}
async function start() {
  open.value = true;
  await refreshStatus();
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
async function configure() {
  configuring.value = true;
  error.value = '';
  try {
    await requestClient.put('/assistant/config', {
      enabled: config.enabled,
      baseUrl: config.baseUrl,
      model: config.model,
      apiKey: config.apiKey,
      clearKey: config.clearKey,
    });
    config.apiKey = '';
    await refreshStatus();
    ElMessage.success('模型配置已保存');
    showSettings.value = false;
  } catch {
    error.value = '配置未保存，请检查接口地址和模型名。';
  } finally {
    configuring.value = false;
  }
}
async function send() {
  if (
    busy.value ||
    !input.value.trim() ||
    !status.value?.ready ||
    pendingPayload.value
  )
    return;
  const current = generation;
  const message = input.value.trim();
  sending.value = true;
  error.value = '';
  messages.value.push({ role: '你', text: message });
  input.value = '';
  try {
    const response = await requestClient.post<Result>(
      '/assistant/message',
      {
        message,
        ...(draft.value && !saved.value ? { draft: draft.value } : {}),
      },
      { timeout: 40_000 },
    );
    if (current !== generation) return;
    result.value = response;
    messages.value.push({ role: '助手', text: response.message });
    if (response.action === 'draft' && response.customer) {
      draft.value = response.customer;
      requestId.value = crypto.randomUUID();
      saved.value = undefined;
      if (response.writable && status.value)
        status.value.writable = response.writable;
    }
    if (messages.value.length > 20)
      messages.value.splice(0, messages.value.length - 20);
  } catch {
    if (current === generation) {
      error.value = '本次处理未完成，客户数据未自动保存。可以重新发送。';
      input.value = message;
    }
  } finally {
    sending.value = false;
  }
}
async function save() {
  if (busy.value || !draft.value || saved.value) return;
  if (!draft.value.name?.trim()) {
    ElMessage.warning('请补充客户名称');
    return;
  }
  if (
    !draft.value.contactName?.trim() &&
    (draft.value.contactPhone || draft.value.contactPosition)
  ) {
    ElMessage.warning('请补充联系人姓名');
    return;
  }
  const current = generation;
  // Keep the exact request across uncertain network outcomes; retries cannot create duplicates.
  pendingPayload.value ||= {
    requestId: requestId.value,
    customer: { ...draft.value },
  };
  saving.value = true;
  error.value = '';
  try {
    const response = await requestClient.post<{
      id: string;
      path: null | string;
      message: string;
    }>('/assistant/customers', pendingPayload.value);
    if (current !== generation) return;
    saved.value = response;
    pendingPayload.value = undefined;
    window.dispatchEvent(new Event('xuannao:customer-created'));
  } catch (error_) {
    if (current !== generation) return;
    const code = (error_ as { response?: { status?: number } }).response
      ?.status;
    if (code && code >= 400 && code < 500) {
      pendingPayload.value = undefined;
      error.value = '保存被拒绝，请根据提示修正资料或核对已有客户。';
    } else
      error.value =
        '尚未确认保存结果。请点击“核对并重试”，使用原提交标识核对，避免重复录入。';
  } finally {
    saving.value = false;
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
    width="min(460px, calc(100vw - 32px))"
    top="0"
    append-to-body
    :modal="false"
    :modal-penetrable="true"
    :lock-scroll="false"
    :close-on-click-modal="false"
  >
    <div class="assistant-panel" v-loading="loading">
      <div class="assistant-toolbar">
        <ElTag :type="status?.ready ? 'success' : 'info'">
          {{ status?.ready ? '客户助手' : '尚未启用' }}
        </ElTag>
        <ElButton
          v-if="status?.admin"
          link
          @click="showSettings = !showSettings"
        >
          模型配置
        </ElButton>
        <ElButton
          link
          :disabled="busy || !!pendingPayload"
          @click="clearConversation"
        >
          开始新对话
        </ElButton>
      </div>
      <ElForm
        v-if="showSettings && status?.admin"
        label-position="top"
        class="assistant-card"
        @submit.prevent="configure"
      >
        <ElAlert
          title="配置作用于本部署。发送的描述与当前草稿将交给所配置的模型服务处理。"
          type="info"
          :closable="false"
        />
        <ElFormItem label="启用 AI 助手">
          <ElSwitch v-model="config.enabled" aria-label="启用 AI 助手" />
        </ElFormItem>
        <ElFormItem label="接口基础地址">
          <ElInput
            v-model="config.baseUrl"
            aria-label="接口基础地址"
            placeholder="https://服务地址/v1"
          />
        </ElFormItem>
        <ElFormItem label="模型名">
          <ElInput
            v-model="config.model"
            aria-label="模型名"
            placeholder="服务商提供的模型 ID"
          />
        </ElFormItem>
        <ElFormItem label="API 密钥">
          <ElInput
            v-model="config.apiKey"
            aria-label="API 密钥"
            type="password"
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
        <ElButton
          type="primary"
          native-type="submit"
          :loading="configuring"
          :disabled="sending || saving"
        >
          保存配置
        </ElButton>
      </ElForm>
      <ElAlert
        v-if="!status?.ready && !loading"
        title="请由管理员打开“模型配置”，填写兼容 OpenAI 的接口地址、模型名及密钥。"
        type="info"
        :closable="false"
      />
      <p class="assistant-intro">
        描述一家客户，或告诉我想查找哪家客户。我会整理资料供你核对，保存后进入公海。仅发送必要的客户信息。
      </p>
      <div class="assistant-conversation" aria-live="polite">
        <div
          v-for="(message, index) in messages"
          :key="index"
          class="assistant-message"
        >
          <strong>{{ message.role }}</strong>
          <p>{{ message.text }}</p>
        </div>
        <p v-if="sending">正在理解你的需求…</p>
      </div>
      <ElAlert v-if="error" :title="error" type="error" :closable="false" />
      <div v-if="result?.action === 'search'" class="assistant-results">
        <div
          v-for="(item, index) in result.items"
          :key="item.id"
          class="assistant-card"
        >
          <ElButton link type="primary" @click="viewRecord(item.path)">
            {{ index + 1 }}. {{ item.name }}
          </ElButton>
          <p>{{ [item.region, item.industry].filter(Boolean).join(' · ') }}</p>
        </div>
      </div>
      <ElForm
        v-if="draft"
        label-position="top"
        class="assistant-card"
        @submit.prevent="save"
      >
        <div class="assistant-toolbar">
          <strong>客户信息</strong><ElTag :type="saved ? 'success' : 'warning'">
            {{ saved ? '已保存至公海' : '待核对，未保存' }}
          </ElTag>
        </div>
        <ElFormItem
          v-for="[key, label] in allowedFields"
          :key="key"
          :label="label"
          :required="key === 'name'"
        >
          <ElInput
            v-model="draft[key]"
            :aria-label="label"
            :type="key === 'notes' ? 'textarea' : 'text'"
            :maxlength="key === 'notes' ? 2000 : 200"
            :disabled="!!saved || !!pendingPayload || busy"
          />
        </ElFormItem>
        <template v-if="saved">
          <ElAlert :title="saved.message" type="success" :closable="false" />
          <ElButton
            v-if="saved.path"
            link
            type="primary"
            @click="viewRecord(saved.path)"
          >
            查看客户
          </ElButton>
          <ElButton :disabled="busy" @click="clearConversation">
            继续录入下一家
          </ElButton>
        </template>
        <ElButton
          v-else
          type="primary"
          native-type="submit"
          :loading="saving"
          :disabled="
            sending || configuring || !status?.writable.includes('name')
          "
        >
          {{ pendingPayload ? '核对并重试' : '保存到公海' }}
        </ElButton>
      </ElForm>
      <ElForm class="assistant-composer" @submit.prevent="send">
        <ElInput
          v-model="input"
          type="textarea"
          :rows="3"
          maxlength="4000"
          show-word-limit
          aria-label="给 AI 助手的消息"
          placeholder="描述客户名称、地区、联系人及需求，也可以继续补充草稿…"
          :disabled="!status?.ready || busy || !!pendingPayload"
        />
        <ElButton
          type="primary"
          native-type="submit"
          :loading="sending"
          :disabled="
            !status?.ready || busy || !input.trim() || !!pendingPayload
          "
        >
          发送
        </ElButton>
      </ElForm>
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
  transition: background-color 160ms ease;
}

.assistant-orb:hover {
  background: #4053cb;
}

.assistant-orb:focus-visible {
  outline: 3px solid var(--el-color-primary);
  outline-offset: 4px;
}

.assistant-orb:active {
  background: #3546b3;
}

:global(.assistant-chat-dialog.el-dialog) {
  position: fixed;
  right: max(24px, env(safe-area-inset-right));
  bottom: max(24px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  height: min(680px, calc(100dvh - 48px));
  margin: 0;
  border: 1px solid var(--el-border-color);
  border-radius: 16px;
}

:global(.assistant-chat-dialog .el-dialog__body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.assistant-composer {
  position: sticky;
  bottom: 0;
  z-index: 1;
  display: grid;
  flex-shrink: 0;
  gap: 10px;
  padding-top: 12px;
  margin-top: auto;
  background: var(--el-bg-color);
}

@media (max-width: 640px) {
  :global(.assistant-chat-dialog.el-dialog) {
    right: max(16px, env(safe-area-inset-right));
    bottom: max(16px, env(safe-area-inset-bottom));
    height: min(640px, calc(100dvh - 32px));
  }

  .assistant-orb {
    right: max(16px, env(safe-area-inset-right));
    bottom: max(16px, env(safe-area-inset-bottom));
    width: 54px;
    height: 54px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .assistant-orb {
    transition: none;
  }
}

.assistant-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 100%;
}

.assistant-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}

.assistant-intro {
  line-height: 1.7;
  color: var(--el-text-color-secondary);
}

.assistant-card {
  padding: 16px;
  border: 1px solid var(--el-border-color);
  border-radius: 10px;
}

.assistant-message {
  padding: 12px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.assistant-message p {
  margin-top: 6px;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.assistant-results {
  display: grid;
  gap: 8px;
}


.assistant-card .assistant-toolbar {
  margin-bottom: 16px;
}
</style>
