// Classify only permission-projected fields, never infer hidden stage/level values.
export function matchesCustomerPoolCategory(fields, category) {
  const readable = key => Object.hasOwn(fields, key) && fields[key] !== '***';
  const quality = ['重点客户', '战略客户'].includes(fields.customerLevel);
  if (category === 'all') return true;
  if (category === 'won') return readable('customerPhase') && fields.customerPhase === '合作客户';
  if (category === 'quality') return readable('customerLevel') && quality;
  if (category === 'general') return readable('customerPhase') && readable('customerLevel') && fields.customerPhase !== '合作客户' && !quality;
  return false;
}
