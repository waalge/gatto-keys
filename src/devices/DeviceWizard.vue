<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import PageHead from '../components/PageHead.vue';
import { labelParts, properties, type Device } from '../bluetooth.ts';
import { wizardRoute } from '../route.ts';
import { run } from '../stores/error.ts';
import { knownServices, nameOf, selectedDevice, useDeviceDirectory } from './directory.ts';
import { connect, inspect, useSessions } from './sessions.ts';
import { accessReturn, requestServiceAccess } from './scan.ts';
import { registryEntries } from '../assigned-numbers.mjs';

const resumed = accessReturn.value?.id === wizardRoute.value && accessReturn.value.selectedId === wizardRoute.value;
const step = ref(resumed ? 1 : 0);
if (resumed) accessReturn.value = null;
const draft = ref('');
const search = ref('');
const mismatch = computed(() => accessReturn.value?.selectedId === wizardRoute.value && accessReturn.value.id !== wizardRoute.value ? accessReturn.value : null);
const matches = computed(() => {
  const query = search.value.trim().toLowerCase();
  if (query.length < 2) return [];
  return registryEntries.filter(row => row.kind === 'service' && [row.name, row.uuid, row.id ?? ''].some(value => value.toLowerCase().includes(query)))
    .filter((row, index, rows) => rows.findIndex(other => other.uuid === row.uuid) === index).slice(0, 8);
});
const error = ref('');
const { devices } = useDeviceDirectory();
const { runtimes, managing } = useSessions();
const runtime = computed(() => wizardRoute.value ? runtimes.get(wizardRoute.value) : undefined);
const device = computed<Device | undefined>(() => {
  const id = wizardRoute.value;
  return (selectedDevice.value?.id === id ? selectedDevice.value : undefined)
    ?? runtime.value?.session.device ?? devices.value.find(item => item.id === id);
});
const remembered = computed(() => wizardRoute.value ? knownServices.list(wizardRoute.value) : []);
watch(wizardRoute, () => { step.value = 0; draft.value = ''; error.value = ''; });
function add(value: string) {
  if (!wizardRoute.value) return;
  try { knownServices.add(wizardRoute.value, value); draft.value = ''; error.value = ''; }
  catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); }
}
function requestAccess() {
  if (wizardRoute.value && device.value) requestServiceAccess(wizardRoute.value, nameOf(device.value), remembered.value);
}
function retryAccess() {
  const pending = accessReturn.value;
  if (pending) requestServiceAccess(pending.id, pending.name, knownServices.list(pending.id));
}
function connectDevice() { if (device.value) void run('Connect', () => connect(device.value!, 'manual')); }
function discover() { if (runtime.value) void inspect(runtime.value); }
function back() {
  if (step.value) step.value--;
  else location.hash = '#/devices';
}
</script>

