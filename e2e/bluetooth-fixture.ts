import type { Page } from '@playwright/test';

/** Install before navigation. Deliberately omits getDevices to exercise tab-held handles. */
export async function installBluetooth(page: Page) {
  await page.addInitScript(() => {
    const calls = { chooser: [] as any[], connect: [] as string[], discover: 0, read: 0, write: 0, start: 0, stop: 0 };
    const state = { selected: 'a', cancel: false, failConnect: false, empty: false, holdRead: false, holdStart: false };
    let finishRead: (() => void) | undefined;
    let finishStart: (() => void) | undefined;
    function device(id: string) {
      const characteristic = Object.assign(new EventTarget(), {
        uuid: '00002a19-0000-1000-8000-00805f9b34fb',
        properties: { read: true, write: true, notify: true },
        value: new DataView(Uint8Array.of(42).buffer),
        async getDescriptors() { return []; },
        async readValue() {
          calls.read++;
          if (state.holdRead) await new Promise<void>(resolve => { finishRead = resolve; });
          return this.value;
        },
        async writeValueWithResponse(_value: BufferSource) { calls.write++; },
        async startNotifications() {
          calls.start++;
          if (state.holdStart) await new Promise<void>(resolve => { finishStart = resolve; });
          return this;
        },
        async stopNotifications() { calls.stop++; return this; },
      });
      const target = new EventTarget();
      const gatt = {
        connected: false,
        async connect() {
          calls.connect.push(id);
          if (state.failConnect) throw new DOMException('Fixture connect failed', 'NetworkError');
          this.connected = true;
          return this;
        },
        disconnect() { this.connected = false; target.dispatchEvent(new Event('gattserverdisconnected')); },
        async getPrimaryServices() {
          calls.discover++;
          return state.empty ? [] : [{ uuid: '0000180f-0000-1000-8000-00805f9b34fb', async getCharacteristics() { return [characteristic]; } }];
        },
      };
      return Object.assign(target, { id, name: `Fixture ${id.toUpperCase()}`, gatt });
    }
    const devices: Record<string, ReturnType<typeof device>> = { a: device('a'), b: device('b') };
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: {
      async getAvailability() { return true; },
      async requestDevice(options: unknown) {
        calls.chooser.push(options);
        if (state.cancel) throw new DOMException('User cancelled the chooser', 'NotFoundError');
        return devices[state.selected];
      },
    } });
    Object.assign(window, { bluetoothFixture: { calls, state, finishRead: () => finishRead?.(), finishStart: () => finishStart?.() } });
  });
}

export async function fixture(page: Page) {
  return page.evaluate(() => (window as any).bluetoothFixture.calls);
}
