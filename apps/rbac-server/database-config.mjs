import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export function databaseConfig() {
  const path = new URL('./.env.local', import.meta.url);
  const local = existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
  const env = { ...local, ...process.env };
  return {
    storage: env.RBAC_STORAGE || 'sqlite',
    materialDirectory: env.RBAC_MATERIAL_DIR || '',
    mysql: {
      layout: env.RBAC_SCHEMA || 'legacy',
      idStrategy: env.RBAC_ID_STRATEGY || 'legacy',
      snowflakeNodeId: Number(env.SNOWFLAKE_NODE_ID || 2),
      host: env.MYSQL_HOST || '127.0.0.1',
      port: Number(env.MYSQL_PORT || 3306),
      user: env.MYSQL_USER || 'root',
      password: env.MYSQL_PASSWORD || '',
      database: env.MYSQL_DATABASE || 'vben_admin',
    },
  };
}