<template>
  <section class="instrument" aria-label="Device connection wizard">
    <PageHead title="Device connection wizard" back-label="Back" @back="back" />
    <p class="wizard-progress">{{ device ? nameOf(device) : 'Device unavailable' }} · {{ step + 1 }} / 3</p>
    <p v-if="mismatch" role="alert">You selected a different device. Expected {{ mismatch.name }}; service access was requested for the device you selected instead.</p>
    <div v-if="mismatch" class="buttons"><button type="button" @click="retryAccess">Retry</button><button type="button" @click="accessReturn = null">Continue</button></div>
    <p v-if="!device" role="status">This browser no longer provides this device. Scan and select it again.</p>
    <template v-else>
      <section v-if="step === 0" class="device-section">
        <h2>Identify and prepare</h2>
        <p>Browser-reported name: {{ device.name || 'Not available' }}. A name or matching service is a hint, not proof of identity.</p>
        <p>Find services in the registry or enter UUIDs from the device documentation. A registry match is not evidence that this device supports it.</p>
        <label>Search services <input v-model="search" type="search" placeholder="Name or UUID" spellcheck="false"></label>
        <ul v-if="matches.length" class="wizard-services">
          <li v-for="row in matches" :key="row.uuid">
            <span><strong>{{ row.name }}</strong><br><code>{{ row.uuid }}</code><br><small class="muted">{{ row.sig ? 'Bluetooth SIG' : row.file }} · <a :href="`#/registry/${encodeURIComponent(row.uuid)}`" target="_blank" rel="noopener">Details</a></small></span>
            <button type="button" :disabled="remembered.includes(row.uuid)" :aria-label="`Add ${row.name}`" @click="add(row.uuid)">{{ remembered.includes(row.uuid) ? 'Added' : 'Add' }}</button>
          </li>
        </ul>
        <p v-else-if="search.trim().length >= 2" class="muted">No matching services. Try another term or enter a UUID below.</p>
        <form @submit.prevent="add(draft)">
          <label>Known service UUID <input v-model="draft" placeholder="e.g. 180f or a custom UUID" spellcheck="false"></label>
          <button type="submit">Remember</button>
        </form>
        <p v-if="error" role="alert">{{ error }}</p>
        <h3 v-if="remembered.length">Shortlist</h3>
        <ul v-if="remembered.length" class="wizard-services"><li v-for="service in remembered" :key="service"><span><strong>{{ labelParts(service, 'service').name }}</strong><br><code>{{ service }}</code></span> <button type="button" :aria-label="`Remove ${service}`" @click="knownServices.remove(wizardRoute!, service)">Remove</button></li></ul>
        <p class="muted">Remembering a UUID does not grant access. To request new services, return to scan settings and select the device again in the browser chooser.</p>
        <button v-if="remembered.length" type="button" @click="requestAccess">Request</button>
      </section>
      <section v-else-if="step === 1" class="device-section">
        <h2>Connect and probe</h2>
        <p v-if="resumed">Device selected again. Connect or discover again to check accessible services; requesting access does not guarantee they exist.</p>
        <p>Connecting discovers accessible primary services and their characteristics. It does not read or write characteristic values.</p>
        <p role="status">Connection: {{ runtime?.state ?? 'idle' }}<span v-if="runtime?.gattBusy"> · discovering…</span></p>
        <button v-if="runtime?.state !== 'connected'" type="button" :disabled="managing || runtime?.busy || !device.gatt" @click="connectDevice">Connect and discover</button>
        <button v-else type="button" :disabled="runtime.gattBusy || runtime.subscriptions > 0" @click="discover">Discover again</button>
        <p v-if="runtime?.subscriptions" class="muted">Stop active subscriptions on the device page before rediscovering.</p>
        <p v-if="runtime?.gattStatus">{{ runtime.gattStatus }}</p>
      </section>
      <section v-else class="device-section">
        <h2>Review accessible services</h2>
        <p>Only browser-permitted services are visible; this is not necessarily the complete device service list. No results do not prove a device has no services.</p>
        <p v-if="runtime?.state !== 'connected'">Connect in the previous step to discover services.</p>
        <p v-else-if="runtime.gattStatus">{{ runtime.gattStatus }}</p>
        <section v-for="entry in runtime?.tree ?? []" :key="entry.service.uuid">
          <h3>{{ labelParts(entry.service.uuid, 'service').name }}</h3>
          <p><code>{{ entry.service.uuid }}</code> · <a :href="`#/registry/${encodeURIComponent(entry.service.uuid)}`">Registry</a></p>
          <p v-if="entry.error">{{ entry.error }}</p>
          <ul><li v-for="item in entry.characteristics" :key="item.characteristic.uuid">
            {{ labelParts(item.characteristic.uuid, 'characteristic').name }} · <code>{{ item.characteristic.uuid }}</code><br>
            Properties: {{ properties.filter(prop => item.characteristic.properties[prop]).join(', ') || 'none reported' }}
            <span v-if="item.error"> · {{ item.error }}</span>
          </li></ul>
        </section>
        <p class="muted">Reads, writes and subscriptions are available on the device page when supported. A reported property does not guarantee an operation will succeed.</p>
      </section>
      <div class="buttons wizard-nav">
        <button v-if="step > 0" type="button" @click="step--">Previous</button>
        <button v-if="step < 2" type="button" @click="step++">Next</button>
        <a v-else :href="`#/device/${encodeURIComponent(device.id)}`">Open device page</a>
      </div>
    </template>
  </section>
</template>
