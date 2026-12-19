// Bluetooth environment: demo flag + adapter singletons, shared app-wide.
import type { Adapter } from './bluetooth.ts';
import { createDemo, type DemoAdapter } from './demo.ts';

export const demo = new URLSearchParams(location.search).has('demo');
export const demoAdapter: DemoAdapter | undefined = demo ? createDemo() : undefined;
export const adapter: Adapter | undefined = demoAdapter ?? navigator.bluetooth;
