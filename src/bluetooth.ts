import assigned from './assigned-numbers.mjs';

const base = '-0000-1000-8000-00805f9b34fb';
export const key = 'gatto.device-manager.selected';
export const properties = ['broadcast', 'read', 'writeWithoutResponse', 'write', 'notify', 'indicate', 'authenticatedSignedWrites', 'reliableWrite', 'writableAuxiliaries'] as const satisfies readonly (keyof BluetoothCharacteristicProperties)[];

export interface Descriptor { readonly uuid: string; readValue(): Promise<DataView> }
export interface Characteristic extends EventTarget, Descriptor {
  readonly properties: Partial<BluetoothCharacteristicProperties>;
  readonly value?: DataView;
  getDescriptors(): Promise<Descriptor[]>;
  startNotifications?(): Promise<unknown>;
  stopNotifications?(): Promise<unknown>;
  writeValueWithResponse?(bytes: BufferSource): Promise<void>;
  writeValueWithoutResponse?(bytes: BufferSource): Promise<void>;
}
export interface Service {
  readonly uuid: string;
  getCharacteristics(): Promise<Characteristic[]>;
}
export interface Server {
  readonly connected: boolean;
  connect(): Promise<Server>;
  disconnect(): void;
  getPrimaryServices(): Promise<Service[]>;
}
export interface Device extends EventTarget {
  readonly id: string;
  readonly name?: string;
  readonly gatt?: Server;
  forget?(): Promise<void>;
  watchAdvertisements?(options?: WatchAdvertisementsOptions): Promise<void>;
}
export interface Adapter {
  requestDevice(options: RequestDeviceOptions): Promise<Device>;
  getDevices?(): Promise<Device[]>;
  getAvailability?(): Promise<boolean>;
  addEventListener?: EventTarget['addEventListener'];
  removeEventListener?: EventTarget['removeEventListener'];
}
export type CharacteristicEntry = { characteristic: Characteristic; descriptors: Descriptor[]; error?: string };
export type ServiceEntry = { service: Service; characteristics: CharacteristicEntry[]; error?: string };
export type State = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'failed';
export type Kind = keyof typeof assigned;
export const numbers: Record<Kind, Record<string, { name: string; id?: string }>> = assigned;
export const reason = (error: unknown) => error instanceof Error ? `${error.name}: ${error.message}` : String(error);

export function uuid(input: string) {
  const value = input.trim().toLowerCase();
  const short = /^(?:0x)?([0-9a-f]{4}|[0-9a-f]{8})$/.exec(value);
  if (short) return short[1].padStart(8, '0') + base;
  if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)) return value;
  throw new Error(`Invalid UUID: ${input}`);
}

export function lookup(value: string, kind: Kind) {
  const normalized = uuid(value);
  if (!normalized.startsWith('0000') || !normalized.endsWith(base)) return undefined;
  const short = normalized.slice(4, 8);
  return numbers[kind][short] ?? (kind === 'service' ? numbers.member[short] : undefined);
}

export function describe(input: string | number, kind: Kind) {
  const value = uuid(typeof input === 'number' ? input.toString(16).padStart(input <= 0xffff ? 4 : 8, '0') : input);
  const row = lookup(value, kind);
  return row ? [row.name, row.id, value].filter(Boolean).join(' · ') : value;
}

// Title-first labelling: pretty name for the summary, technical reference
// (id + uuid) revealed on expansion, known = an assigned-numbers entry exists.
// Reverse lookup: the assigned-numbers entry (if any) for a UUID value.
export function findNumber(value: string) {
  const target = uuid(value);
  for (const kind of Object.keys(numbers) as Kind[]) {
    for (const [short, row] of Object.entries(numbers[kind])) {
      if (uuid(short) === target) return { kind, short, name: row.name, id: row.id, uuid: target };
    }
  }
  return null;
}

export function labelParts(input: string | number, kind: Kind) {
  const value = uuid(typeof input === 'number' ? input.toString(16).padStart(input <= 0xffff ? 4 : 8, '0') : input);
  const row = lookup(value, kind);
  return { name: row?.name ?? value, id: row?.id, uuid: value, known: !!row };
}

