// Best-effort persistence, shared by the device stores: demo runs
// memory-only; a blocked localStorage degrades once to memory and the
// app keeps working for the session.
import { createStore } from '../store.ts';
import { demo } from '../adapter.ts';
import { log } from './activity.ts';

export const store = createStore({ memoryOnly: demo, onDegraded: () => log('Storage unavailable; preferences kept for this session only.') });
