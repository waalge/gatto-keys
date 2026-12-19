// Activity log: app-wide event feed.
import { ref } from 'vue';

export interface LogEntry { id: number; text: string }
export const activity = ref<LogEntry[]>([]);
let logId = 0;

export function log(text: string) {
  activity.value.unshift({ id: ++logId, text: `${new Date().toLocaleTimeString()} · ${text}` });
  if (activity.value.length > 100) activity.value.pop();
}
export function clearActivity() { activity.value = []; }
