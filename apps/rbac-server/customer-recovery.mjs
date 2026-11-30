const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : 0;

// One calendar month in the business time zone (UTC+8), clamped at month end.
export function monthAfter(value) {
  const ms = timestamp(value);
  if (!ms) return undefined;
  const local = new Date(ms + 8 * 3600000);
  const day = local.getUTCDate();
  local.setUTCDate(1);
  local.setUTCMonth(local.getUTCMonth() + 1);
  const last = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
  local.setUTCDate(Math.min(day, last));
  return new Date(local.getTime() - 8 * 3600000).toISOString();
}

export function customerRecovery(state, customer, now = Date.now()) {
  if (customer.type !== 'customer' || customer.status !== 'active' || customer.customerPool === '公海') return undefined;
  // Transfers within a private portfolio do not restart the clock.
  const acquisition = [...(customer.customerAssignments || [])].reverse().find(entry => entry.fromName === '公海' && entry.toName !== '公海');
  const claimedAt = timestamp(acquisition?.at);
  if (!claimedAt || claimedAt > now) return undefined;
  const records = state.hr_records.filter(row => row.tenantId === customer.tenantId && row.customerId === customer.id);
  const signed = records.some(row => row.type === 'biz_contracts' && (
    ['signed','effective','completed','terminated'].includes(row.status) || row.history?.some(entry => entry.action === '确认客户签署')
  ));
  let followedAt = 0;
  for (const row of records) {
    if (row.type === 'biz_salesactivities' && row.status === 'completed' && row.outcome?.trim()) {
      const at = timestamp(row.completedAt);
      if (at >= claimedAt && at <= now) followedAt = Math.max(followedAt, at);
    }
    if (row.type === 'biz_opportunities') for (const entry of row.followups || []) {
      const at = timestamp(entry.at);
      if (entry.content?.trim() && at >= claimedAt && at <= now) followedAt = Math.max(followedAt, at);
    }
  }
  const base = new Date(followedAt || claimedAt).toISOString();
  return { claimedAt: acquisition.at, lastFollowUpAt: followedAt ? base : '', signed, recycleAt: signed ? '' : monthAfter(base) };
}

export function applyCustomerPoolRecovery(store, now = Date.now()) {
  const snapshot = store.load();
  const due = row => { const info = customerRecovery(snapshot, row, now); return info?.recycleAt && timestamp(info.recycleAt) <= now; };
  const tenants = [...new Set(snapshot.resources.filter(due).map(row => row.tenantId))];
  let recovered = 0;
  for (const tenantId of tenants) store.transaction(() => {
    // Same tenant lock used by claiming, signing and completed follow-ups.
    const anchor = snapshot.users.filter(user => user.tenantId === tenantId).map(user => user.id).sort()[0];
    if (store.storage === 'mysql' && anchor) store.db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(anchor);
    const state = store.load();
    for (const row of state.resources.filter(row => row.tenantId === tenantId)) {
      const info = customerRecovery(state, row, now);
      if (!info?.recycleAt || timestamp(info.recycleAt) > now) continue;
      const reason = `未签约且自${info.lastFollowUpAt ? '最后有效跟进' : '捞取'}起一个月未跟进，自动回收；到期时间：${info.recycleAt}`;
      const owner = state.users.find(user => user.id === row.ownerId && user.tenantId === tenantId)?.realName || '原负责人';
      store.put('resources', { ...row, customerPool: '公海', customerRevision: (row.customerRevision || 0) + 1,
        customerAssignments: [...(row.customerAssignments || []), {at:new Date(now).toISOString(),actor:'系统',action:'超期自动回收',fromName:owner,toName:'公海',reason}] });
      store.audit({tenantId,username:'system'}, '客户超期回收', row.id, reason);
      recovered++;
    }
  });
  return recovered;
}
