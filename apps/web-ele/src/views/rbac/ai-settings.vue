<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';

import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTag,
} from 'element-plus';

import { requestClient } from '#/api/request';

import {
  AI_PROVIDERS,
  findAiProvider,
  normalizeAiBaseUrl,
} from './ai-providers';
import RbacPage from './RbacPage.vue';

interface Settings {
  enabled: boolean;
  baseUrl: string;
  model: string;
  hasKey: boolean;
}
const allowed = ref(false);
const loading = ref(false);
const saving = ref(false);
const testing = ref(false);
const error = ref('');
const testResult = ref('');
const saved = ref<Settings>();
const form = reactive({
  enabled: false,
  baseUrl: '',
  model: '',
  apiKey: '',
  clearKey: false,
});
const providerId = ref('custom');
const provider = computed(() =>
  AI_PROVIDERS.find((item) => item.id === providerId.value),
);
const modelOptions = computed(() => [
  ...new Set([
    ...(provider.value?.models || []),
    ...(form.model ? [form.model] : []),
  ]),
]);
const keyWillChange = computed(
  () =>
    saved.value?.hasKey &&
    normalizeAiBaseUrl(form.baseUrl) !==
      normalizeAiBaseUrl(saved.value.baseUrl),
);
function selectProvider(id: string) {
  providerId.value = id;
  const selected = provider.value;
  if (!selected) return;
  const endpoint = selected.endpoints[0];
  if (!endpoint) return;
  if (normalizeAiBaseUrl(form.baseUrl) !== endpoint.url) {
    form.apiKey = '';
    form.clearKey = false;
    form.model = '';
  }
  form.baseUrl = endpoint.url;
}
function selectEndpoint(url: string) {
  if (normalizeAiBaseUrl(form.baseUrl) !== url) form.apiKey = '';
  form.baseUrl = url;
  form.clearKey = false;
}
function editBaseUrl() {
  // An edited destination must not receive a key typed for the previous one.
  form.apiKey = '';
  providerId.value = findAiProvider(form.baseUrl)?.id || 'custom';
}
watch(
  () => [form.baseUrl, form.model, form.enabled, form.apiKey, form.clearKey],
  () => {
    testResult.value = '';
  },
);
const busy = computed(() => loading.value || saving.value || testing.value);
const dirty = computed(
  () =>
    !saved.value ||
    form.enabled !== saved.value.enabled ||
    form.baseUrl !== saved.value.baseUrl ||
    form.model !== saved.value.model ||
    !!form.apiKey ||
    form.clearKey,
);
const options = { timeout: 40_000, assistantConversation: true };
function failureMessage(error_: unknown, fallback: string) {
  const response = (
    error_ as { response?: { status?: number; data?: { message?: string } } }
  ).response;
  if (response?.status === 404)
    return '当前后端尚未加载 AI 配置接口，请重启后端服务后刷新。';
  return response?.data?.message || fallback;
}
async function load() {
  if (loading.value) return;
  loading.value = true;
  error.value = '';
  testResult.value = '';
  try {
    const value = await requestClient.get<Settings>(
      '/assistant/config',
      options,
    );
    saved.value = value;
    providerId.value = findAiProvider(value.baseUrl)?.id || 'custom';
    allowed.value = true;
    Object.assign(form, {
      enabled: value.enabled,
      baseUrl: value.baseUrl,
      model: value.model,
      apiKey: '',
      clearKey: false,
    });
    return true;
  } catch (error_) {
    allowed.value = false;
    error.value = failureMessage(error_, '配置读取失败，请刷新重试。');
  } finally {
    loading.value = false;
  }
}
async function save() {
  if (busy.value || !allowed.value) return;
  if (form.enabled && (!form.baseUrl.trim() || !form.model.trim())) {
    error.value = '启用前请填写接口基础地址和模型名。';
    return;
  }
  saving.value = true;
  error.value = '';
  testResult.value = '';
  try {
    await requestClient.put('/assistant/config', { ...form }, options);
    form.apiKey = '';
    const reloaded = await load();
    window.dispatchEvent(new Event('xuannao:assistant-config-changed'));
    if (reloaded) {
      ElMessage.success(
        saved.value?.enabled
          ? '配置已保存，AI 助手已启用'
          : '配置已保存，AI 助手已停用',
      );
    }
  } catch (error_) {
    error.value = failureMessage(error_, '配置保存失败，请重试。');
  } finally {
    saving.value = false;
  }
}
async function saveAndEnable() {
  if (busy.value || !allowed.value) return;
  form.enabled = true;
  await save();
}
async function testConnection() {
  if (busy.value || dirty.value || !saved.value?.enabled) return;
  testing.value = true;
  error.value = '';
  testResult.value = '';
  try {
    await requestClient.post(
      '/assistant/message',
      {
        message: '请介绍你当前支持的功能；不要生成客户草稿或执行任何保存操作。',
      },
      options,
    );
    testResult.value =
      '连接成功，模型已返回有效响应。所有登录用户可使用右下角 AI 助手。';
  } catch (error_) {
    error.value = failureMessage(
      error_,
      '模型连接失败，请核对地址、模型名和密钥。',
    );
  } finally {
    testing.value = false;
  }
}
onMounted(load);
</script>

