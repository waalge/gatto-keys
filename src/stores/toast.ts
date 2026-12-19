import { ref } from 'vue';

type Toast = { id: number; message: string; kind: 'error' | 'success' };
export const toasts = ref<Toast[]>([]);
let nextId = 0;

export function dismissToast(id: number) {
  toasts.value = toasts.value.filter(toast => toast.id !== id);
}

export function toast(message: string, kind: Toast['kind'] = 'success') {
  const id = ++nextId;
  toasts.value.push({ id, message, kind });
  // Errors remain available until dismissed; confirmations are transient.
  if (kind === 'success') setTimeout(() => dismissToast(id), 5000);
}
