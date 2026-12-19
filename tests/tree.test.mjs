import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { treeHasUuid } from '../src/devices/tree.ts';

test('matches discovered services, characteristics and nested descriptors', () => {
  const tree = [{ service: { uuid: 'service' }, characteristics: [{ characteristic: { uuid: 'characteristic' }, descriptors: [{ uuid: 'descriptor' }] }] }];
  for (const uuid of ['service', 'characteristic', 'descriptor']) assert.equal(treeHasUuid(tree, uuid), true);
  assert.equal(treeHasUuid(tree, 'missing'), false);
});
