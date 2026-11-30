# 关系型数据库结构与迁移

MySQL 业务存储由通用 `id/doc` 表迁移为固定字段的关系型表。前端接口保持兼容；接口中的 `type` 用于业务路由，数据库不再用 `hr_records.type` 混存业务。

## 表结构

308 张表均在 MySQL TABLE_COMMENT 中保存中文用途说明；明细表还标注所属父表。刷新数据库客户端后，在表备注/注释列或表属性中查看。备注定义位于 `apps/rbac-server/relational/table-comments.json`，由 `scripts/relational/build-table-comments.mjs` 生成；`apply-table-comments.mjs` 可幂等同步到 vben_admin，建表 SQL 同步包含这些备注。

序号仅显示在页面表格中，按当前排序和分页计算，不存入数据库。此前误加的 serial_no 已撤销；雪花主键和业务排序 sort_order 保持原义。`scripts/relational/remove-serial-numbers.mjs` 用于撤销这批辅助列，会核对其余字段内容未变。

77 类业务实体，299 张主表和明细/关联表：

| 业务 | 主表和关联表举例 |
| --- | --- |
| 账号、组织、权限 | users、roles、departments、user_roles、role_permissions、role_permission_fields、role_permission_actions、resource_grants |
| 客户、项目、商务 | customers、projects、documents、各 biz_* 表 |
| 人事、考勤 | employees、attendance、leave_requests、各 oa_* 表 |
| 培训考试 | training_paper、training_exam、training_attempt、training_report，以及题目、答案、评分、名单明细 |
| 薪资 | payroll_profile、payroll_grade_standard、payroll_batch，以及版本、批次明细、历史 |
| 财务 | fin_partner、fin_account、fin_bill、fin_payment、fin_invoice、fin_journal 等及其明细 |
| 附件 | attachments：文件名称、大小、MIME、磁盘文件标识和业务关联 |

完整 SQL：`apps/rbac-server/mysql/schema.sql`。固定映射：`apps/rbac-server/relational/schema.json`，这是版本化代码配置，不存业务数据，不支持运行时自动加列或 JSON/EAV 兜底。会话、登录尝试、审计、数据字典保留各自的显式字段表。

当前结构版本为 2，共 308 张表（299 张业务及关联表、9 张系统表）。所有物理主键统一为雪花编码，MySQL 类型为 BIGINT UNSIGNED；明细主键仍命名 row_key，父关联 parent_key 和实体外键同步使用 BIGINT UNSIGNED。数值使用 DECIMAL，已明确格式的日期/时间使用 DATE/DATETIME，布尔使用 TINYINT 并加 CHECK。原接口中 JSON 字符串形式的名单、指标、评级规则等在存取边界转换为关联行。

雪花 ID 在 Node.js 中通过 BigInt 生成，接口和前端始终使用十进制字符串，禁止转为 Number，避免超过 JavaScript 安全整数范围时丢失精度。数据库主键有范围 CHECK，不接受短整数。已有记录、明细、外键以及多态业务引用统一迁移；roles.code 保存角色业务标识，角色权限不再依赖旧主键。token、登录限制 key、迁移标记等保留为独立唯一业务列，各自另有雪花主键。record_keys 将通知等幂等业务键映射为雪花记录 ID，不保存业务正文。

主表 UPSERT、明细替换处于同一事务；读取使用一致性快照。storage_revision 保证跨连接缓存随提交失效。relational_schema 保存版本和结构指纹，不匹配时拒绝启动。

## 历史异常和附件

迁移前有 349 条失效引用：348 条考勤/请假的账号引用、1 条招聘的部门引用。原记录保留，逐条登记在 migration_reference_issues，没有虚构用户或部门。

175 条无历史异常的业务关联添加外键，222 个拥有关系的明细表添加级联外键。有历史异常的 3 个关联使用 INSERT/UPDATE 触发器，只有登记过的原始异常可保留，禁止新增失效引用。

