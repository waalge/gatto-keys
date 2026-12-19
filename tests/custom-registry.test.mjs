import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customRegistrySources, matchCustomRegistry, suggestionsForName, suggestionsForServices } from '../src/custom-registry.mjs';

const service = '53527aa4-29f7-ae11-4e74-997334782568';
const write = 'ee684b1a-1e9b-ed3e-ee55-f894667e92ac';
const notify = '654b749c-e37f-ae1f-ebab-40ca133e3690';

test('source is versioned and pinned to baseus-desktop evidence', () => {
  const [source] = customRegistrySources;
  assert.equal(source.schemaVersion, 1);
  assert.equal(source.source.revision, 'afa90bd436273d9e75af175b10a7871f35b1fb62');
  assert.equal(source.source.url, `https://github.com/elaxptr/baseus-desktop/blob/${source.source.revision}/crates/baseus-protocol/src/types.rs`);
  assert.equal(source.entries.length, 3);
  assert.deepEqual(source.firmware, { scope: 'unspecified', source: source.source.url });
  assert.deepEqual(source.models.map(model => model.id), ['baseus-bp1-pro-anc', 'baseus-bp1-ultra', 'baseus-bc1', 'baseus-mc1']);
  assert.ok(source.models.every(model => model.serviceUuids.every(uuid => source.entries.some(entry => entry.kind === 'service' && entry.uuid === uuid))));
});

test('matches shared service and characteristic roles by kind and parent, ignoring UUID case', () => {
  assert.equal(matchCustomRegistry('service', service.toUpperCase())[0].entry.name, 'Baseus shared BLE control service');
  assert.equal(matchCustomRegistry('characteristic', write.toUpperCase(), service.toUpperCase())[0].entry.name, 'Baseus BLE write characteristic');
  assert.equal(matchCustomRegistry('characteristic', notify, service)[0].entry.name, 'Baseus BLE notify characteristic');
  assert.deepEqual(matchCustomRegistry('service', notify), []);
});

test('name suggestions use all and only upstream advertising aliases', () => {
  for (const name of ['Bass BP1 Pro', 'Bass BP1 Pro ANC', 'Baseus Bass BP1 Pro', 'Baseus Bass BP1 Pro ANC', 'Bass BC1', 'Baseus Bass BC1', 'Bowie MC1', 'Baseus Bowie MC1']) {
    const result = suggestionsForName(` ${name.toUpperCase()} `);
    assert.equal(result.length, 1, name);
    assert.deepEqual(result[0].services, [service]);
    assert.deepEqual(Object.keys(result[0]), ['id', 'name', 'source', 'sourceUrl', 'services']);
  }
  for (const name of ['BP1 Pro', 'Bass BP1 Ultra', 'BP1 Ultra', 'Bass EP10 NC', 'other bp1 pro', '', null]) {
    assert.deepEqual(suggestionsForName(name), [], String(name));
  }
});

test('suggestions are model-specific and service matches preserve ambiguity', () => {
  const pro = suggestionsForName('Bass BP1 Pro')[0];
  const bc1 = suggestionsForName('Bass BC1')[0];
  const mc1 = suggestionsForName('Bowie MC1')[0];
  assert.deepEqual([pro.id, bc1.id, mc1.id], ['baseus-bp1-pro-anc', 'baseus-bc1', 'baseus-mc1']);
  const results = suggestionsForServices([service.toUpperCase(), service, notify]);
  assert.deepEqual(results.map(result => result.id), ['baseus-bp1-pro-anc', 'baseus-bp1-ultra', 'baseus-bc1', 'baseus-mc1']);
  assert.deepEqual(results[0], pro);
  assert.deepEqual(results[2], bc1);
  assert.deepEqual(results[3], mc1);
  assert.ok(results.every(result => !result.name.includes('EP10')));
  for (const input of [null, service, [], [notify], [` ${service}`], ['53527aa4'], [null]]) {
    assert.deepEqual(suggestionsForServices(input), []);
  }
  assert.equal(suggestionsForServices([null, service]).length, 4);
});

test('does not guess based on invalid, missing, mismatched, or unrelated inputs', () => {
  assert.deepEqual(matchCustomRegistry('service', write), []);
  assert.deepEqual(matchCustomRegistry('characteristic', write), []);
  assert.deepEqual(matchCustomRegistry('characteristic', write, notify), []);
  assert.deepEqual(matchCustomRegistry('service', ` ${service}`), []);
  assert.deepEqual(matchCustomRegistry('service', null), []);
  assert.deepEqual(matchCustomRegistry('descriptor', service), []);
});
