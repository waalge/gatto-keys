<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import PageHead from '../components/PageHead.vue';
import InlineHelp from '../components/InlineHelp.vue';
import DiscoverIcon from '../icons/DiscoverIcon.vue';
import WatchIcon from '../icons/WatchIcon.vue';
import ForgetIcon from '../icons/ForgetIcon.vue';
import ConnectIcon from '../icons/ConnectIcon.vue';
import DisconnectIcon from '../icons/DisconnectIcon.vue';
import GattValue from '../GattValue.vue';
import { labelParts, type Device } from '../bluetooth.ts';
import { route } from '../route.ts';
import { dots, type Runtime } from '../runtime.ts';
import { run } from '../stores/error.ts';
import { useSessions, connect, disconnect, gattRun, subscribeOf, inspect, revoke, adjustSubscriptions, nameById } from './sessions.ts';
import { useDeviceDirectory, nameOf, rename, knownServices, selectedDevice } from './directory.ts';
import { useWatch, watchAdvertisements } from './watch.ts';
import { selecting, extra } from './scan.ts';
import { suggestionsForName, suggestionsForServices } from '../custom-registry.mjs';

const { runtimes, managing } = useSessions();
const { devices, names } = useDeviceDirectory();
const editing = ref(false);
const draft = ref('');
const editInput = ref<HTMLInputElement | null>(null);
const serviceDraft = ref('');
const serviceError = ref('');
const rememberedServices = computed(() => route.value ? knownServices.list(route.value) : []);
function rememberService(value: string) {
  if (!route.value) return;
  try { knownServices.add(route.value, value); serviceDraft.value = ''; serviceError.value = ''; }
  catch (cause) { serviceError.value = cause instanceof Error ? cause.message : String(cause); }
}
watch(route, () => { serviceDraft.value = ''; serviceError.value = ''; });
const openServices = ref(new Set<number>());
function toggleService(index: number) {
  const next = new Set(openServices.value);
  if (next.has(index)) next.delete(index); else next.add(index);
  openServices.value = next;
}
watch(route, () => { openServices.value = new Set(); });

function startEdit() {
  if (!pageDevice.value) return;
  draft.value = names.value[pageDevice.value.id] ?? pageDevice.value.name ?? '';
  editing.value = true;
  nextTick(() => { editInput.value?.focus(); editInput.value?.select(); });
}
function commitEdit() { if (pageDevice.value) pageRename(draft.value); editing.value = false; }
function cancelEdit() { editing.value = false; }
watch(route, () => { editing.value = false; });
const { watched, advertisement } = useWatch();

const pageRuntime = computed(() => (route.value ? runtimes.get(route.value) ?? null : null));
const pageDevice = computed<Device | null>(() => {
  const id = route.value;
  if (!id) return null;
  const runtime = runtimes.get(id);
  if (runtime?.session.device) return runtime.session.device;
  return devices.value.find(item => item.id === id) ?? (selectedDevice.value?.id === id ? selectedDevice.value : null);
});
function serviceParts(entry: { service: { uuid: string } }) { return labelParts(entry.service.uuid, 'service'); }
function serviceHref(entry: { service: { uuid: string } }) { return `#/registry/${encodeURIComponent(serviceParts(entry).uuid)}`; }
const name = computed(() => pageDevice.value ? nameOf(pageDevice.value) : nameById(route.value!));
// Use only the browser-reported name and services discovered in this session,
// not the editable pretty name or manually remembered associations.
const suggestions = computed(() => {
  const discovered = pageRuntime.value?.tree.map(entry => entry.service.uuid) ?? [];
  const byName = suggestionsForName(pageDevice.value?.name ?? '');
  const byService = suggestionsForServices(discovered);
  const matches = new Map<string, { suggestion: (typeof byName)[number]; nameMatch: boolean; serviceUuids: string[] }>();
  for (const suggestion of byName) matches.set(suggestion.id, { suggestion, nameMatch: true, serviceUuids: [] });
  for (const suggestion of byService) {
    const match = matches.get(suggestion.id) ?? { suggestion, nameMatch: false, serviceUuids: [] };
    const serviceIds = new Set(suggestion.services.map((uuid: string) => uuid.toLowerCase()));
    match.serviceUuids = [...new Set(discovered.filter(uuid => serviceIds.has(uuid.toLowerCase())).map(uuid => uuid.toLowerCase()))];
    matches.set(suggestion.id, match);
  }
  return [...matches.values()];
});
function requestKnownAccess() {
  if (!rememberedServices.value.length) return;
  extra.value = [extra.value.trim(), ...rememberedServices.value].filter(Boolean).join(', ');
  location.hash = '#/scan';
}
const locked = computed(() => selecting.value || managing.value);
const pageGattRun = computed(() => pageRuntime.value ? gattRun(pageRuntime.value) : undefined);
const pageSubscribe = computed(() => pageRuntime.value ? subscribeOf(pageRuntime.value) : undefined);

