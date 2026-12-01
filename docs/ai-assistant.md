# AI 平台助手 MVP

当前版本在页面右下角提供 2D 平涂「AI 助手」悬浮球，点击打开对话弹窗，客户公海录入区也提供「AI 录入客户」。普通对话由模型自由回复并携带最近上下文；需要查询业务数据时，模型选择受控的只读工具，后端复用页面查询和权限逻辑，再由模型整理实际结果。客户录入按用户目标执行标准流程：“录入我的客户”对应先录入公海、再由当前账号领取；明确放入公海时只录入公海。

## 配置真实模型

使用系统管理员账号登录，打开「系统管理 → AI 接口配置」：

1. 选择模型厂商及服务地域，页面会填入对应基础地址；私有网关或专属域名选择「自定义」。地址不包含 `/chat/completions` 或 `/responses`。
2. 在模型选择器中搜索并选择模型。未列出的新模型或专属接入点可直接输入 ID 后按回车；模型需要支持函数工具调用和本项目所用的对象结构。
3. 填写 API 密钥；无鉴权的本机模型可以留空。本机 HTTP 地址仅支持 `localhost`、`127.0.0.1` 和 `::1`，远程地址使用 HTTPS。
4. 点击「保存并启用」（或打开启用开关后保存），再点击「测试已保存配置」验证连接；选择「仅保存（保持停用）」只存配置，不启用助手。保存后所有登录用户无需单独配置即可使用右下角助手。停用也会对全员生效。

配置保存在服务端 `apps/rbac-server/.ai.local`，更新即时生效；该文件及写入时的临时文件均被 Git 忽略。浏览器不会收到已保存的密钥。更换接口地址时不会沿用原服务商密钥，需要重新填写。该配置作用于整个部署，应由可信任的系统管理员管理；生产部署应限制服务账号对配置文件的访问权限。

打开窗口默认只有问候、消息区和输入框，不展示配置说明和状态面板。没有配置真实服务或连接失败时，用户发送后会收到清晰的对话提示并保留输入，不提供模拟成功结果。

## 用户操作

