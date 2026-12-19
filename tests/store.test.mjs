import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore } from '../src/store.ts';

const memoryStorage = () => {
  const map = new Map();
  return {
    getItem: name => map.get(name) ?? null,
    setItem: (name, value) => void map.set(name, value),
    removeItem: name => void map.delete(name),
  };
};
const brokenStorage = () => ({
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('blocked'); },
  removeItem: () => { throw new Error('blocked'); },
});

test('store round-trips values and JSON through a working storage', () => {
  const store = createStore({ storage: memoryStorage() });
  store.set('selected', 'abc');
  assert.equal(store.get('selected'), 'abc');
  store.setJson('scan', { filter: '180f', standard: true });
  assert.deepEqual(store.getJson('scan'), { filter: '180f', standard: true });
  store.remove('selected');
  assert.equal(store.get('selected'), null);
  assert.equal(store.getJson('missing'), null);
});

test('store rejects malformed or non-object JSON', () => {
  const store = createStore({ storage: memoryStorage() });
  store.set('bad', 'not json');
  assert.equal(store.getJson('bad'), null);
  store.set('scalar', '42');
  assert.equal(store.getJson('scalar'), null);
});

test('store degrades once to memory when storage throws', () => {
  const notices = [];
  const store = createStore({ storage: brokenStorage(), onDegraded: () => notices.push('down') });
  store.set('selected', 'abc');
  store.set('auto', 'yes');
  assert.deepEqual(notices, ['down']);
  assert.equal(store.get('selected'), 'abc');
  assert.equal(store.get('auto'), 'yes');
  store.remove('auto');
  assert.equal(store.get('auto'), null);
});

test('store survives a missing storage object entirely', () => {
  const store = createStore({ storage: undefined });
  store.setJson('names', { 'demo-device': 'Piano' });
  assert.deepEqual(store.getJson('names'), { 'demo-device': 'Piano' });
});

test('memoryOnly store never touches the given storage', () => {
  let touched = 0;
  const store = createStore({
    memoryOnly: true,
    storage: {
      getItem: () => { touched++; return null; },
      setItem: () => { touched++; },
      removeItem: () => { touched++; },
    },
  });
  store.set('selected', 'abc');
  store.setJson('cache', [{ id: 'demo-device' }]);
  assert.equal(store.get('selected'), 'abc');
  assert.deepEqual(store.getJson('cache'), [{ id: 'demo-device' }]);
  assert.equal(touched, 0);
});
