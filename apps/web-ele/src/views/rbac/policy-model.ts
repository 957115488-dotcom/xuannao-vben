import type { Policy } from '#/api/rbac';

/** New fields default to hidden; existing grants are preserved in an independent edit copy. */
export function completePolicies(defaults: Record<string, Policy>, saved: Record<string, Policy> = {}): Record<string, Policy> {
  const result = JSON.parse(JSON.stringify({ ...defaults, ...saved })) as Record<string, Policy>;
  for (const [type, fallback] of Object.entries(defaults)) {
    const policy = result[type]!;
    result[type] = { ...fallback, ...policy, actions: [...(policy.actions || [])], deptIds: [...(policy.deptIds || [])], fields: { ...JSON.parse(JSON.stringify(fallback.fields)), ...policy.fields } };
  }
  return result;
}