<template>
  <RbacPage
    title="AI 接口配置"
    description="管理员统一配置，保存后对所有登录用户即时生效。"
    show-description
    :loading="loading"
    :error="error"
    @refresh="!busy && load()"
  >
    <div v-if="allowed" v-loading="loading" class="ai-settings">
      <div class="settings-summary">
        <ElTag :type="saved?.enabled ? 'success' : 'info'">
          {{ saved?.enabled ? '全员可用' : '已停用' }}
        </ElTag>
        <p>
          所有用户共用此模型服务，无需分别配置密钥。查询和录入仍遵循各自的业务权限。
        </p>
      </div>
      <ElForm label-position="top" :disabled="busy" @submit.prevent="save">
        <ElFormItem label="启用 AI 助手">
          <ElSwitch
            v-model="form.enabled"
            aria-label="启用 AI 助手"
            active-text="允许所有登录用户使用"
          />
        </ElFormItem>
        <ElFormItem label="模型厂商">
          <ElSelect
            :model-value="providerId"
            aria-label="模型厂商"
            filterable
            @change="selectProvider"
          >
            <ElOption
              v-for="item in AI_PROVIDERS"
              :key="item.id"
              :label="item.name"
              :value="item.id"
            />
            <ElOption label="自定义（OpenAI 兼容）" value="custom" />
          </ElSelect>
          <p class="field-help">
            选择厂商自动填写地址；未保存前不会影响正在使用的服务。
          </p>
          <p v-if="provider" class="field-help">
            {{ provider.note }}
            <a
              :href="provider.docsUrl"
              target="_blank"
              rel="noopener noreferrer"
              >官方接入文档 ↗</a
            >
          </p>
        </ElFormItem>
        <ElFormItem
          v-if="provider && provider.endpoints.length > 1"
          label="服务地域"
        >
          <ElSelect
            :model-value="normalizeAiBaseUrl(form.baseUrl)"
            aria-label="服务地域"
            @change="selectEndpoint"
          >
            <ElOption
              v-for="endpoint in provider.endpoints"
              :key="endpoint.url"
              :label="endpoint.label"
              :value="endpoint.url"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="接口基础地址" :required="form.enabled">
          <ElInput
            v-model="form.baseUrl"
            aria-label="接口基础地址"
            placeholder="https://服务地址/v1"
            maxlength="400"
            @input="editBaseUrl"
          />
          <p class="field-help">
            填写兼容 OpenAI 的基础地址，通常以 /v1 结尾，不包含
            /chat/completions。
          </p>
        </ElFormItem>
        <ElFormItem label="模型名" :required="form.enabled">
          <ElSelect
            v-model="form.model"
            aria-label="模型名"
            placeholder="选择模型，或输入模型 ID 后按回车"
            filterable
            allow-create
            default-first-option
            clearable
            :reserve-keyword="false"
          >
            <ElOption
              v-for="model in modelOptions"
              :key="model"
              :label="model"
              :value="model"
            />
          </ElSelect>
          <p class="field-help">
            支持搜索和手动输入；预置模型是否可用以账号和地域为准，保存后请测试连接。
          </p>
          <p v-if="provider" class="field-help">
            {{ provider.modelHint }}。
            <a
              :href="provider.modelDocsUrl || provider.docsUrl"
              target="_blank"
              rel="noopener noreferrer"
              >查看模型文档 ↗</a
            >
          </p>
        </ElFormItem>
        <ElFormItem label="API 密钥">
          <ElInput
            v-model="form.apiKey"
            aria-label="API 密钥"
            type="password"
            autocomplete="new-password"
            maxlength="4096"
            :placeholder="
              saved?.hasKey
                ? '已配置，留空保留；更换地址时请重新填写'
                : '请输入密钥；本地无鉴权模型可留空'
            "
          />
          <p v-if="keyWillChange" class="field-help">
            接口地址已变更，保存时不会沿用原密钥，请填写新地址对应的密钥。
          </p>
          <p class="field-help">
            密钥仅保存在服务端，不会发送给其他用户或提交到代码仓库。
          </p>
        </ElFormItem>
        <ElFormItem v-if="saved?.hasKey" label="清除已保存的密钥">
          <ElSwitch v-model="form.clearKey" aria-label="清除已保存的密钥" />
        </ElFormItem>
        <div class="settings-actions">
          <ElButton
            v-if="!form.enabled"
            type="primary"
            :loading="saving"
            @click="saveAndEnable"
          >
            保存并启用
          </ElButton>
          <ElButton
            :type="form.enabled ? 'primary' : 'default'"
            native-type="submit"
            :loading="saving"
          >
            {{
              form.enabled
                ? '保存配置'
                : saved?.enabled
                  ? '保存并停用'
                  : '仅保存（保持停用）'
            }}
          </ElButton>
          <ElButton
            :loading="testing"
            :disabled="dirty || !saved?.enabled"
            @click="testConnection"
          >
            测试已保存配置
          </ElButton>
          <span v-if="!saved?.enabled" class="field-help"
            >当前 AI 助手已停用，启用并保存后才能对话和测试连接。</span
          >
          <span v-else-if="dirty" class="field-help">保存后可测试连接</span>
        </div>
      </ElForm>
      <ElAlert
        v-if="testResult"
        :title="testResult"
        type="success"
        :closable="false"
      />
    </div>
  </RbacPage>
</template>

<style scoped>
.ai-settings {
  max-width: 720px;
}

.settings-summary {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 24px;
}

.settings-summary p {
  line-height: 1.7;
  color: var(--el-text-color-secondary);
}

.field-help {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.field-help a {
  color: var(--el-color-primary);
  white-space: nowrap;
}

.settings-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin: 24px 0;
}
</style>
