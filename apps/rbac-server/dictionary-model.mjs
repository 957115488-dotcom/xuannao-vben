import { randomUUID } from 'node:crypto';

export const CONTRACT_TYPE_DICTIONARY = 'contract_type';

export const DEFAULT_CONTRACT_TYPES = [
  { value: '劳动合同', label: '劳动合同' },
  { value: '劳务合同', label: '劳务合同' },
  { value: '实习协议', label: '实习协议' },
  { value: '保密协议', label: '保密协议' },
  { value: '其他合同', label: '其他合同' },
];

const DICTIONARY_SEEDS = {
  [CONTRACT_TYPE_DICTIONARY]: DEFAULT_CONTRACT_TYPES,
};

export function migrateDictionaries(store) {
  store.db.exec(
    store.storage === 'mysql'
      ? `CREATE TABLE IF NOT EXISTS data_dictionary_items (
          id VARCHAR(255) NOT NULL PRIMARY KEY,
          tenant_id VARCHAR(255) NOT NULL,
          dict_type VARCHAR(64) NOT NULL,
          item_value VARCHAR(128) NOT NULL,
          item_label VARCHAR(128) NOT NULL,
          sort_order INT NOT NULL DEFAULT 0,
          enabled TINYINT(1) NOT NULL DEFAULT 1,
          created_at VARCHAR(32) NOT NULL,
          updated_at VARCHAR(32) NOT NULL,
          UNIQUE KEY uq_data_dictionary_item (tenant_id, dict_type, item_value),
          KEY idx_data_dictionary_type (tenant_id, dict_type, sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin`
      : `CREATE TABLE IF NOT EXISTS data_dictionary_items (
          id TEXT NOT NULL PRIMARY KEY,
          tenant_id TEXT NOT NULL,
          dict_type TEXT NOT NULL,
          item_value TEXT NOT NULL,
          item_label TEXT NOT NULL,
          sort_order INTEGER NOT NULL DEFAULT 0,
          enabled INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE (tenant_id, dict_type, item_value)
        )`,
  );

  const tenants = [...new Set(store.load().users.map((user) => user.tenantId))];
  for (const tenantId of tenants) {
    const marker = `oa-dictionary-v1:${tenantId}`;
    if (store.db.prepare('SELECT id FROM module_migrations WHERE id=?').get(marker)) continue;
    store.transaction(() => {
      const now = new Date().toISOString();
      for (const [type, items] of Object.entries(DICTIONARY_SEEDS)) {
        const existing = new Set(
          store.db
            .prepare('SELECT item_value FROM data_dictionary_items WHERE tenant_id=? AND dict_type=?')
            .all(tenantId, type)
            .map((row) => row.item_value),
        );
        items.forEach((item, index) => {
          if (existing.has(item.value)) return;
          store.db
            .prepare(
              'INSERT INTO data_dictionary_items (id,tenant_id,dict_type,item_value,item_label,sort_order,enabled,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
            )
            .run(randomUUID(), tenantId, type, item.value, item.label, (index + 1) * 10, 1, now, now);
        });
      }
      store.db.prepare('INSERT INTO module_migrations(id) VALUES (?)').run(marker);
    });
  }
}

export function dictionaryItems(store, tenantId, type) {
  return store.db
    .prepare(
      'SELECT item_value AS value,item_label AS label FROM data_dictionary_items WHERE tenant_id=? AND dict_type=? AND enabled=1 ORDER BY sort_order,item_label',
    )
    .all(tenantId, type);
}

export function hasDictionaryValue(store, tenantId, type, value) {
  return !!store.db
    .prepare(
      'SELECT id FROM data_dictionary_items WHERE tenant_id=? AND dict_type=? AND item_value=? AND enabled=1',
    )
    .get(tenantId, type, value);
}
