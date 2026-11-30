import { describe, expect, it } from 'vitest';
import { dependentClears, statusKeys, optionLabel } from './finance-ui';
describe('finance selection dependencies', () => {
  it('changing a counterparty clears old invoices, advances and allocations, but preserves the amount', () => {
    const value = {
      amount: 500,
      budgetId: 'budget',
      billId: 'bill',
      advanceId: 'loan',
      allocations: [{ billId: 'bill', amount: 200 }],
    };
    expect({ ...value, ...dependentClears('partnerId', value) }).toEqual({
      amount: 500,
      budgetId: 'budget',
      billId: '',
      advanceId: '',
      allocations: [],
    });
    expect(value.allocations).toHaveLength(1);
  });
  it('department and category changes clear only the budget', () => {
    expect(
      dependentClears('deptId', { budgetId: 'old', billId: 'invoice' }),
    ).toEqual({ budgetId: '' });
    expect(dependentClears('date', { budgetId: 'old' })).toEqual({});
  });
  it('shows only statuses belonging to each workflow', () => {
    expect(statusKeys('expenses')).toContain('overdue');
    expect(statusKeys('expenses')).not.toContain('active');
    expect(statusKeys('periods')).toEqual(['open', 'closed']);
  });
  it('distinguishes bank accounts without exposing the full number in option labels', () => {
    expect(
      optionLabel('account', {
        name: '基本户',
        bankName: '示例银行',
        bankNumber: '123456789012',
      }),
    ).toBe('基本户 · 示例银行 · 尾号 9012');
  });
});
