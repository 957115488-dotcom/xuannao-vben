import { expect, test } from 'vitest';
import { completePolicies } from './policy-model';

test('partial legacy roles retain grants while new modules and fields stay denied', () => {
  const defaults = { project: { actions: [], scope: 'none', deptIds: [], fields: { name: { read: 'hidden' as const, write: false }, cost: { read: 'hidden' as const, write: false } } }, customer: { actions: [], scope: 'none', deptIds: [], fields: {} } };
  const saved = { project: { actions: ['read'], scope: 'self', deptIds: [], fields: { name: { read: 'full' as const, write: false } } } };
  const result = completePolicies(defaults, saved);
  expect(result.project!.fields.name).toEqual(saved.project.fields.name);
  expect(result.project!.fields.cost).toEqual({ read: 'hidden', write: false });
  expect(result.customer!.actions).toEqual([]);
  result.project!.actions.push('update'); result.project!.fields.name!.write = true;
  expect(saved.project.actions).toEqual(['read']);
  expect(saved.project.fields.name.write).toBe(false);
  expect(defaults.project.fields.name.read).toBe('hidden');
});
