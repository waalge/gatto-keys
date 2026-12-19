import type { CharacteristicEntry, Descriptor, ServiceEntry } from '../bluetooth.ts';
import type { Runtime } from '../runtime.ts';

export type Action = 'read' | 'write' | 'watch';
export interface ActionTarget { deviceId: string; runtime: Runtime; tree: Runtime['tree']; service: ServiceEntry; item: CharacteristicEntry; descriptor?: Descriptor; action: Action }
const targets = new Map<string, ActionTarget>();
let sequence = 0;
// Tokens are intentionally process-local: reloaded URLs cannot bind to a new discovery.
export function actionHref(target: ActionTarget) {
  for (const [token, existing] of targets) {
    if (existing.tree === target.tree && existing.item === target.item && existing.descriptor === target.descriptor && existing.action === target.action) return `#/action/${encodeURIComponent(target.deviceId)}/${token}`;
  }
  const token = `${Date.now().toString(36)}-${(++sequence).toString(36)}`;
  targets.set(token, target);
  return `#/action/${encodeURIComponent(target.deviceId)}/${token}`;
}
export function actionTarget(deviceId: string, token: string) {
  const target = targets.get(token);
  return target?.deviceId === deviceId ? target : undefined;
}
export function isLive(target: ActionTarget) {
  return target.runtime.state === 'connected' && target.runtime.tree === target.tree && target.tree.includes(target.service) && target.service.characteristics.includes(target.item) && (!target.descriptor || target.item.descriptors.includes(target.descriptor));
}
