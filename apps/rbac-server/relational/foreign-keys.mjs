import { createHash } from 'node:crypto';
import { schema, quote } from './store.mjs';
import { nextId } from '../snowflake.mjs';
import modules from '../../web-ele/src/views/business/modules.json' with {type:'json'};
const targets = { deptId: 'departments', ownerId: 'users', employeeId: 'employees', gradeId: 'oa_job_grade', customerId: 'customers', projectId: 'projects', trainingId: 'oa_training', paperId: 'training_paper', examId: 'training_exam', accountId: 'fin_account', partnerId: 'fin_partner', billId: 'fin_bill', payrollBatchId: 'payroll_batch', trainingReportId: 'training_report' };
export function referenceDefinitions() {
  const refs = [];
  for (const root of schema.roots) {
    const table = schema.tables.find(t => t.name === root.table);
    for (const field of table.fields) {
      const module=modules.find(m=>m.type===table.name);
      const relation=(module?.area==='product'||module?.area==='research'&&field.sql==='BIGINT UNSIGNED'||table.name==='biz_requirements'&&field.name==='productId')&&module?.fields.find(f=>f.key===field.name&&f.kind==='relation');
      const target = relation ? modules.find(m=>m.key===relation.target)?.type : table.name === 'departments' && field.name === 'parentId' ? 'departments' : targets[field.name];
      if (!target || !(field.sql.startsWith('VARCHAR') || field.sql === 'BIGINT UNSIGNED')) continue;
      const tenant = table.fields.some(f => f.column === 'tenant_id') && schema.tables.find(t => t.name === target)?.fields.some(f => f.column === 'tenant_id');
      refs.push({ table: table.name, key: 'id', column: field.column, target, tenant });
    }
  }
  refs.push({ table: 'user_roles', key: 'row_key', column: 'role_id', target: 'roles', tenant: false });
  refs.push({ table: 'biz_releases_defect_ids', key: 'row_key', column: 'item_id', target: 'biz_defects', tenant: false });
  return refs;
}
// Do not invent parents for historical orphans. Preserve and enumerate them;
// all clean relationships receive database-enforced foreign keys.
export function installReferences(db) {
  const result = { installed: 0, exceptionalRelations: 0, historicalOrphans: 0 };
  for (const ref of referenceDefinitions()) {
    const join = `a.${quote(ref.column)}=b.id${ref.tenant ? ' AND a.tenant_id=b.tenant_id' : ''}`;
    const orphans = db.prepare(`SELECT a.${quote(ref.key)} AS record_id, a.${quote(ref.column)} AS missing_id FROM ${quote(ref.table)} a LEFT JOIN ${quote(ref.target)} b ON ${join} WHERE a.${quote(ref.column)} IS NOT NULL AND b.id IS NULL`).all();
    if (orphans.length) {
      for (const row of orphans) db.prepare('INSERT INTO migration_reference_issues (id,table_name,record_id,column_name,target_table,missing_id) VALUES (?,?,?,?,?,?)').run(nextId(), ref.table, row.record_id, ref.column, ref.target, row.missing_id);
      // Existing exceptions are explicit, immutable migration facts. New rows
      // cannot introduce further dangling links in these three historical tables.
      for (const event of ['INSERT', 'UPDATE']) {
        const name = 'reference_guard_' + createHash('sha256').update(JSON.stringify([ref, event])).digest('hex').slice(0, 20);
        db.exec(`CREATE TRIGGER ${quote(name)} BEFORE ${event} ON ${quote(ref.table)} FOR EACH ROW BEGIN
          IF NEW.${quote(ref.column)} IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM ${quote(ref.target)} WHERE id=NEW.${quote(ref.column)}${ref.tenant ? ' AND tenant_id=NEW.tenant_id' : ''})
          AND NOT EXISTS (SELECT 1 FROM migration_reference_issues WHERE table_name='${ref.table}' AND record_id=NEW.${quote(ref.key)} AND column_name='${ref.column}' AND missing_id=NEW.${quote(ref.column)})
          THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='New dangling relationship is not allowed'; END IF;
        END`);
      }
      result.historicalOrphans += orphans.length; result.exceptionalRelations++; continue;
    }
    const name = 'fk_' + createHash('sha256').update(JSON.stringify(ref)).digest('hex').slice(0, 20);
    db.exec(`ALTER TABLE ${quote(ref.table)} ADD CONSTRAINT ${quote(name)} FOREIGN KEY (${ref.tenant ? 'tenant_id,' : ''}${quote(ref.column)}) REFERENCES ${quote(ref.target)} (${ref.tenant ? 'tenant_id,' : ''}id) ON DELETE RESTRICT`);
    result.installed++;
  }
  return result;
}
