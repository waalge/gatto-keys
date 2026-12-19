// Unexpected operation failures are logged and shown as dismissible toasts.
import { reason } from '../bluetooth.ts';
import { log } from './activity.ts';
import { toast } from './toast.ts';

export async function run(context: string, fn: () => unknown) {
  try { await fn(); }
  catch (cause) {
    const message = `${context}: ${reason(cause)}`;
    log(message);
    toast(message, 'error');
  }
}
