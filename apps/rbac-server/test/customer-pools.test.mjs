import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesCustomerPoolCategory as matches } from '../customer-pools.mjs';

test('ordinary excludes won and high-quality customers, while won and quality can overlap', () => {
  assert(matches({customerPhase:'潜在客户',customerLevel:'一般客户'},'general'));
  assert(!matches({customerPhase:'合作客户',customerLevel:'一般客户'},'general'));
  assert(!matches({customerPhase:'潜在客户',customerLevel:'重点客户'},'general'));
  const strategic = {customerPhase:'合作客户',customerLevel:'战略客户'};
  assert(matches(strategic,'won'));
  assert(matches(strategic,'quality'));
  assert(!matches(strategic,'general'));
  assert(matches({customerPhase:'',customerLevel:''},'general'));
});

test('hidden or masked classification fields cannot be inferred through category membership', () => {
  assert(!matches({customerLevel:'一般客户'},'general'));
  assert(!matches({customerPhase:'潜在客户'},'general'));
  assert(!matches({customerPhase:'***',customerLevel:'一般客户'},'general'));
  assert(!matches({customerPhase:'潜在客户',customerLevel:'***'},'general'));
  assert(!matches({},'won'));
  assert(!matches({},'quality'));
  assert(matches({},'all'));
});
