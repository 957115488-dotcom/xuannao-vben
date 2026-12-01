/* oxlint-disable vitest/no-import-node-test -- Node test runner. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server.mjs';
import { fullFields } from '../engine.mjs';
import {
  prepareCustomerUpdate,
  saveCustomerUpdate,
} from '../assistant-update.mjs';
test('existing customer updates preserve ownership and contacts, reject races and revoked permissions, and replay safely', () => {
  const { store } = createApp({ dbPath: ':memory:' });
  try {
    const state = store.load(),
      actor = state.users.find((u) => u.username === 'jack');
    const role = state.roles.find((r) => r.id === 'staff');
    role.policies.customer = {
      scope: 'self',
      actions: ['read', 'update'],
      fields: fullFields(),
    };
    store.put('roles', role);
    const row = state.resources.find(
      (r) => r.type === 'customer' && r.ownerId === actor.id,
    );
    const { customer } = prepareCustomerUpdate(store.load(), actor, row.name, [
      'name',
      'address',
    ]);
    const requestId = randomUUID(),
      payload = { address: '已核实的新地址' };
    saveCustomerUpdate(store, actor, customer, payload, requestId);
    const saved = store.load().resources.find((r) => r.id === row.id);
    assert.equal(saved.address, payload.address);
    assert.equal(saved.ownerId, row.ownerId);
    assert.deepEqual(saved.contacts, row.contacts);
    assert.equal(
      saveCustomerUpdate(store, actor, customer, payload, requestId).replayed,
      true,
    );
    assert.throws(
      () =>
        saveCustomerUpdate(
          store,
          actor,
          customer,
          { address: '另一个地址' },
          randomUUID(),
        ),
      { status: 409 },
    );
    const fresh = prepareCustomerUpdate(store.load(), actor, row.name, [
      'name',
      'address',
    ]).customer;
    role.policies.customer.actions = ['read'];
    store.put('roles', role);
    assert.throws(
      () =>
        saveCustomerUpdate(
          store,
          actor,
          fresh,
          { address: '越权地址' },
          randomUUID(),
        ),
      { status: 403 },
    );
    assert.equal(
      store.load().resources.find((r) => r.id === row.id).address,
      payload.address,
    );
  } finally {
    store.close();
  }
});

test('contact intake appends or merges one contact without replacing the list or company channels', () => {
  const { store } = createApp({ dbPath: ':memory:' });
  try {
    const state = store.load(),
      actor = state.users.find((u) => u.username === 'jack'),
      role = state.roles.find((r) => r.id === 'staff');
    role.policies.customer = {
      scope: 'self',
      actions: ['read', 'update'],
      fields: fullFields(),
    };
    store.put('roles', role);
    const row = state.resources.find(
      (r) => r.type === 'customer' && r.ownerId === actor.id,
    );
    row.contacts = [
      {
        name: '原联系人',
        phone: '原电话',
        email: 'old@example.com',
        role: '付款',
      },
    ];
    store.put('resources', row);
    const fresh = () =>
      prepareCustomerUpdate(store.load(), actor, row.name, ['name']).customer;
    const payload = {
      contacts: [
        { name: '刘先生', phone: '15688885555', email: '15688885555@163.com' },
      ],
    };
    const requestId = randomUUID(),
      draft = fresh();
    saveCustomerUpdate(store, actor, draft, payload, requestId);
    saveCustomerUpdate(store, actor, draft, payload, requestId);
    let saved = store.load().resources.find((r) => r.id === row.id);
    assert.equal(saved.contacts.length, 2);
    assert.deepEqual(saved.contacts[0], row.contacts[0]);
    assert.deepEqual(saved.contacts[1], payload.contacts[0]);
    assert.equal(saved.phone, row.phone);
    assert.equal(saved.email, row.email);
    saveCustomerUpdate(
      store,
      actor,
      fresh(),
      { contacts: [{ name: '刘先生', position: '经理' }] },
      randomUUID(),
    );
    saved = store.load().resources.find((r) => r.id === row.id);
    assert.equal(saved.contacts.length, 2);
    assert.equal(saved.contacts[1].email, '15688885555@163.com');
    assert.equal(saved.contacts[1].position, '经理');
    assert.throws(
      () =>
        saveCustomerUpdate(
          store,
          actor,
          fresh(),
          { contacts: [{ name: '另一个人', phone: '15688885555' }] },
          randomUUID(),
        ),
      { status: 409 },
    );
    const before = fresh();
    role.policies.customer.fields.contacts.write = false;
    store.put('roles', role);
    assert.throws(
      () => saveCustomerUpdate(store, actor, before, payload, randomUUID()),
      { status: 403 },
    );
  } finally {
    store.close();
  }
});
