export interface AiProvider {
  id: string;
  name: string;
  endpoints: { label: string; url: string }[];
  docsUrl: string;
  note: string;
  modelHint: string;
  models: string[];
  modelDocsUrl?: string;
}

// Official documentation checked on 2026-11-30. These are connection presets,
// not a guarantee that every model or account supports the assistant's tools.
export const AI_PROVIDERS: AiProvider[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    endpoints: [
      { label: '严格工具调用（Beta）', url: 'https://api.deepseek.com/beta' },
    ],
    docsUrl: 'https://api-docs.deepseek.com/zh-cn/guides/tool_calls/',
    note: '助手使用严格工具调用，预设为官方 Beta 地址。请使用 API 平台密钥。',
    modelHint: '填写已开通的 DeepSeek 模型 ID',
    models: ['deepseek-flash', 'deepseek-v4-pro'],
  },
  {
    id: 'aliyun',
    name: '阿里云百炼 / 通义千问',
    endpoints: [
      {
        label: '北京',
        url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      },
      {
        label: '新加坡',
        url: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
      },
      {
        label: '美国（弗吉尼亚）',
        url: 'https://dashscope-us.aliyuncs.com/compatible-mode/v1',
      },
      {
        label: '中国香港',
        url: 'https://cn-hongkong.dashscope.aliyuncs.com/compatible-mode/v1',
      },
    ],
    docsUrl: 'https://help.aliyun.com/zh/model-studio/base-url',
    note: '地域与 API Key 必须对应。预设为按量付费共享地址，也可填写控制台提供的业务空间专属地址；不要使用 Coding Plan 地址。',
    modelHint: '填写该地域已开通、支持工具调用的模型 ID',
    models: ['qwen-plus', 'qwen4-max'],
    modelDocsUrl:
      'https://help.aliyun.com/zh/model-studio/qwen-function-calling',
  },
  {
    id: 'moonshot',
    name: '月之暗面 / Kimi',
    endpoints: [{ label: '中国站', url: 'https://api.moonshot.cn/v1' }],
    docsUrl: 'https://platform.kimi.com/docs/get-api-key',
    note: '使用 Kimi API 开放平台的 API Key，填写平台实际开放的模型 ID。',
    modelHint: '填写 Kimi API 模型 ID',
    models: ['kimi-k3.1-pro', 'kimi-k3.1-pro-highspeed'],
  },
  {
    id: 'zhipu',
    models: ['glm-5.3', 'glm-5.3-flash'],
    name: '智谱 / GLM',
    endpoints: [
      { label: '中国站通用 API', url: 'https://open.bigmodel.cn/api/paas/v4' },
    ],
    docsUrl: 'https://docs.bigmodel.cn/cn/guide/develop/openai/introduction',
    note: '使用智谱开放平台通用 API Key；模型需支持工具调用。',
    modelHint: '填写智谱控制台已开通的 GLM 模型 ID',
  },
  {
    id: 'volcengine',
    models: ['doubao-seed-2-1-pro-260915'],
    name: '火山方舟 / 豆包',
    endpoints: [
      {
        label: '北京数据面 API',
        url: 'https://ark.cn-beijing.volces.com/api/v3',
      },
    ],
    docsUrl:
      'https://docs.volcengine.com/docs/ark/base-url-and-authentication?lang=zh',
    note: '使用方舟 API Key；不要填写管控面地址或 Coding Plan 地址。自定义推理接入点需要填写 Endpoint ID。',
    modelHint: '填写已开通的 Model ID 或 ep- 开头的推理接入点 ID',
  },
  {
    id: 'tencent',
    models: ['hunyuan-turbos-latest'],
    name: '腾讯混元',
    endpoints: [
      {
        label: 'OpenAI 兼容 API',
        url: 'https://api.hunyuan.cloud.tencent.com/v1',
      },
    ],
    docsUrl: 'https://cloud.tencent.com/document/product/1729/111007',
    note: '旧平台正在迁移至 TokenHub；新开通服务请以控制台提供的地址、API Key 和模型为准。',
    modelHint: '填写支持工具调用的混元模型 ID',
  },
  {
    id: 'baidu',
    modelDocsUrl: 'https://cloud.baidu.com/doc/qianfan-docs/s/7m95lyy43',
    models: ['ernie-5.5-flash-preview', 'ernie-5.1'],
    name: '百度千帆 / 文心',
    endpoints: [{ label: '千帆 V2', url: 'https://qianfan.baidubce.com/v2' }],
    docsUrl: 'https://cloud.baidu.com/doc/qianfan-docs/s/Fm9l6ocai',
    note: '使用千帆通用 API Key，并在控制台开通所选模型。',
    modelHint: '填写千帆模型详情中的 model 值',
  },
  {
    id: 'siliconflow',
    models: ['Pro/zai-org/GLM-5.1', 'Pro/moonshotai/Kimi-K2.6'],
    name: '硅基流动',
    endpoints: [{ label: '中国站', url: 'https://api.siliconflow.cn/v1' }],
    docsUrl:
      'https://docs.siliconflow.cn/docs/usercases/use-siliconcloud-in-openmanus',
    note: '使用中国站 API Key；复制完整模型 ID，包含组织名称及 Pro/ 等前缀。',
    modelHint: '填写模型广场中支持工具调用的完整模型 ID',
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    endpoints: [{ label: '中国站', url: 'https://api.minimax.cn/v1' }],
    docsUrl: 'https://platform.minimax.cn/docs/api-reference/text-openai-api',
    note: '使用开放平台文本模型 API Key；选择支持工具调用的模型。',
    modelHint: '填写 MiniMax 开放平台模型 ID',
    models: ['MiniMax-M3.1-Flash', 'MiniMax-M3'],
  },
  {
    id: 'openai',
    models: ['gpt-6.2-astra', 'gpt-6.1-terra'],
    name: 'OpenAI',
    endpoints: [{ label: '官方 API', url: 'https://api.openai.com/v1' }],
    docsUrl:
      'https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create',
    note: '使用 OpenAI API 项目密钥，选择支持 Chat Completions 和工具调用的模型。',
    modelHint: '填写项目有权使用的 OpenAI 模型 ID',
  },
  {
    id: 'google',
    models: ['gemini-4-hydrogen'],
    name: 'Google / Gemini',
    endpoints: [
      {
        label: 'OpenAI 兼容 API',
        url: 'https://generativelanguage.googleapis.com/v1beta/openai',
      },
    ],
    docsUrl: 'https://aistudio.google.com/docs/openai',
    note: '使用 Google AI Studio 的 Gemini API Key；此地址不是 Vertex AI 接口。',
    modelHint: '填写支持工具调用的 Gemini 模型 ID',
  },
  {
    id: 'anthropic',
    models: ['claude-opus-5-5'],
    name: 'Anthropic / Claude',
    endpoints: [
      { label: 'OpenAI 兼容层', url: 'https://api.anthropic.com/v1' },
    ],
    docsUrl:
      'https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk',
    note: '使用绑定工作空间的 API Key。兼容层不保证严格工具结构，保存后请测试；需额外工作空间请求头的密钥暂不支持。',
    modelHint: '填写 Claude API 模型 ID',
  },
  {
    id: 'xai',
    models: ['grok-4.7', 'grok-4.6'],
    name: 'xAI / Grok',
    endpoints: [
      { label: '全球', url: 'https://api.x.ai/v1' },
      { label: '美国', url: 'https://us.api.x.ai/v1' },
    ],
    docsUrl: 'https://docs.x.ai/developers/advanced-api-usage/regions',
    note: '使用 xAI API Key；美国地域的模型范围及计费与全球入口不同，请核对官方说明。',
    modelHint: '填写所选地域支持 Chat Completions 和工具调用的模型 ID',
  },
  {
    id: 'ollama',
    models: ['gpt-oss:20b', 'qwen3:8b'],
    name: 'Ollama（本地部署）',
    endpoints: [{ label: '后端所在机器', url: 'http://localhost:11434/v1' }],
    docsUrl: 'https://docs.ollama.com/api/openai-compatibility',
    note: 'localhost 指平台后端所在机器。先部署支持工具调用的模型；本地无鉴权服务可不填密钥。',
    modelHint: '填写已在后端机器下载的模型名称及标签',
  },
];

export function normalizeAiBaseUrl(value: string) {
  return value.trim().replace(/\/+$/, '');
}

export function findAiProvider(baseUrl: string) {
  const normalized = normalizeAiBaseUrl(baseUrl);
  return AI_PROVIDERS.find((provider) =>
    provider.endpoints.some((endpoint) => endpoint.url === normalized),
  );
}
