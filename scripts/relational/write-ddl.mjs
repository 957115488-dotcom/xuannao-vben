import { writeFileSync, readFileSync } from 'node:fs';
import { nextId } from '../../apps/rbac-server/snowflake.mjs';
import { referenceDefinitions } from '../../apps/rbac-server/relational/foreign-keys.mjs';
import { schema, quote } from '../../apps/rbac-server/relational/store.mjs';
import tableComments from '../../apps/rbac-server/relational/table-comments.json' with { type: 'json' };
const engine = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin';
const statements = [];
for (const table of schema.tables) {
  const fields = table.parent ? ['`row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY', '`parent_key` BIGINT UNSIGNED NOT NULL', '`sort_order` INT UNSIGNED NOT NULL', ...(table.collection === 'map' ? [`${quote(table.mapColumn)} VARCHAR(191) NOT NULL`] : [])] : ['`id` BIGINT UNSIGNED NOT NULL PRIMARY KEY'];
  fields.push(`CHECK (${table.parent ? 'row_key' : 'id'} BETWEEN 10000000000000000 AND 9223372036854775807)`);
  fields.push(...table.fields.map(f => `${quote(f.column)} ${f.sql} NULL`));
  for (const field of table.fields.filter(f => f.kind === 'boolean')) fields.push(`CHECK (${quote(field.column)} IS NULL OR ${quote(field.column)} IN (0,1))`);
  if (table.name === 'role_permissions') fields.push("CHECK (scope IN ('none','self','dept','dept_tree','custom','all','collaboration','published','assigned_review','finance_source'))");
  if (['role_permission_fields', 'resource_grant_fields'].includes(table.name)) fields.push("CHECK (`read` IN ('hidden','mask','full'))");
  if (table.parent) {
    const parent = schema.tables.find(t => t.name === table.parent);
    // Match the parent's physical key exactly for MySQL foreign keys.
    fields.push('UNIQUE KEY (`parent_key`, `sort_order`)');
    if (table.collection === 'map') fields.push(`UNIQUE KEY (parent_key, ${quote(table.mapColumn)})`);
    fields.push(`FOREIGN KEY (parent_key) REFERENCES ${quote(table.parent)} (${parent.parent ? 'row_key' : 'id'}) ON DELETE CASCADE`);
  } else {
    if (table.fields.some(f => f.column === 'tenant_id')) fields.push('UNIQUE KEY (tenant_id, id)');
    if (table.name === 'users') fields.push('UNIQUE KEY (tenant_id, username)');
    if (table.name === 'roles') fields.push('UNIQUE KEY (tenant_id, code)');
    for (const col of ['tenant_id', 'owner_id', 'dept_id', 'employee_id', 'status']) if (table.fields.some(f => f.column === col)) fields.push(`KEY (${quote(col)})`);
  }
  statements.push(`-- ${table.path}\nCREATE TABLE ${quote(table.name)} (\n  ${fields.join(',\n  ')}\n)${engine};`);
}
const primary = 'id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807)';
statements.push(`CREATE TABLE relational_schema (${primary}, singleton_key TINYINT NOT NULL DEFAULT 1 UNIQUE, version INT NOT NULL, fingerprint CHAR(64) NOT NULL)${engine};`, `INSERT INTO relational_schema (id,singleton_key,version,fingerprint) VALUES (${nextId()},1,${schema.version},'${schema.fingerprint}');`, `CREATE TABLE storage_revision (${primary}, singleton_key TINYINT NOT NULL DEFAULT 1 UNIQUE, revision BIGINT NOT NULL)${engine};`, `INSERT INTO storage_revision (id,singleton_key,revision) VALUES (${nextId()},1,0);`);
statements.push(`CREATE TABLE migration_reference_issues (${primary}, table_name VARCHAR(191) NOT NULL, record_id BIGINT UNSIGNED NULL, column_name VARCHAR(191) NOT NULL, target_table VARCHAR(191) NOT NULL, missing_id BIGINT UNSIGNED NULL, missing_legacy_key VARCHAR(191) NULL, UNIQUE KEY (table_name, record_id, column_name))${engine};`);
statements.push(`CREATE TABLE record_keys (${primary}, business_key VARCHAR(512) NOT NULL UNIQUE, record_id BIGINT UNSIGNED NOT NULL)${engine};`);
const legacy = readFileSync('apps/rbac-server/mysql/legacy-schema.sql', 'utf8');
statements.push(legacy.slice(legacy.indexOf('-- Session token')).replaceAll('CREATE TABLE IF NOT EXISTS', 'CREATE TABLE')
  .replace('`token` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY', `${primary},\n  \`token\` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE`)
  .replace('`userId` VARCHAR(255)', '`userId` BIGINT UNSIGNED')
  .replace('`key` VARCHAR(255) NOT NULL PRIMARY KEY', `${primary},\n  \`key\` VARCHAR(255) NOT NULL UNIQUE`)
  .replace('`id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY', primary)
  .replace('`id` VARCHAR(255) NOT NULL PRIMARY KEY', `${primary},\n  migration_key VARCHAR(255) NOT NULL UNIQUE`)
  .replace('`id` VARCHAR(255) NOT NULL PRIMARY KEY', primary));
for (const ref of referenceDefinitions()) statements.push(`ALTER TABLE ${quote(ref.table)} ADD FOREIGN KEY (${ref.tenant ? 'tenant_id,' : ''}${quote(ref.column)}) REFERENCES ${quote(ref.target)} (${ref.tenant ? 'tenant_id,' : ''}id) ON DELETE RESTRICT;`);
const header = `-- Version ${schema.version}. Snowflake BIGINT primary keys. Fresh empty databases only.\n-- Existing version 3/4 databases: run sales migration, then scripts/product/migrate-schema.mjs and scripts/product/migrate-comparison-schema.mjs while writes are stopped.\n-- Existing version 11 databases: back up, stop writes, then run scripts/maintenance/migrate-finance-schema.mjs.\n`;
const annotated = statements.join('\n\n').trimEnd().replace(/(CREATE TABLE `?(\w+)`? \([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin);/g, (_, sql, name) => {
  if (!tableComments[name]) throw new Error('Missing table comment: ' + name);
  return sql + " COMMENT='" + tableComments[name].replaceAll("'", "''") + "';";
});
for (const path of ['apps/rbac-server/relational/schema.sql', 'apps/rbac-server/mysql/schema.sql']) writeFileSync(path, header + annotated + '\n');
console.log(`Wrote ${schema.tables.length} business and relation definitions`);
