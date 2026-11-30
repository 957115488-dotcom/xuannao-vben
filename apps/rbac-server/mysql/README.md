# MySQL 存储

当前业务使用固定字段的关系型存储。表结构、迁移步骤、历史数据异常、验证及回退条件见 [关系型数据库说明](../../../docs/relational-database.md)。

- schema.sql：当前关系型建表 SQL。
- ../relational/schema.json：版本化字段映射，无运行时自动建表或 JSON 兜底。
- ../relational/store.mjs：事务读写与接口兼容层。
- ../relational/foreign-keys.mjs：业务外键和历史例外约束。
- legacy-schema.sql：旧版 id/doc 结构，仅用于历史迁移及兼容测试。
- client.mjs、database.mjs、worker.mjs：本机 MySQL 协议客户端与同步桥接。

连接参数从 ../.env.local 读取。正式配置为 RBAC_STORAGE=mysql、RBAC_SCHEMA=relational、RBAC_ID_STRATEGY=snowflake、SNOWFLAKE_NODE_ID=2、MYSQL_DATABASE=vben_admin。当前版本 2 共 308 张表，全部主键为雪花 BIGINT UNSIGNED，接口 ID 使用字符串。结构版本或指纹不匹配时拒绝启动，不会自动退回旧数据。

生成器状态在 ../data/snowflake/，部署和重启时保留。多主机分配不同节点编号；详情及迁移操作见关系型数据库说明。
