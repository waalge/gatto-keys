// Shared runtime vocabulary for the device pages: the per-device session
// wrapper the app drives, plus the state labels and indicator colours.
import { DeviceSession, type ServiceEntry, type State } from './bluetooth.ts';

export type Session = Pick<DeviceSession, 'device' | 'state' | 'busy' | 'connect' | 'disconnect' | 'inspect' | 'subscribe'>;
export interface Runtime {
  session: Session;
  state: State;
  busy: boolean;
  gattBusy: boolean;
  tree: ServiceEntry[];
  gattStatus: string;
  subscriptions: number;
}

export const labels: Record<State, string> = { idle: 'No link', connecting: 'Linking…', connected: 'Linked', disconnected: 'No link', failed: 'Link error' };
export const dots: Record<State, string> = { idle: 'offline', connecting: 'pending', connected: 'connected', disconnected: 'offline', failed: 'unavailable' };
