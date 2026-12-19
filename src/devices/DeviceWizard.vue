<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import PageHead from '../components/PageHead.vue';
import { labelParts, properties, type Device } from '../bluetooth.ts';
import { wizardRoute } from '../route.ts';
import { run } from '../stores/error.ts';
import { suggestionsForName, suggestionsForServices } from '../custom-registry.mjs';
import { knownServices, nameOf, selectedDevice, useDeviceDirectory } from './directory.ts';
import { connect, inspect, useSessions } from './sessions.ts';
import { extra } from './scan.ts';

const step = ref(0);
const draft = ref('');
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
const suggestions = computed(() => {
  const byName = suggestionsForName(device.value?.name ?? '');
  const byService = suggestionsForServices(runtime.value?.tree.map(item => item.service.uuid) ?? []);
  return [...new Map([...byName, ...byService].map(item => [item.id, item])).values()];
});
watch(wizardRoute, () => { step.value = 0; draft.value = ''; error.value = ''; });
function add(value: string) {
  if (!wizardRoute.value) return;
  try { knownServices.add(wizardRoute.value, value); draft.value = ''; error.value = ''; }
  catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); }
}
function requestAccess() {
  extra.value = [extra.value.trim(), ...remembered.value].filter(Boolean).join(', ');
  location.hash = '#/scan';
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
    <p>Step {{ step + 1 }} of 3 · {{ device ? nameOf(device) : 'Device unavailable' }}</p>
    <p v-if="wizardRoute" class="muted"><code>{{ wizardRoute }}</code></p>
    <p v-if="!device" role="status">This browser no longer provides this device. Scan and select it again.</p>
    <template v-else>
      <section v-if="step === 0" class="device-section">
        <h2>Identify and prepare</h2>
        <p>Browser-reported name: {{ device.name || 'Not available' }}. A name or matching service is a hint, not proof of identity.</p>
        <p v-if="!suggestions.length" class="muted">No matching device profile found. You can still connect and inspect accessible services.</p>
        <div v-for="suggestion in suggestions" :key="suggestion.id">
          <h3>Possible match: {{ suggestion.name }}</h3>
          <p>Source: <a :href="suggestion.sourceUrl" target="_blank" rel="noopener noreferrer">{{ suggestion.source }}</a>. This is a suggestion, not proof that these services are present.</p>
          <ul><li v-for="service in suggestion.services" :key="service"><code>{{ service }}</code> <button type="button" :disabled="remembered.includes(service)" @click="add(service)">Remember service</button></li></ul>
        </div>
        <form @submit.prevent="add(draft)">
          <label>Known service UUID <input v-model="draft" placeholder="e.g. 180f or a custom UUID" spellcheck="false"></label>
          <button type="submit">Remember service</button>
        </form>
        <p v-if="error" role="alert">{{ error }}</p>
        <ul v-if="remembered.length"><li v-for="service in remembered" :key="service"><code>{{ service }}</code> <button type="button" :aria-label="`Remove ${service}`" @click="knownServices.remove(wizardRoute!, service)">Remove</button></li></ul>
        <p class="muted">Remembering a UUID does not grant access. To request new services, return to scan settings and select the device again in the browser chooser.</p>
        <button v-if="remembered.length" type="button" @click="requestAccess">Request access to remembered services</button>
      </section>
      <section v-else-if="step === 1" class="device-section">
        <h2>Connect and probe</h2>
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
      <div class="buttons">
        <button v-if="step > 0" type="button" @click="step--">Previous</button>
        <button v-if="step < 2" type="button" @click="step++">Next</button>
        <a v-else :href="`#/device/${encodeURIComponent(device.id)}`">Open device page</a>
      </div>
    </template>
  </section>
</template>