export function chooserOptions({ filter = '', extra = '', standard = false } = {}): RequestDeviceOptions {
  const services = filter.split(/[\s,]+/).filter(Boolean).map(uuid);
  const optional = extra.split(/[\s,]+/).filter(Boolean).map(uuid);
  if (standard) optional.push(...Object.keys(assigned.service).map(uuid));
  // A UUID in another OR filter is not a grant if only this device's filter matches.
  const optionalServices = [...new Set(optional)];
  return {
    ...(services.length ? { filters: [...new Set(services)].map(value => ({ services: [value] })) } : { acceptAllDevices: true }),
    optionalServices,
  };
}

export function hex(value: DataView | Uint8Array) {
  const bytes = value instanceof DataView ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : value;
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join(' ');
}

export function parseHex(value: string) {
  const digits = value.replace(/\s+/g, '');
  if (!/^(?:[\da-f]{2})+$/i.test(digits)) throw new Error('Enter complete hex bytes, e.g. 01 ff.');
  return Uint8Array.from(digits.match(/../g) ?? [], pair => Number.parseInt(pair, 16));
}

export async function discover(server: Server, active = () => true) {
  const tree: ServiceEntry[] = [];
  for (const service of await server.getPrimaryServices()) {
    if (!active()) break;
    const entry: ServiceEntry = { service, characteristics: [] };
    tree.push(entry);
    try {
      for (const characteristic of await service.getCharacteristics()) {
        if (!active()) break;
        const item: CharacteristicEntry = { characteristic, descriptors: [] };
        entry.characteristics.push(item);
        try { item.descriptors = await characteristic.getDescriptors(); }
        catch (error) { item.error = reason(error); }
      }
    } catch (error) { entry.error = reason(error); }
  }
  return tree;
}

export class DeviceSession {
  device: Device | null = null;
  state: State = 'idle';
  server: Server | null = null;
  busy = false;
  readonly onChange: (state: State) => void;
  #epoch = 0;
  #cleanup = new Set<() => void>();

  constructor(onChange: (state: State) => void) { this.onChange = onChange; }

  #emit(state: State) {
    this.state = state;
    this.onChange(state);
  }

  #dropped = () => {
    this.#clear();
    this.#emit('disconnected');
  };

  #clear() {
    this.#epoch++;
    for (const cleanup of this.#cleanup) cleanup();
    this.#cleanup.clear();
    this.device?.removeEventListener('gattserverdisconnected', this.#dropped);
    this.server = null;
  }

  disconnect() {
    this.#clear();
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    this.#emit(this.device ? 'disconnected' : 'idle');
  }

  async connect(device: Device) {
    if (this.busy) throw new Error('A connection attempt is already pending.');
    if (!device?.gatt) throw new Error('This device has no accessible GATT server.');
    this.disconnect();
    this.device = device;
    this.busy = true;
    const epoch = this.#epoch;
    device.addEventListener('gattserverdisconnected', this.#dropped);
    this.#emit('connecting');
    try {
      const server = await device.gatt.connect();
      if (epoch !== this.#epoch) { if (server.connected) server.disconnect(); return; }
      this.server = server;
      this.state = 'connected';
    } catch (error) {
      if (epoch === this.#epoch) {
        this.#clear();
        this.state = 'failed';
        throw error;
      }
    } finally {
      this.busy = false;
      this.onChange(this.state);
    }
  }

  async inspect() {
    const server = this.server;
    if (!server) throw new Error('Connect to a device first.');
    const epoch = this.#epoch;
    try {
      const tree = await discover(server, () => epoch === this.#epoch);
      return epoch === this.#epoch ? tree : null;
    } catch (error) {
      if (epoch === this.#epoch) throw error;
      return null;
    }
  }

  async subscribe(characteristic: Characteristic, listener: EventListener) {
    if (!this.server) throw new Error('Connect to a device first.');
    if (!characteristic.startNotifications || !characteristic.stopNotifications) throw new Error('Subscriptions are unavailable.');
    const epoch = this.#epoch;
    const event = 'characteristicvaluechanged';
    const cleanup = () => characteristic.removeEventListener(event, listener);
    this.#cleanup.add(cleanup);
    characteristic.addEventListener(event, listener);
    try {
      await characteristic.startNotifications();
      if (epoch !== this.#epoch) return null;
    } catch (error) {
      cleanup();
      this.#cleanup.delete(cleanup);
      throw error;
    }
    return async () => {
      if (epoch === this.#epoch) await characteristic.stopNotifications?.();
      cleanup();
      this.#cleanup.delete(cleanup);
    };
  }
}