- 对话：问候、日常问题、平台使用建议由模型直接回复，支持结合上文追问；不会把每句话强制转换成客户操作。
- 身份与权限：直接问“我是谁”“我属于哪个部门”“我能用哪些功能”。助手依据服务端登录账号回答，不需要用户自报姓名；页面可用不代表能查看全部记录或执行全部操作。
- 客户查询：输入客户名称等关键词，或指定地区、联系方式字段筛选；只检索权限投影后的可见数据，与其他业务查询共用分页工具。
- 跨模块查询：例如“查我本月的考勤和工资条”“我有哪些销售线索”“有哪些逾期项目任务”“查询待付款单据”。可以查询人事、行政、客户、销售、产品、研发、交付、财务、个人通知及工作台数据；系统管理数据仍限管理员。
- 分页和筛选：每次最多查询 3 类数据，每类每页 20 条，支持关键词、可见字段精确筛选及日期区间。“下一页”会沿用查询条件重新查询。回复包含可见总数、当前页范围和可访问的来源页面入口。金额汇总仅统计可见字段，不代表全公司的金额。
- 录入：描述单个客户的名称、行业、地区、来源、公司地址、企业网站、统一社会信用代码、内部客户编号、企业电话、企业邮箱、需求及联系人信息。内部编号只使用用户提供的值。
- 补充：继续发送说明，助手结合当前未保存草稿整理，只展示实际已提供的信息；缺项会集中询问，不用“待补充”等占位文字代替数据。已有客户的补充草稿可用“录入”或“保存”提交到原档案。普通“帮我录入”不视为接受新客户缺项；用户明确表示暂不补充、仅按现有资料保存后，可选字段才允许留空保存。客户名称和已有联系人所需姓名仍必须提供。
- 保存：明确说“帮我按这些资料录入我的客户”且资料齐全时，平台直接执行，不要求重复确认口令；只整理草稿或补充归属时保留草稿供核对，可回复“确认保存”或点击按钮。“不要保存”“先改资料”“先查公开信息”不会直接保存。
- 归属：“这是我的客户”更新草稿目标；“录入到我的客户里”执行公海录入和本人领取。两步使用同一事务、既有领取权限和领取操作，保留公海录入及领取历史、领取版本和后续回收规则。领取失败则全部回滚，不把客户遗留在公海；不允许借此指定其他负责人或重复录入已有客户。
- 公开资料：使用官方 OpenAI Responses 服务时可通过受控 [web_search 工具](https://developers.openai.com/api/docs/guides/tools-web-search?api-mode=responses) 核实企业行业、地区和企业公开联系方式。搜索调用只接收企业名称与地区；不发送内部需求、拜访备注、私人联系人。每个补充字段必须有本次检索来源，页面显示可点击的来源链接；核对后再保存。已有用户资料优先，不被网络结果覆盖。同名主体不明确时先问所在地或官网；缺少联系人、需求等资料时向用户询问。其他兼容接口暂不启用此联网工具，助手应请求用户补充，不能谎称已经联网核实。
- 重试：如果保存响应丢失，回复“重试”核对原提交结果，避免重复建档；结果明确前不会开始另一笔录入。
- 取消：回复“取消录入”可放弃未保存草稿。Enter 发送，Shift+Enter 换行；输入法选词时不会误发送。

客户名称必填；提供联系人电话或职务时必须填写姓名。客户名称查重、字段写权限和业务校验在保存时再次执行。登录状态改变会清除页面内对话与草稿。每次发送前重新读取账号上下文版本；身份或权限变更后清除旧对话和草稿，保存结果尚未确认的幂等提交标识保留用于核对。模型请求期间发生权限变更会拒绝旧结果，提示重新发送。

## 范围与数据处理

本期支持连续对话、使用建议、跨模块只读查询、单客户建档和一位联系人，及新客户录入后的本人领取。查询复用原有数据范围、字段过滤和业务可见性：例如本人只能查询已发布且有权限的工资条，不能查询其他人的工资。支持补全已有客户的基础资料：先读取可编辑档案，再核对补充内容，保存回原记录；保持原归属，版本变化时拒绝覆盖。可通过对话新增或补充一位联系人的姓名、电话、邮箱、职务和业务角色：新姓名追加，同名唯一时合并提供的字段，不清空未提供的旧资料；多个同名联系人或联系方式与其他人冲突时先核对。企业电话和邮箱与联系人信息分别保存，仍按联系人字段权限校验。仍不支持批量导入、领取已有客户、转交、删除、付款、审批或权限修改；也不提供聊天历史跨设备同步。附件文件内容、完整长文本及复杂嵌套内容仍需到来源页面查看；查询输出会限制长度并提示截断，不进行无界的全库导出。

发送给模型的内容包含本次描述、当前草稿、最近成功的对话（最多 16 条、合计 24000 字符）、系统说明和工具定义。跨模块查询时，只有通过服务端权限检查的本页记录及可见汇总会发送给模型整理，可能包括用户主动查询且有权读取的工资、联系方式等业务信息。失败请求不会加入后续上下文。业务查询回答不进入后续模型历史，只保留查询条件和页码，追问时重新读取；旧的客户快捷搜索仍直接在页面展示。模型不能提供 SQL、任意 URL、接口路径或身份来执行查询，只能选择服务端白名单数据集。查询通道禁止写库。回复返回前再次验证会话、权限和数据快照；若记录归属、发布状态或字段可见性变化，则拒绝返回旧结果。

每次请求还包含后端实时构建的当前账号上下文：账号 ID、用户名、姓名、租户标识、部门路径、有效角色、授权页面及各角色的操作/数据范围/字段权限。本人关联员工档案仅提供有完整读取权限的工号、岗位、入职日期、在职状态、电话和邮箱；隐藏或脱敏字段不发送。密码、会话令牌、模型密钥、证件号码、银行卡、薪酬及附件不进入自动上下文。不会预先加载全公司的员工、客户或其他业务记录。对话中的自称身份不能改变服务端账号或授权；缺少版本的历史不发送给模型，过期版本会被拒绝。

模型输入仍可能包含个人联系方式，应选择适合企业数据要求的服务。聊天正文不会写入审计；审计记录配置变更、处理类型和实际创建操作。浏览器对话仅保存在当前页面内存中。

保存的幂等标识与内容指纹随业务审计在同一事务落库；同一用户重试原请求返回原记录，不会重复创建。删除原记录后也不会借重试重新创建。幂等能力依赖保留对应审计记录。

每个用户同时只允许一个助手请求，每分钟最多 10 次；单进程最多同时处理 20 个助手请求。单次模型调用等待上限为 60 秒，业务查询包含“选择查询”和“整理结果”两次调用，聊天消息等待上限为 140 秒。整理结果时不再重复发送完整账号权限和工具目录。等待超过 15 秒时页面提示模型仍在处理；超时后保留输入，允许重试，不自动重复调用模型。多实例部署还需要在网关增加统一限流。

## 验证

后端专用回归测试：

```bash
node --test apps/rbac-server/test/assistant.test.mjs apps/rbac-server/test/assistant-context.test.mjs apps/rbac-server/test/assistant-data.test.mjs apps/rbac-server/test/assistant-intake.test.mjs apps/rbac-server/test/assistant-update.test.mjs apps/rbac-server/test/crm.test.mjs
```

测试采用独立内存数据库和受控模型响应，覆盖配置权限、密钥不回传、草稿不写库、实际保存、重复请求、字段与行权限、模型失败以及会话失效。页面验收同样使用隔离环境，不向正式库写验收客户。

真实服务的可用性、中文提取准确率、耗时及费用需要配置实际地址、模型和密钥后验证，隔离模型响应测试不能替代这一步。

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
