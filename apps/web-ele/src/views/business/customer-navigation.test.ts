import { beforeEach, expect, test } from 'vitest';
import { consumeCustomerReturn, customerReturn } from './customer-navigation';

beforeEach(() => Object.assign(customerReturn, { from: '/business/customer/contacts?q=华辰', target: '/business/sales/contracts', recordId: 'customer-1', tab: 'contracts', pending: true }));

test('return restores the customer and tab only at the originating list, once', () => {
  expect(consumeCustomerReturn('/business/customer/customers/all')).toBeUndefined();
  expect(customerReturn.pending).toBe(true);
  expect(consumeCustomerReturn('/business/customer/contacts')).toEqual({id:'customer-1',tab:'contracts'});
  expect(consumeCustomerReturn('/business/customer/contacts')).toBeUndefined();
  expect(customerReturn.from).toBe('/business/customer/contacts?q=华辰');
});

test('ordinary navigation does not reopen a previous customer', () => {
  customerReturn.pending = false;
  expect(consumeCustomerReturn('/business/customer/contacts')).toBeUndefined();
});
