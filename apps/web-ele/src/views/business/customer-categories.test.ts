import { expect, test } from 'vitest';
import { customerCategory, customerCategoryFilters } from './customer-categories';

test('category constraints survive search overrides and resetting optional filters', () => {
  const draft = { customerPhase: '流失客户', industry: '制造业' };
  expect(customerCategoryFilters('prospects', draft)).toEqual({ customerPhase: '潜在客户', industry: '制造业' });
  expect(customerCategoryFilters('prospects', {})).toEqual({ customerPhase: '潜在客户' });
  expect(draft.customerPhase).toBe('流失客户');
  expect(customerCategoryFilters('won', {})).toEqual({ customerPhase: '合作客户' });
});

test('strategic partners use the existing customer level and retain optional stage filters', () => {
  expect(customerCategoryFilters('partners', { customerLevel: '一般客户', customerPhase: '合作客户' })).toEqual({ customerLevel: '战略客户', customerPhase: '合作客户' });
  expect(customerCategoryFilters('all', { customerLevel: '重点客户' })).toEqual({ customerLevel: '重点客户' });
  expect(customerCategory(undefined).title).toBe('全部客户');
});
