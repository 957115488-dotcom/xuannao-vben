# AI 平台助手

当前版本在页面右下角提供 2D 平涂「AI 助手」悬浮球，点击打开对话弹窗，客户公海录入区也提供「AI 录入客户」。普通对话由模型自由回复并携带最近上下文；需要查询业务数据时，模型选择受控工具，后端复用页面查询、保存接口和权限逻辑。写入前读取实际表单及最新记录，不允许模型直接执行 SQL 或任意接口。客户录入按用户目标执行标准流程：“录入我的客户”对应先录入公海、再由当前账号领取；明确放入公海时只录入公海。

## 配置真实模型

使用系统管理员账号登录，打开「系统管理 → AI 接口配置」：

1. 选择模型厂商及服务地域，页面会填入对应基础地址；私有网关或专属域名选择「自定义」。地址不包含 `/chat/completions` 或 `/responses`。
2. 在模型选择器中搜索并选择模型。未列出的新模型或专属接入点可直接输入 ID 后按回车；模型需要支持函数工具调用和本项目所用的对象结构。
3. 填写 API 密钥；无鉴权的本机模型可以留空。本机 HTTP 地址仅支持 `localhost`、`127.0.0.1` 和 `::1`，远程地址使用 HTTPS。
4. 点击「保存并启用」（或打开启用开关后保存），再点击「测试已保存配置」验证连接；选择「仅保存（保持停用）」只存配置，不启用助手。保存后所有登录用户无需单独配置即可使用右下角助手。停用也会对全员生效。

配置保存在服务端 `apps/rbac-server/.ai.local`，更新即时生效；该文件及写入时的临时文件均被 Git 忽略。浏览器不会收到已保存的密钥。更换接口地址时不会沿用原服务商密钥，需要重新填写。该配置作用于整个部署，应由可信任的系统管理员管理；生产部署应限制服务账号对配置文件的访问权限。

打开窗口默认只有问候、消息区和输入框，不展示配置说明和状态面板。没有配置真实服务或连接失败时，用户发送后会收到清晰的对话提示并保留输入，不提供模拟成功结果。

## 用户操作

在任何业务页面点击右下角 AI 球即可对话。普通问候由模型自然回复；业务数据按当前账号的行权限和字段权限读取。

- 查询：支持 113 个数据集，每次工具调用最多 3 类、每类每页 20 条。可以连续查询、定位记录、读取表单并准备写入，不需要用户反复发同一句指令。
- 新增与修改：说清目标及已知资料即可。必填项和关联对象有歧义时先询问；不能把“待补充”等占位词保存成事实。用户明确要求保存时执行普通增改；只要求核对时保留清单。
- 批量：每份清单最多 20 项，展示每一项的目标和修改明细。逐项调用原生业务接口，中途失败停止剩余项；显示成功、失败、结果待核查、未执行各项，不承诺跨模块整批事务回滚。
- 客户：支持公海录入、录入并领取到本人、原档案修改、多联系人维护、指定字段清空及联系人移除。本人客户的录入与领取仍在同一事务中完成；新客户不得重复录入。归属变更调用已有领取、释放、分配接口。
- 删除与流转：仅能执行系统本身允许、当前账号也有权执行的操作。删除、系统管理修改和流程操作需在聊天中确认明细；撤回、作废、停用与物理删除分别显示，不能冒充删除成功。
- 系统账号：管理员在清单内的安全输入框填写初始密码，密码单独提交服务端，不发送给模型、不写入对话历史。创建员工自动生成的初始账号密码只在当前会话安全显示。
- 查看结果：回执提供实际业务页面入口；客户和通用业务单据可定位到具体记录。

例如：“同时录入我的两家客户……”“给某客户添加张经理和李经理，保留其他联系人”“清空某客户企业邮箱”“保存采购草稿：办公电脑1台，单价5000元……”“新增候选人……”“修改某研发草稿……”。

薪资相关接口内部以分存储；助手读取、展示及填写薪资表单统一使用元，与页面一致。修改一项薪资时保留其他金额，不重复换算。

## 权限和操作边界

当前目录按系统已有接口提供 105 类可写数据集/流程入口，其余为只读数据。并非每个模块都同时提供新增、修改和物理删除：

