# 玄脑企业管理系统

玄脑企业管理系统（Xuannao）是面向企业日常经营与内部协作的业务平台，覆盖客户与销售、产品与研发、项目交付、人事办公和财务管理，并通过统一的账号、组织、角色和数据权限管理各业务模块。

本仓库包含基于 Vue Vben Admin 扩展的业务前端、Node.js 后端、数据库结构与迁移脚本。当前主要业务应用为 Element Plus 版本：`apps/web-ele`，配套后端为 `apps/rbac-server`。

## 业务范围

| 模块 | 当前代码覆盖的主要业务 |
| --- | --- |
| 客户管理 | 客户建档、公海录入与领取、客户分配与转交、联系人、客户服务与回访 |
| 销售管理 | 销售线索、拜访跟进、商机、报价、合同、回款计划、销售目标与销售交接 |
| 产品管理 | 产品档案、路线图、用户调研、竞品分析、需求文档、原型、方案评审与效果验证 |
| 研发管理 | 需求承接、迭代与任务、技术评审、测试用例与执行、缺陷、版本发布及部署记录 |
| 项目交付 | 项目立项、计划与里程碑、任务、风险、变更、交付验收、运维交接与结项复盘 |
| 人事管理 | 员工档案、入转调离、考勤请假、培训考试、绩效、薪酬与员工自助 |
| 行政办公 | 采购、供应商、资产、办公用品、会议、用印、行政合同与制度文件 |
| 财务管理 | 账户与往来单位、费用报销、应收应付、收付款、发票、银行流水、预算与结账 |
| 系统管理 | 用户、部门、角色、资源授权、字段权限、操作日志与密码管理 |

以上为代码中的业务范围，不代表所有业务分支均已完成独立验收。具体部署应结合实际角色、数据和流程进行页面验收。

## 业务与权限约定

- 用户通过业务页面完成操作，列表、表单、详情和关联记录提供可发现的入口。
- 后端按当前用户的租户、角色、部门及资源授权校验访问范围，并控制字段读取和修改权限。
- 审批、作废、取消、领取和转交等操作遵守各模块的业务状态和关联约束。
- 业务操作保留审计或单据历史，附件访问需校验相关业务权限。
- 业务主键使用雪花编码，接口以字符串传递；表格序号按展示顺序和分页计算，不作为数据库字段。
- 正式持久化数据库不自动生成演示账号或演示业务数据；隔离的回归测试保留测试夹具。

## 技术结构

| 层次     | 主要技术与位置                                             |
| -------- | ---------------------------------------------------------- |
| 业务前端 | Vue 3、TypeScript、Element Plus、Vite；`apps/web-ele`      |
| 业务后端 | Node.js ES Modules；`apps/rbac-server`                     |
| 数据存储 | MySQL 关系型业务存储；另保留 SQLite 适配与隔离测试支持     |
| 数据模型 | 版本化关系模型、建表 SQL、迁移脚本与结构指纹校验           |
| 工程管理 | pnpm workspace、Turborepo、共享组件及工程配置              |
| 验证工具 | Node.js Test Runner、Vitest、Vue TypeScript 检查与生产构建 |

其他 UI 版本、playground 和框架文档作为基础工程保留；当前企业业务以 `apps/web-ele` 为准。

## 目录说明

```text
apps/
  web-ele/                 企业业务前端
  rbac-server/             业务接口、权限、存储与后端测试
    relational/            当前关系模型及映射
    mysql/                 MySQL 适配及建表 SQL
packages/                  共享组件、布局、请求与工具
internal/                  工程配置与构建工具
scripts/                   启动、数据库迁移及维护脚本
docs/                      业务说明、验收记录及基础框架文档
start-element-plus.cmd     Windows 本地启动入口
```

## 本地运行

### 环境准备

- Node.js：`^22.18.0` 或 `^24.12.0`，以根目录 `package.json` 为准。
- pnpm：项目指定 `11.16.0`。
- 使用 MySQL 时，需要已配置的业务库、匹配的表结构，以及已初始化的真实管理员和组织权限。

```bash
git clone https://github.com/957115488-dotcom/xuannao-vben.git
cd xuannao-vben
pnpm install --frozen-lockfile
```

### 配置数据库

在本地创建 `apps/rbac-server/.env.local`，根据部署环境配置以下字段。尖括号内容需要替换为真实配置，不是可直接使用的账号或密码。

```dotenv
RBAC_STORAGE=mysql
RBAC_SCHEMA=relational
RBAC_ID_STRATEGY=snowflake
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=<数据库用户>
MYSQL_PASSWORD=<数据库密码>
MYSQL_DATABASE=<业务数据库名称>
SNOWFLAKE_NODE_ID=2
RBAC_MATERIAL_DIR=<业务附件目录绝对路径>
```

多实例部署需要为各实例分配不同的雪花节点编号。当前关系结构以 `apps/rbac-server/relational/schema.json` 为准，版本为 **12**。

仓库不包含可直接登录的业务数据库，也不提供默认演示账号。首次部署需要单独完成数据库和真实管理员初始化；仅克隆代码、安装依赖不能完成这一步。

已有业务库可先执行只读结构检查：

```bash
node scripts/research/upgrade-schema.mjs --check
```

### 启动服务

```bash
node scripts/start-rbac.mjs
```

Windows 也可运行根目录的 `start-element-plus.cmd`。

- 前端入口：<http://127.0.0.1:5777>
- 后端端口：`7133`
- 使用已配置的真实账号登录；可见菜单由权限决定。
- 日志及进程信息位于本地 `.rbac-runtime/`。

启动器在关系型 MySQL 模式下会执行支持的结构升级和权限范围迁移。升级已有业务库前应备份数据库及附件，并核对迁移脚本；不要将迁移或清理脚本当作日常启动命令随意执行。

## 开发验证

```bash
# 后端回归测试
pnpm --filter @vben/rbac-server test

# 企业业务前端单元测试
pnpm exec vitest run apps/web-ele --dom

# 全仓类型检查
pnpm check:type

# Element Plus 业务应用生产构建
pnpm build:ele
```

需要外部数据库的集成测试应连接独立验证库。功能修改还需要检查页面入口、表单操作、保存结果和权限控制，接口成功不能替代页面验收。

## 数据与仓库边界

Git 仓库保存工程代码、数据库结构、迁移脚本和相关文档，不保存本地业务数据：

- `apps/rbac-server/.env.local`：本地连接参数与密码。
- `apps/rbac-server/data/`：本地数据库、业务附件及运行所需的数据文件。
- `.rbac-runtime/`：日志、验收产物、备份及临时工具。
- `node_modules/`、构建产物与本地归档。

若附件目录配置在项目外，也需要单独备份。推送或拉取工程代码不会同步这些业务数据。

## AI 客户助手 MVP

全局右下角悬浮球及客户公海录入区已接入 AI 助手入口，支持按权限查询客户、将自然语言整理成可编辑草稿，并通过原有业务校验保存到公海。系统管理员可在页面配置兼容 OpenAI 的模型地址、模型名和密钥。默认停用，需要配置真实模型服务后使用。

本期不支持修改、删除、分配和审批；真实模型的提取效果仍需接入后验证。配置、操作步骤及数据处理边界见 [AI 助手使用说明](./docs/ai-assistant.md)。

## 基础框架与许可证

本项目基于 [Vue Vben Admin](https://github.com/vbenjs/vue-vben-admin) 扩展开发，保留原框架版权声明及 [MIT License](./LICENSE)。感谢原项目及相关开源组件的贡献者。
