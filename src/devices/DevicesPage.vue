<script setup lang="ts">
import { computed, ref } from 'vue';
import PageHead from '../components/PageHead.vue';
import DemoSessionLab from '../components/DemoSessionLab.vue';
import { adapter, demo } from '../adapter.ts';
import { chooserOptions, reason } from '../bluetooth.ts';
import { run } from '../stores/error.ts';
import { useSessions, nameById, connect } from './sessions.ts';
import { useDeviceDirectory, lastConnected } from './directory.ts';
import { choose, selecting } from './scan.ts';

const { runtimes } = useSessions();
const { devices, cache } = useDeviceDirectory();
const advanced = ref(false);
const filter = ref('');
const additional = ref('');
const error = computed(() => { try { chooserOptions({ filter: filter.value, extra: additional.value, standard: true }); return ''; } catch (cause) { return reason(cause); } });
const rows = computed(() => {
  const ids = new Set([...devices.value.map(item => item.id), ...runtimes.keys(), ...cache.value.map(item => item.id)]);
  return [...ids].map(id => ({ id, name: nameById(id), handle: devices.value.find(item => item.id === id), runtime: runtimes.get(id), last: lastConnected.value[id] ?? 0 }))
    .sort((a, b) => b.last - a.last || a.name.localeCompare(b.name));
});
function open(id: string) { location.hash = `#/device/${encodeURIComponent(id)}`; }
function connectRow(row: typeof rows.value[number]) {
  if (!row.handle) { choose(); return; }
  open(row.id);
  void run('Connect', () => connect(row.handle!, 'manual'));
}
</script>
<template>
  <section class="instrument" aria-label="Devices">
    <PageHead title="Devices" icon="device"><template #actions>
      <button type="button" @click="advanced = !advanced" :aria-expanded="advanced">Advanced</button>
      <button class="primary icon-button" aria-label="Choose a device" title="Choose a device" :disabled="!adapter || selecting" @click="choose()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
    </template></PageHead>
    <p v-if="!adapter">Bluetooth is unavailable. Use a supported browser over HTTPS or localhost, and enable Bluetooth.</p>
    <section v-if="advanced" aria-label="Advanced chooser options">
      <p>These options apply only to this request. Advertised services narrow the chooser; additional services request access without narrowing it.</p>
      <label>Advertised service UUIDs <input v-model="filter" spellcheck="false"></label>
      <label>Additional service UUIDs <input v-model="additional" spellcheck="false"></label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button :disabled="!adapter || selecting || !!error" @click="choose(filter, additional)">Choose</button>
    </section>
    <ol class="device-list rows">
      <li v-for="row in rows" :key="row.id" class="list-row">
        <div class="row-label"><strong>{{ row.name }}</strong><span> · {{ row.runtime?.state === 'connected' ? 'Connected' : row.runtime?.state === 'connecting' ? 'Connecting' : row.handle ? 'Disconnected' : 'Handle unavailable' }}</span></div>
        <button v-if="row.runtime?.state === 'connected' || row.runtime?.state === 'connecting'" class="icon-button" :aria-label="`Open ${row.name}`" :title="`Open ${row.name}`" @click="open(row.id)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
        <button v-else-if="row.handle" :disabled="selecting || !row.handle.gatt" @click="connectRow(row)">Connect</button>
        <button v-else :disabled="!adapter || selecting" @click="choose()">Choose again</button>
      </li>
    </ol>
    <p v-if="!rows.length" class="muted">No devices. Choose a device to get started{{ demo ? ' with the demo' : '' }}.</p>
    <details v-if="demo" class="demo-lab-disclosure"><summary>Try the demo byte session</summary><DemoSessionLab /></details>
  </section>
</template>