- 审计记录、本人已发布工资条、工作台聚合视图是只读结果。
- 考勤支持当前账号实时签到/签退，时间由服务器生成，不能通过聊天任意插入或修改历史打卡。
- 请假待审批通过对应请假单审批接口处理；旧薪酬福利视图应使用薪资档案、薪酬标准和工资批次。
- 财务已记账、已审批及被其他业务引用的记录按原有撤回、冲销、作废或停用规则处理，不绕过状态限制。
- 文件上传、电子签收、考试作答及工资逐人支付凭证等专用页面操作尚未纳入文字清单，不会声称已代办。附件不会作为模型自动上下文上传。

系统统一配置模型不等于统一提升业务权限。每次读取、准备和执行都会检查当前登录身份；执行前重查记录版本，避免覆盖其他人的修改。系统管理只允许管理员。数据集、操作路径及可写字段由服务端白名单确定，模型不能提供用户身份、SQL或任意 URL 来操作数据库。

对话包含用户描述、当前草稿或待处理清单、最近成功对话（最多16条、合计24000字符）、当前账号权限、以及经权限投影的相关记录和关联选项。工资、联系方式等用户有权访问且主动查询的数据可能发送给已配置模型。纯查询后续只保留查询条件，需再次读取，不复用旧的查询结果。密码、会话令牌、模型密钥及文件存储路径不进入模型请求。

通用操作清单绑定账号和权限版本，有效期20分钟，保存在当前服务进程中。重复确认同一清单返回已有回执；执行中不会再次启动同一清单。服务重启使未执行清单失效，不自动重放写操作。发生网络超时、结果不确定时必须核查业务页面，不能直接重建同一操作并声称不会重复。客户录入另有原生事务幂等及重复客户校验。

审计记录实际业务变更、AI操作编号、操作类型、涉及字段及执行阶段，不记录聊天正文、密码或模型密钥。批量回执和新账号初始密码暂存在服务端清单及当前页面内存中，不进入模型或对话历史；清单到期清理，退出账号清除页面内容。

每用户最多一个模型会话请求、每分钟10次；每进程最多20个模型请求。单次模型请求最多60秒，连续工具调用最多12步、累计约210秒，页面等待上限240秒；超过15秒显示仍在处理。多实例部署需要共享清单存储和网关限流。

## 验证

后端回归使用独立内存数据库，真实模型页面验收也使用隔离服务，不向正式数据库写入验收记录。

运行全部后端回归：

```bash
node --test apps/rbac-server/test/*.test.mjs
```

新增回归覆盖全目录表单入口、批量客户、联系人清空/移除、业务明细、HR、财务与系统写入、版本冲突、跨账号与权限撤销、失败后停止以及薪资单位换算。真实模型页面验证另行记录；目录覆盖不等于每种业务状态组合都已穷尽测试。

2026-12-02 验收：后端 273 项测试中 270 项通过、3 项跳过，前端类型检查通过。隔离环境使用实际配置的模型完成客户批量录入、联系人维护、采购多轮修改、销售线索、招聘、财务往来单位、产品组合、研发环境、交付项目、薪资新增与单项修改、请假与跨账号审批、签到、账号与部门创建、角色局部授权、删除确认、取消及越权拒绝的页面验证。保存后核对实际记录及结果页面；正式数据库重启前后 479 张表内容一致。文件及其他专用操作的范围以本页“权限和操作边界”为准。

## 厂商地址预设

官方文档核对日期：2026-11-30。预设仅提供连接资料，不代表每个账号或模型已完成真实联调；保存后请使用「测试已保存配置」验证基础连接，并用客户查询验证工具调用。模型选择器随厂商切换预置目录，支持搜索、清空及输入自定义 ID 后按回车；目录不是账号授权清单。

