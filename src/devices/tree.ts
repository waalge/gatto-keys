import type { ServiceEntry } from '../bluetooth.ts';

// Match only what was actually discovered, including descriptors nested under characteristics.
export function treeHasUuid(tree: ServiceEntry[], target: string) {
  return tree.some(entry => entry.service.uuid === target || entry.characteristics.some(item =>
    item.characteristic.uuid === target || item.descriptors.some(descriptor => descriptor.uuid === target)));
}
