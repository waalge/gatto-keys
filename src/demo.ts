import { chooserOptions, uuid, type Adapter, type Characteristic, type Device, type Service } from './bluetooth.ts';

const custom = 'a8a00001-27a3-4e0d-9225-6bb821b00100';
const data = (bytes: Iterable<number>) => new DataView(Uint8Array.from(bytes).buffer);
const ascii = (text: string) => [...text].map(char => char.charCodeAt(0));

export interface DemoAdapter extends Adapter {
  candidates(options: RequestDeviceOptions): Device[];
  grant(target: Device, options: RequestDeviceOptions): void;
  scan(appear: (device: Device) => void, done: () => void, options: RequestDeviceOptions, signal?: AbortSignal): void;
}

interface Spec {
  id: string;
  name: string;
  delay: number;
  rssi: number;
  advertised: string[];
  services: Service[];
  onDisconnect?(): void;
}

export function createDemo(): DemoAdapter {
  const grantedIds = new Set<string>();

  // -- demo piano: battery telemetry + writable scratch -------------------
  let telemetryTimer: ReturnType<typeof setInterval> | undefined;
  const telemetryEvents = new EventTarget();
  const telemetry = Object.assign(telemetryEvents, {
    uuid: uuid('2a19'), properties: { read: true, notify: true }, value: data([87]),
    async readValue() { return this.value; },
    async getDescriptors() {
      return [{ uuid: uuid('2901'), async readValue() { return data([0x25]); } }];
    },
    async startNotifications() {
      telemetryTimer = setInterval(() => {
        this.value = data([Math.max(1, this.value.getUint8(0) - 1)]);
        telemetryEvents.dispatchEvent(new Event('characteristicvaluechanged'));
      }, 2500);
    },
    async stopNotifications() { clearInterval(telemetryTimer); },
  });
  const scratch = Object.assign(new EventTarget(), {
    uuid: 'a8a00002-27a3-4e0d-9225-6bb821b00100', properties: { read: true, write: true, writeWithoutResponse: true },
    value: data(ascii('GATTO')),
    async getDescriptors() { return []; },
    async readValue() { return this.value; },
    async writeValueWithResponse(bytes: BufferSource) {
      this.value = data(ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes));
    },
    async writeValueWithoutResponse(bytes: BufferSource) { await this.writeValueWithResponse(bytes); },
  });

  // -- demo collar: heart-rate measurement + device information ----------
  let pulseTimer: ReturnType<typeof setInterval> | undefined;
  const pulseEvents = new EventTarget();
  const pulse = Object.assign(pulseEvents, {
    uuid: uuid('2a37'), properties: { read: true, notify: true }, value: data([0, 118]),
    async readValue() { return this.value; },
    async getDescriptors() { return []; },
    async startNotifications() {
      pulseTimer = setInterval(() => {
        this.value = data([0, 116 + Math.round(Math.sin(Date.now() / 4000) * 8)]);
        pulseEvents.dispatchEvent(new Event('characteristicvaluechanged'));
      }, 1500);
    },
    async stopNotifications() { clearInterval(pulseTimer); },
  });
  const bodyLocation = Object.assign(new EventTarget(), {
    uuid: uuid('2a38'), properties: { read: true }, value: data([0x03]),
    async readValue() { return this.value; },
    async getDescriptors() { return []; },
  });
  const manufacturer = Object.assign(new EventTarget(), {
    uuid: uuid('2a29'), properties: { read: true }, value: data(ascii('Gatto Labs')),
    async readValue() { return this.value; },
    async getDescriptors() { return []; },
  });

  function makePeripheral(spec: Spec): Device & { advertised: string[]; delay: number; grant(options?: RequestDeviceOptions): void } {
    const device = new EventTarget();
    let visible: string[] = [];
    const gatt = {
      connected: false,
      async connect() { this.connected = true; return this; },
      disconnect() {
        if (!this.connected) return;
        spec.onDisconnect?.();
        this.connected = false;
        device.dispatchEvent(new Event('gattserverdisconnected'));
      },
      async getPrimaryServices() { return spec.services.filter(service => visible.includes(service.uuid)); },
    };
    return Object.assign(device, {
      id: spec.id, name: spec.name, gatt, advertised: spec.advertised, delay: spec.delay,
      grant(options: RequestDeviceOptions) {
        grantedIds.add(spec.id);
        const optional = (options as { optionalServices?: BluetoothServiceUUID[] }).optionalServices ?? [];
        const filterServices = 'filters' in options ? options.filters.flatMap(filter => filter.services ?? []) : [];
        visible = [...new Set([...visible, ...optional, ...filterServices].map(String))];
      },
      async forget() { gatt.disconnect(); grantedIds.delete(spec.id); visible = []; },
      async watchAdvertisements({ signal }: WatchAdvertisementsOptions = {}) {
        const timer = setTimeout(() => {
          device.dispatchEvent(Object.assign(new Event('advertisementreceived'), {
            name: spec.name, rssi: spec.rssi, txPower: 0, uuids: spec.advertised,
            manufacturerData: new Map(), serviceData: new Map(),
          }));
        }, spec.delay * 3);
        signal?.addEventListener('abort', () => clearTimeout(timer), { once: true });
      },
    });
  }

  const piano = makePeripheral({
    id: 'demo-device', name: 'Gatto demo piano', delay: 700, rssi: -54,
    advertised: [uuid('180f'), custom],
    services: [
      { uuid: uuid('180f'), async getCharacteristics() { return [telemetry]; } },
      { uuid: custom, async getCharacteristics() { return [scratch]; } },
    ],
    onDisconnect: () => telemetry.stopNotifications(),
  });
  const collar = makePeripheral({
    id: 'demo-collar', name: 'Gatto demo collar', delay: 2000, rssi: -67,
    advertised: [uuid('180d'), uuid('180a')],
    services: [
      { uuid: uuid('180d'), async getCharacteristics() { return [pulse, bodyLocation]; } },
      { uuid: uuid('180a'), async getCharacteristics() { return [manufacturer]; } },
    ],
    onDisconnect: () => pulse.stopNotifications(),
  });
  const peripherals = [piano, collar];
  const matches = (target: { advertised: string[] }, options: RequestDeviceOptions) =>
    'filters' in options
      ? options.filters.some(filter => (filter.services ?? []).every(value => target.advertised.includes(String(value))))
      : true;

  return {
    async getAvailability() { return true; },
    async getDevices() { return peripherals.filter(entry => grantedIds.has(entry.id)); },
    async requestDevice(options = chooserOptions({ standard: true, extra: custom })) {
      const found = peripherals.filter(entry => matches(entry, options));
      if (!found.length) throw new DOMException('No matching demo device', 'NotFoundError');
      found[0].grant(options);
      return found[0];
    },
    candidates(options: RequestDeviceOptions) { return peripherals.filter(entry => matches(entry, options)); },
    grant(target: Device, options: RequestDeviceOptions) { peripherals.find(entry => entry.id === target.id)?.grant(options); },
    scan(appear, done, options, signal) {
      const found = peripherals.filter(entry => matches(entry, options));
      const timers = found.map(entry => setTimeout(() => appear(entry), entry.delay));
      const end = setTimeout(done, (found.length ? Math.max(...found.map(entry => entry.delay)) : 0) + 400);
      signal?.addEventListener('abort', () => { timers.forEach(clearTimeout); clearTimeout(end); }, { once: true });
    },
  };
}