27 条内嵌 Base64 附件转换为磁盘文件，内容哈希确保重试不会覆盖不同内容。此前已有一条文件缺失记录《企业吸纳就业创业担保贷款资格认定.pdf》，予以保留；重构不能恢复原文件。文件位置为 `apps/rbac-server/data/material-files/`，数据库不再保存附件正文。

## 迁移和验证

正式业务库为 **vben_admin**。此前的新库验证完成后，按用户要求使用 `scripts/relational/use-original-database.mjs` 将最新结构和数据迁回原库名；这次替换没有另行备份旧 id/doc 表。

切换前停止后端写入。307 张表逐表比较记录数及全部字段内容哈希，并逐条检查 397 个外键关系和 6 个触发器。核对报告位于 `.rbac-runtime/relational-cutover/vben-admin-verification.json`，其中只包含表名、计数和校验值。

早期迁移使用的 preflight/migrate/verify 脚本只适用于旧版源库，不应对当前规范库重复执行。历史本地迁移快照含业务数据及密码哈希，已被 Git 忽略，不应提交或公开。

配置文件：`apps/rbac-server/.env.local`。

```dotenv
RBAC_STORAGE=mysql
RBAC_SCHEMA=relational
RBAC_ID_STRATEGY=snowflake
SNOWFLAKE_NODE_ID=2
MYSQL_DATABASE=vben_admin
```

vben_admin 已使用规范结构，不再是旧库副本。mysql/legacy-schema.sql 仅供历史迁移和兼容测试使用。

关系型集成测试只允许操作 vben_admin_relational_stage数字 测试库：

```powershell
$env:RBAC_TEST_RELATIONAL_DATABASE='vben_admin_relational_stage8'
$env:RBAC_ID_STRATEGY='snowflake'
$env:SNOWFLAKE_NODE_ID='1022'
node --test apps/rbac-server/test/relational.test.mjs
node scripts/relational/smoke.mjs http://127.0.0.1:7133
```

测试覆盖无 doc/JSON 通用列、所有已填充实体的嵌套读写、外键、未知字段拒绝、事务回滚、跨连接缓存、重启持久化、HTTP 账号权限流程；smoke 检查主要查询接口。

## 后续修改结构

后续业务变化必须修改固定定义，编写增量 ALTER 迁移，并更新版本/指纹及测试。capture-live.mjs、capture-tests.mjs 只采集旧库/测试的字段形状，不保存字段值；build-schema.mjs、write-ddl.mjs 是本次迁移的构建工具，不应在已迁移库上直接重跑旧库采集，也不应将自动推导结果直接部署。

完整备份同时包含当前 MySQL 数据库和附件目录。

## 雪花编码迁移与运行

`scripts/snowflake/migrate.mjs vben_admin` 仅用于版本 1 到版本 2 的一次性离线迁移。必须先停止所有写入进程；脚本在原数据库更新数据和约束，不创建替代业务库。DDL 在 MySQL 中不能整体事务回滚，不应对执行了一部分的库盲目重跑。迁移先验证全部映射，再事务更新标识和引用，最后恢复外键并逐表核对所有字段、数量和哈希。`.rbac-runtime/snowflake/vben_admin/verification.json` 为核对报告；同目录的标识映射用于排查迁移，不是旧数据备份。

雪花编码布局为 41 位毫秒时间、10 位节点编号、12 位序号，纪元是 2020-01-01 UTC。当前生产节点为 2；不同主机必须配置不同节点编号（0–1023）。本机多个进程共享 `apps/rbac-server/data/snowflake/` 状态目录，通过文件锁和持久化预留范围防止并发、进程重启时重复分配。部署时保留该目录，测试使用独立目录或节点；不要删除生产节点状态。时钟回退超过 5 秒时拒绝分配。崩溃遗留锁会拒绝写入，确认锁内 PID 已退出、所有该节点写入进程已停止且状态文件完整后才能清理该锁，不能删除状态文件。

当前建表 SQL 只用于空库，包含完整外键。旧库须使用相应迁移脚本，不能直接导入覆盖。`scripts/relational/write-ddl.mjs` 根据版本 2 固定定义生成 SQL，初始化两条系统记录的雪花 ID 在生成时分配。
