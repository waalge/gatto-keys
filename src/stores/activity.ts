// Local, bounded activity history and diagnostic export. Never uploaded by the app.
import { ref } from 'vue';
import { adapter, demo } from '../adapter.ts';
import type { Device } from '../bluetooth.ts';

type DiagnosticValue = string | number | boolean | null | readonly DiagnosticValue[] | DiagnosticDetails;
export interface DiagnosticDetails { readonly [key: string]: DiagnosticValue }
interface LogEntry { id: number; at: string; text: string; details?: DiagnosticDetails }

const limit = 500;
const startedAt = new Date().toISOString();
const aliases = new Map<string, string>();
export const activity = ref<LogEntry[]>([]);
export const droppedActivity = ref(0);
let clearedAt: string | null = null;
let logId = 0;
let attemptId = 0;

export function deviceDetails(target: Device | null): DiagnosticDetails {
  if (!target) return { device: null };
  const alias = aliases.get(target.id) ?? `device-${aliases.size + 1}`;
  aliases.set(target.id, alias);
  return { device: alias, name: target.name || null };
}

export function errorDetails(cause: unknown): DiagnosticDetails {
  return cause instanceof Error
    ? { errorName: cause.name, errorMessage: cause.message }
    : { errorName: null, errorMessage: String(cause) };
}

export function log(text: string, details?: DiagnosticDetails) {
  activity.value.unshift({ id: ++logId, at: new Date().toISOString(), text, details });
  if (activity.value.length > limit) {
    activity.value.pop();
    droppedActivity.value++;
  }
}

export function beginActivity(action: string, details: DiagnosticDetails = {}) {
  const attempt = ++attemptId;
  const start = performance.now();
  log(`${action}: started.`, { ...details, action, attempt, outcome: 'started' });
  return (outcome: 'completed' | 'failed' | 'blocked' | 'interrupted', result: DiagnosticDetails = {}) => {
    log(`${action}: ${outcome}.`, { ...details, ...result, action, attempt, outcome, elapsedMs: Math.round(performance.now() - start) });
  };
}

export function clearActivity() {
  activity.value = [];
  droppedActivity.value = 0;
  clearedAt = new Date().toISOString();
}

export function diagnosticReport() {
  return {
    schemaVersion: 1,
    build: import.meta.env.VITE_BUILD_REVISION || (import.meta.env.DEV ? 'development' : 'local build'),
    startedAt, clearedAt, exportedAt: new Date().toISOString(),
    environment: {
      demo, secureContext: isSecureContext, userAgent: navigator.userAgent,
      webBluetoothPresent: !!navigator.bluetooth,
      supportsAvailabilityCheck: !!adapter?.getAvailability,
      supportsGrantedDeviceList: !!adapter?.getDevices,
      serviceWorkerControlled: !!navigator.serviceWorker?.controller,
    },
    droppedEntries: droppedActivity.value,
    events: [...activity.value].reverse(),
  };
}
