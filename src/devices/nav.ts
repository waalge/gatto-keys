// Device-level routing: the devices page has sub-pages (list | scanner);
// the device page itself is hash-routed (see ../route.ts).
import { ref } from 'vue';

const deviceView = ref<'list' | 'scanner'>('list');

export function openScanner() { deviceView.value = 'scanner'; }
export function closeScanner() { deviceView.value = 'list'; }
export function useDeviceNav() { return { deviceView }; }