function pageConnect() { if (pageDevice.value) void run('Connect', () => connect(pageDevice.value!, 'manual')); }
function pageDisconnect() { if (pageRuntime.value) disconnect(pageRuntime.value); }
function pageRename(value: string) { if (pageDevice.value) rename(pageDevice.value, value); }
function pageInspect() { if (pageRuntime.value) void inspect(pageRuntime.value); }
function pageWatch() { if (pageDevice.value) void watchAdvertisements(pageDevice.value); }
function pageRevoke() { if (pageDevice.value) void revoke(pageDevice.value); }
function pageSubscription(delta: number) { if (pageRuntime.value) adjustSubscriptions(pageRuntime.value, delta); }
</script>

<template>
  <section class="instrument" aria-label="Device">
    <PageHead back-href="#/" back-label="Devices">
      <template #title>
        <h1>{{ name }}</h1>
        <span v-if="pageRuntime" class="dot" :data-state="dots[pageRuntime.state]" aria-hidden="true"></span>
      </template>
      <template #actions>
        <div class="buttons" v-if="pageDevice">
          <button v-if="!['connecting', 'connected'].includes(pageRuntime?.state ?? 'idle')" class="primary icon-button"
            :disabled="locked || !!pageRuntime?.busy || !pageDevice.gatt" aria-label="Connect" title="Connect" @click="pageConnect"><ConnectIcon /></button>
          <button v-else class="icon-button" aria-label="Disconnect" title="Disconnect" @click="pageDisconnect"><DisconnectIcon /></button>
        </div>
      </template>
    </PageHead>
    <section v-if="route" class="device-section" aria-labelledby="known-services-heading">
      <h2 id="known-services-heading">Known service UUIDs</h2>
      <p class="muted">Local associations for this device, not browser grants or proof that a service is present. Reuse them in scan settings to request optional access.</p>
      <form @submit.prevent="rememberService(serviceDraft)">
        <label>Service UUID <input v-model="serviceDraft" placeholder="e.g. 180f or a custom UUID" spellcheck="false"></label>
        <button type="submit">Add service</button>
      </form>
      <p v-if="serviceError" role="alert">{{ serviceError }}</p>
      <ul v-if="rememberedServices.length">
        <li v-for="service in rememberedServices" :key="service">
          <code>{{ service }}</code> <button type="button" :aria-label="`Remove ${service}`" @click="knownServices.remove(route!, service)">Remove</button>
        </li>
      </ul>
      <p v-else class="muted">No known service UUIDs.</p>
      <button v-if="rememberedServices.length" type="button" @click="knownServices.clear(route!)">Clear known services</button>
      <button v-if="rememberedServices.length" type="button" @click="requestKnownAccess">Request access to known services</button>
      <p v-if="rememberedServices.length" class="muted">Review the optional access request in scan settings, then choose a device in the browser. This does not guarantee access to these services.</p>
      <p v-if="!suggestions.length" class="muted">No registry match identified. Unrequested or browser-restricted services may not be visible.</p>
      <div v-if="suggestions.length" aria-labelledby="suggestions-heading">
        <h3 id="suggestions-heading">Possible registry matches</h3>
        <p class="muted">Name matches and discovered service UUID matches are suggestions, not proof of device identity, compatibility, or availability of other services. Add only the services you want to remember.</p>
        <section v-for="match in suggestions" :key="match.suggestion.id">
          <h4>{{ match.suggestion.name }}</h4>
          <p v-if="match.nameMatch">Evidence: browser-reported name matches a registry alias.</p>
          <p v-if="match.serviceUuids.length">Evidence: discovered service UUID<span v-if="match.serviceUuids.length !== 1">s</span>: <code v-for="uuid in match.serviceUuids" :key="uuid">{{ uuid }} </code></p>
          <p>Source: <a :href="match.suggestion.sourceUrl" target="_blank" rel="noopener noreferrer">{{ match.suggestion.source }}</a></p>
          <ul>
            <li v-for="service in match.suggestion.services" :key="service">
              <code>{{ service }}</code>
              <button type="button" :disabled="rememberedServices.includes(service)" @click="rememberService(service)">Add to known services</button>
            </li>
          </ul>
        </section>
      </div>
    </section>
    <template v-if="pageDevice">
      <section class="device-section" aria-labelledby="info-heading">
      <h2 id="info-heading">Info</h2>
      <a :href="`#/wizard/${encodeURIComponent(pageDevice.id)}`">Run connection wizard</a>
      <p class="muted">{{ pageDevice.id }}</p>
      <div class="edit-field">
        <span class="field-label">Pretty name</span>
        <template v-if="!editing">
          <span class="field-value" :class="{ muted: !name }">{{ name }}</span>
          <button type="button" class="icon-button" aria-label="Edit pretty name" title="Edit pretty name" @click="startEdit">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
        </template>
        <form v-else class="field-edit" @submit.prevent="commitEdit">
          <input ref="editInput" v-model="draft" aria-label="Pretty name" spellcheck="false" @keydown.escape="cancelEdit">
          <button type="button" class="icon-button" aria-label="Cancel" title="Cancel" @click="cancelEdit">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
          <button type="submit" class="primary icon-button" aria-label="Save pretty name" title="Save pretty name">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/></svg>
          </button>
        </form>
      </div>
      </section>
      <section class="device-section device-actions" aria-labelledby="actions-heading">
        <h2 id="actions-heading">Actions</h2>
        <InlineHelp label="Device actions">
          <p class="action-help"><DiscoverIcon /><span><strong>Discover services:</strong> Find accessible GATT services, characteristics and descriptors on the connected device.</span></p>
          <p v-if="pageDevice.watchAdvertisements" class="action-help"><WatchIcon /><span><strong>Watch advertisements:</strong> Listen for Bluetooth advertisements from this device; press again to stop.</span></p>
          <p v-if="pageDevice.forget" class="action-help"><ForgetIcon /><span><strong>Forget device:</strong> Remove the browser's permission to access the device. This does not reset it.</span></p>
        </InlineHelp>
        <div class="buttons">
          <button class="icon-button" :disabled="!pageRuntime || pageRuntime.state !== 'connected' || pageRuntime.gattBusy || pageRuntime.subscriptions > 0" aria-label="Discover services" title="Discover services" @click="pageInspect"><DiscoverIcon /></button>
          <button v-if="pageDevice.watchAdvertisements" class="icon-button" :disabled="!!watched && watched.id !== route" :aria-label="watched?.id === route ? 'Stop watching advertisements' : 'Watch advertisements'" :title="watched?.id === route ? 'Stop watching advertisements' : 'Watch advertisements'" :aria-pressed="watched?.id === route" @click="pageWatch"><WatchIcon /></button>
          <button v-if="pageDevice.forget" class="icon-button" :disabled="locked" aria-label="Forget device" title="Forget device" @click="pageRevoke"><ForgetIcon /></button>
        </div>
        <pre v-if="watched?.id === route">{{ advertisement }}</pre>
      </section>
      <section class="device-section" aria-labelledby="services-heading">
      <h2 id="services-heading">Services</h2>
      <p class="muted">Only services made accessible by the browser are shown; this may not be the complete device service list.</p>
      <p v-if="!pageRuntime || pageRuntime.gattStatus" aria-live="polite">{{ pageRuntime ? pageRuntime.gattStatus : 'Connect to inspect.' }}</p>
      <template v-if="pageRuntime && pageGattRun && pageSubscribe">
        <section v-for="(entry, i) in pageRuntime.tree" :key="`${route}:${i}`" class="service-card">
          <div class="service-header">
            <button class="service-toggle" :aria-expanded="openServices.has(i)" @click="toggleService(i)"><span class="service-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="8.5" y="14" width="7" height="7"/><path d="M6.5 10v2h11v-2M12 12v2"/></svg></span><span class="service-title">{{ serviceParts(entry).known ? serviceParts(entry).name : `[Unknown] - ${serviceParts(entry).uuid}` }}</span></button>
            <InlineHelp v-if="serviceParts(entry).known" label="Service identifiers">
              <p class="ref">
                <a v-if="serviceParts(entry).id" :href="serviceHref(entry)">{{ serviceParts(entry).id }}</a>
                <a :href="serviceHref(entry)">{{ serviceParts(entry).uuid }}</a>
              </p>
            </InlineHelp>
          </div>
          <div v-show="openServices.has(i)" class="service-content">
          <button type="button" :disabled="rememberedServices.includes(entry.service.uuid)" @click="rememberService(entry.service.uuid)">Remember service UUID</button>
          <p v-if="entry.error">{{ entry.error }}</p>
          <GattValue v-for="(item, j) in entry.characteristics" :key="j" :target="item.characteristic" :characteristic="item.characteristic"
            :service-uuid="entry.service.uuid" :characteristic-uuid="item.characteristic.uuid"
            :disabled="pageRuntime.gattBusy" :run="pageGattRun" :subscribe="pageSubscribe" @subscription="pageSubscription">
            <p v-if="item.error">Descriptors: {{ item.error }}</p>
            <GattValue v-for="(descriptor, k) in item.descriptors" :key="k" :target="descriptor"
              :service-uuid="entry.service.uuid" :characteristic-uuid="item.characteristic.uuid"
              :disabled="pageRuntime.gattBusy" :run="pageGattRun" :subscribe="pageSubscribe" />
          </GattValue>
          </div>
        </section>
      </template>
      </section>
    </template>
    <p v-else class="muted">No browser grant for this device. Scan again to select it.</p>
  </section>
</template>
