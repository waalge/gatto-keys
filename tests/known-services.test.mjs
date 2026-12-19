import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computed } from 'vue';
import { createStore } from '../src/store.ts';
import { createKnownServices, knownServicesKey } from '../src/devices/known-services.ts';

const storage = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value), removeItem: key => void values.delete(key) };
};
const battery = '0000180f-0000-1000-8000-00805f9b34fb';

test('associations normalize, deduplicate, persist, and remain device scoped', () => {
  const backing = storage();
  const known = createKnownServices(createStore({ storage: backing }));
  const observed = computed(() => known.list('a'));
  assert.deepEqual(observed.value, []);
  known.add('a', ' 0X180F ');
  known.add('a', battery.toUpperCase());
  known.add('b', '180f');
  assert.deepEqual(observed.value, [battery]);
  const copy = known.list('a');
  copy.pop();
  assert.deepEqual(known.list('a'), [battery]);
  assert.throws(() => known.add('a', 'bad uuid'), /Invalid UUID/);
  assert.throws(() => known.add('', '180f'), /Device ID/);
  const reloaded = createKnownServices(createStore({ storage: backing }));
  assert.deepEqual(reloaded.list('a'), [battery]);
  reloaded.remove('a', '180F');
  assert.deepEqual(reloaded.list('a'), []);
  assert.deepEqual(reloaded.list('b'), [battery]);
  reloaded.clear('b');
  assert.equal(backing.getItem(knownServicesKey), null);
});

test('malformed persisted data is ignored without discarding valid associations', () => {
  const backing = storage();
  backing.setItem(knownServicesKey, JSON.stringify([null, {}, { id: 5, services: ['180f'] }, { id: 'a', services: ['180f', 3, 'wrong'] }, { id: 'a', services: [battery] }, { id: '__proto__', services: ['180f'] }]));
  const known = createKnownServices(createStore({ storage: backing }));
  assert.deepEqual(known.list('a'), [battery]);
  assert.deepEqual(known.list('__proto__'), [battery]);
  backing.setItem(knownServicesKey, '{bad');
  assert.deepEqual(createKnownServices(createStore({ storage: backing })).list('a'), []);
  backing.setItem(knownServicesKey, '{}');
  assert.deepEqual(createKnownServices(createStore({ storage: backing })).list('a'), []);
});

test('memory-only and blocked stores work without persisting to shared storage', () => {
  const backing = storage();
  const demo = createKnownServices(createStore({ storage: backing, memoryOnly: true }));
  demo.add('a', '180f');
  assert.deepEqual(demo.list('a'), [battery]);
  assert.equal(backing.getItem(knownServicesKey), null);
  const broken = { getItem() { throw Error(); }, setItem() { throw Error(); }, removeItem() { throw Error(); } };
  const known = createKnownServices(createStore({ storage: broken }));
  known.add('a', '180f');
  assert.deepEqual(known.list('a'), [battery]);
  known.clear('a');
  assert.deepEqual(known.list('a'), []);
});
