<script setup lang="ts">
import { computed, ref } from 'vue';
import PageHead from '../components/PageHead.vue';
import InlineHelp from '../components/InlineHelp.vue';
import DeviceRow from '../components/DeviceRow.vue';
import { adapter, demo } from '../adapter.ts';
import { useScan, scanNext, scan, pickById, requestError, options, accessReturn } from './scan.ts';
import { nameOf, knownServices, useDeviceDirectory } from './directory.ts';
defineEmits<{ back: [] }>();

const { filter, extra, standard, scanPage, scanning, selecting, hits } = useScan();
const hitRows = computed(() => hits.value.map(hit => ({ id: hit.id, name: nameOf(hit) })));
function pick(event: MouseEvent, id: string) { event.preventDefault(); pickById(id); }
const optionsJson = computed(() => options.value ? JSON.stringify(options.value, null, 2) : '');
const { devices, cache } = useDeviceDirectory();
const knownDevice = ref('');
const knownDeviceRows = computed(() => {
  const rows = new Map<string, { id: string; name?: string }>();
  for (const device of [...cache.value, ...devices.value]) rows.set(device.id, device);
  return [...rows.values()].filter(device => knownServices.list(device.id).length);
});
const selectedServices = computed(() => knownDevice.value ? knownServices.list(knownDevice.value) : []);
function reuseServices() {
  // Keep existing input, even if invalid; chooser validation remains visible to the user.
  extra.value = [extra.value.trim(), ...selectedServices.value].filter(Boolean).join(', ');
}
</script>

<template>
  <section class="instrument" aria-label="Scan">
    <PageHead :title="scanPage ? 'Scan' : 'Scan settings'" back-label="Devices" @back="$emit('back')">
      <template #actions>
        <button v-if="!scanPage" class="icon-button" aria-label="Scan" title="Scan" :disabled="!!requestError" @click="scanNext">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
        </button>
        <button v-else-if="demo && scanning" class="icon-button" aria-label="Stop scanning" title="Stop scanning" @click="scan()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="6" height="6"/></svg>
        </button>
        <button v-else class="primary icon-button" :aria-label="demo ? 'Scan again' : 'Open chooser'" :title="demo ? 'Scan again' : 'Open chooser'"
          :disabled="!adapter || selecting || !!requestError" @click="scan()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="1.6"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7"/></svg>
        </button>
      </template>
    </PageHead>
    <p v-if="accessReturn && !accessReturn.selectedId" class="scan-return">Requesting services for <strong>{{ accessReturn.name }}</strong>. Continue, then select the same device {{ demo ? 'below' : 'in the browser chooser' }}.</p>
    <form @submit.prevent="scanPage ? scan() : scanNext()">
      <template v-if="!scanPage">
        <p v-if="requestError" role="alert">{{ requestError }}</p>
        <section class="scan-options">
          <h2>Service access</h2>
          <InlineHelp label="Service access"><p>Service UUID filters limit which devices appear in the chooser. Additional access requests permission for services without filtering devices by them. Request the services you need before selecting a device.</p></InlineHelp>
          <label>Service UUID filters <input v-model="filter" placeholder="e.g. 180f" spellcheck="false"></label>
          <label>Additional access <input v-model="extra" placeholder="e.g. 180a or a custom UUID" spellcheck="false"></label>
          <div v-if="knownDeviceRows.length">
            <label>Reuse known services for device
              <select v-model="knownDevice">
                <option value="">Select a device</option>
                <option v-for="device in knownDeviceRows" :key="device.id" :value="device.id">{{ nameOf(device) }} ({{ device.id }})</option>
              </select>
            </label>
            <button type="button" aria-label="Add known services to additional access" :disabled="!selectedServices.length" @click="reuseServices">Add</button>
            <p class="muted">This requests optional access without filtering the chooser; it does not guarantee a browser grant or that the selected device exposes these services.</p>
          </div>
        </section>
        <label class="check"><input v-model="standard" type="checkbox" class="toggle" role="switch"> All standard SIG GATT services</label>
        <details><summary>Chooser request</summary><pre>{{ requestError || optionsJson }}</pre></details>
      </template>
      <template v-else>
        <ol v-if="demo && hitRows.length" class="device-list">
          <li v-for="hit in hitRows" :key="hit.id">
            <DeviceRow href="#" :name="hit.name" :id="hit.id" @navigate="pick($event, hit.id)" />
          </li>
        </ol>
      </template>
    </form>
  </section>
</template>