| 厂商 | 服务入口 | 基础地址 | 官方说明 |
| --- | --- | --- | --- |
| DeepSeek | 严格工具调用（Beta） | `https://api.deepseek.com/beta` | [接入文档](https://api-docs.deepseek.com/zh-cn/guides/tool_calls/) |
| 阿里云百炼 / 通义千问 | 北京 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | [接入文档](https://help.aliyun.com/zh/model-studio/base-url) |
| 阿里云百炼 / 通义千问 | 新加坡 | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | [接入文档](https://help.aliyun.com/zh/model-studio/base-url) |
| 阿里云百炼 / 通义千问 | 美国（弗吉尼亚） | `https://dashscope-us.aliyuncs.com/compatible-mode/v1` | [接入文档](https://help.aliyun.com/zh/model-studio/base-url) |
| 阿里云百炼 / 通义千问 | 中国香港 | `https://cn-hongkong.dashscope.aliyuncs.com/compatible-mode/v1` | [接入文档](https://help.aliyun.com/zh/model-studio/base-url) |
| 月之暗面 / Kimi | 中国站 | `https://api.moonshot.cn/v1` | [接入文档](https://platform.kimi.com/docs/get-api-key) |
| 智谱 / GLM | 中国站通用 API | `https://open.bigmodel.cn/api/paas/v4` | [接入文档](https://docs.bigmodel.cn/cn/guide/develop/openai/introduction) |
| 火山方舟 / 豆包 | 北京数据面 API | `https://ark.cn-beijing.volces.com/api/v3` | [接入文档](https://docs.volcengine.com/docs/ark/base-url-and-authentication?lang=zh) |
| 腾讯混元 | OpenAI 兼容 API | `https://api.hunyuan.cloud.tencent.com/v1` | [接入文档](https://cloud.tencent.com/document/product/1729/111007) |
| 百度千帆 / 文心 | 千帆 V2 | `https://qianfan.baidubce.com/v2` | [接入文档](https://cloud.baidu.com/doc/qianfan-docs/s/Fm9l6ocai) |
| 硅基流动 | 中国站 | `https://api.siliconflow.cn/v1` | [接入文档](https://docs.siliconflow.cn/docs/usercases/use-siliconcloud-in-openmanus) |
| MiniMax | 中国站 | `https://api.minimax.cn/v1` | [接入文档](https://platform.minimax.cn/docs/api-reference/text-openai-api) |
| OpenAI | 官方 API | `https://api.openai.com/v1` | [接入文档](https://developers.openai.com/api/docs/guides/latest-model) |
| Google / Gemini | OpenAI 兼容 API | `https://generativelanguage.googleapis.com/v1beta/openai` | [接入文档](https://aistudio.google.com/docs/openai) |
| Anthropic / Claude | OpenAI 兼容层 | `https://api.anthropic.com/v1` | [接入文档](https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk) |
| xAI / Grok | 全球 | `https://api.x.ai/v1` | [接入文档](https://docs.x.ai/developers/advanced-api-usage/regions) |
| xAI / Grok | 美国 | `https://us.api.x.ai/v1` | [接入文档](https://docs.x.ai/developers/advanced-api-usage/regions) |
| Ollama（本地部署） | 后端所在机器 | `http://localhost:11434/v1` | [接入文档](https://docs.ollama.com/api/openai-compatibility) |

切换厂商会清空未保存的模型名和密钥；切换地域或手改地址会清空未保存的密钥。后端在地址变更时也不会复用原密钥。仅选择预设不会修改全局配置，需要点击保存。已有自定义地址、模型名会原样加载，不会被预设覆盖。

DeepSeek 预设使用支持 strict 工具调用的 Beta 入口。百炼地域密钥需配套，业务空间专属地址可通过自定义填写；腾讯原平台正在迁移至 TokenHub。Claude 兼容层会忽略 strict，使用工作空间绑定密钥；需要附加工作空间请求头的密钥当前暂不支持。Ollama 的 localhost 指平台后端所在机器。具体限制以页面所链接的官方文档为准。

## 模型选择目录

模型 ID 按官方文档维护（2026-11-30）。实际模型权限、地域和工具调用兼容性需通过保存后的连接测试确认；本地 Ollama 模型需先自行下载。已保存的自定义 ID 即使不在目录中，也会正常回显。

| 厂商 | 预置模型 ID | 官方来源 |
| --- | --- | --- |
| DeepSeek | `deepseek-flash`、`deepseek-v4-pro` | [模型说明](https://api-docs.deepseek.com/zh-cn/guides/tool_calls/) |
| 阿里云百炼 / 通义千问 | `qwen-plus`、`qwen4-max` | [模型说明](https://help.aliyun.com/zh/model-studio/qwen-function-calling) |
| 月之暗面 / Kimi | `kimi-k3.1-pro`、`kimi-k3.1-pro-highspeed` | [模型说明](https://platform.kimi.com/docs/get-api-key) |
| 智谱 / GLM | `glm-5.3`、`glm-5.3-flash` | [模型说明](https://docs.bigmodel.cn/cn/guide/develop/openai/introduction) |
| 火山方舟 / 豆包 | `doubao-seed-2-1-pro-260915` | [模型说明](https://docs.volcengine.com/docs/ark/base-url-and-authentication?lang=zh) |
| 腾讯混元 | `hunyuan-turbos-latest` | [模型说明](https://cloud.tencent.com/document/product/1729/111007) |
| 百度千帆 / 文心 | `ernie-5.5-flash-preview`、`ernie-5.1` | [模型说明](https://cloud.baidu.com/doc/qianfan-docs/s/7m95lyy43) |
| 硅基流动 | `Pro/zai-org/GLM-5.1`、`Pro/moonshotai/Kimi-K2.6` | [模型说明](https://docs.siliconflow.cn/docs/usercases/use-siliconcloud-in-openmanus) |
| MiniMax | `MiniMax-M3.1-Flash`、`MiniMax-M3` | [模型说明](https://platform.minimax.cn/docs/api-reference/text-openai-api) |
| OpenAI | `gpt-6.2-astra`、`gpt-6.1-terra` | [模型说明](https://developers.openai.com/api/docs/guides/latest-model) |
| Google / Gemini | `gemini-4-hydrogen` | [模型说明](https://aistudio.google.com/docs/openai) |
| Anthropic / Claude | `claude-opus-5-5` | [模型说明](https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk) |
| xAI / Grok | `grok-4.7`、`grok-4.6` | [模型说明](https://docs.x.ai/developers/advanced-api-usage/regions) |
| Ollama（本地部署） | `gpt-oss:20b`、`qwen3:8b` | [模型说明](https://docs.ollama.com/api/openai-compatibility) |

## 后端联网与错误排查

后端启动命令现在显式启用 Node 的环境代理支持，并加载 `apps/rbac-server/.env.local`。后端使用 Node 22.21+ 或 24.5+（本项目当前验收版本 24.19），执行 `pnpm --filter @vben/rbac-server start` 或 `dev`。前端可访问外网，不代表后端 Node 请求也会自动使用 Windows 系统代理。

需要代理的部署，在本地环境文件配置 `HTTPS_PROXY` 为已有 HTTP 代理地址，并把 `localhost,127.0.0.1,::1` 加入 `NO_PROXY`。无需代理时不填写代理变量；代理地址和密钥都不要提交仓库。不要关闭 TLS 证书验证。依据 [Node 官方代理说明](https://nodejs.org/learn/http/enterprise-network-configuration)。

页面会区分连接建立超时、等待回复超时、整理查询结果超时、鉴权失败、模型或地址不存在、额度或限流、请求不兼容以及响应格式无效。服务端错误日志只记录阶段、耗时和错误分类，不记录聊天内容、业务查询结果、密钥或原始服务商错误。聊天失败保留输入，不再把所有超时都归因于网络或代理。

工具调用采用 [OpenAI 的自动选择模式](https://developers.openai.com/api/docs/guides/function-calling)，普通回复不强制调用工具。保存需要用户明确的录入指令或对草稿的确认，并走既有权限、查重和幂等校验。

## OpenAI 官方模型协议

当基础地址为 `https://api.openai.com/v1` 时，后端自动调用 `/responses`，使用 Responses 的 input、函数工具格式及输出解析；其他厂商保持 Chat Completions 兼容协议。GPT-6.2 Astra / Sol 的工具调用需要 Responses，不能通过强制设置 reasoning_effort=none 解决，参见 [OpenAI 模型迁移说明](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-6.2-astra)。

Responses 请求显式设置 store=false，并关闭并行函数调用；自然语言、查询、公开资料核验和录入意图分开处理。无需重新填写已有密钥或更换当前模型。
