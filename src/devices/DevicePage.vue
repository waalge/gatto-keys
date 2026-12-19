<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import PageHead from '../components/PageHead.vue';
import InlineHelp from '../components/InlineHelp.vue';
import DeviceAccess from './DeviceAccess.vue';
import ConnectIcon from '../icons/ConnectIcon.vue';
import DisconnectIcon from '../icons/DisconnectIcon.vue';
import DiscoverIcon from '../icons/DiscoverIcon.vue';
import WatchIcon from '../icons/WatchIcon.vue';
import ForgetIcon from '../icons/ForgetIcon.vue';
import { labelParts, properties, type CharacteristicEntry, type Descriptor, type ServiceEntry } from '../bluetooth.ts';
import { route } from '../route.ts';
import { dots } from '../runtime.ts';
import { run } from '../stores/error.ts';
import { useSessions, connect, disconnect, inspect, revoke, nameById } from './sessions.ts';
import { useDeviceDirectory, nameOf, rename, selectedDevice } from './directory.ts';
import { useWatch, watchAdvertisements } from './watch.ts';
import { selecting } from './scan.ts';
import { actionHref, type Action } from './action-targets.ts';

const { runtimes, managing } = useSessions();
const { devices, names } = useDeviceDirectory();
const { watched, advertisement } = useWatch();
const runtime = computed(() => route.value ? runtimes.get(route.value) : undefined);
const device = computed(() => route.value ? runtime.value?.session.device ?? devices.value.find(d => d.id === route.value) ?? (selectedDevice.value?.id === route.value ? selectedDevice.value : null) : null);
const name = computed(() => device.value ? nameOf(device.value) : nameById(route.value ?? ''));
const draft = ref('');
watch(device, d => { draft.value = d ? names.value[d.id] ?? d.name ?? '' : ''; }, { immediate: true });
function href(service: ServiceEntry, item: CharacteristicEntry, action: Action, descriptor?: Descriptor) {
  return actionHref({ deviceId: route.value!, runtime: runtime.value!, tree: runtime.value!.tree, service, item, descriptor, action });
}
function canWrite(item: CharacteristicEntry) { const c = item.characteristic; return !!((c.properties.write && c.writeValueWithResponse) || (c.properties.writeWithoutResponse && c.writeValueWithoutResponse)); }
function canWatch(item: CharacteristicEntry) { const c = item.characteristic; return !!((c.properties.notify || c.properties.indicate) && c.startNotifications && c.stopNotifications); }
function parts(uuid: string, kind: 'service' | 'characteristic' | 'descriptor') { return labelParts(uuid, kind); }
function rememberRow(i: number, j: number) { try { sessionStorage.setItem('gatto.action.return', `gatt-row-${i}-${j}`); } catch { /* Storage is optional. */ } }
// Restore the originating row after returning from an action, when it still exists.
nextTick(() => { try { const id = sessionStorage.getItem('gatto.action.return'); if (id) { sessionStorage.removeItem('gatto.action.return'); document.getElementById(id)?.focus(); } } catch { /* Storage is optional. */ } });
</script>

<template>
  <section class="instrument" aria-label="Device">
    <PageHead back-href="#/" back-label="Devices">
      <template #title><h1>{{ name }}</h1><span v-if="runtime" class="dot" :data-state="dots[runtime.state]" aria-hidden="true"></span></template>
      <template #actions><div v-if="device" class="buttons">
        <button v-if="!['connecting', 'connected'].includes(runtime?.state ?? 'idle')" class="primary icon-button" :disabled="selecting || managing || !!runtime?.busy || !device.gatt" aria-label="Connect" title="Connect" @click="run('Connect', () => connect(device!, 'manual'))"><ConnectIcon /></button>
        <button v-else class="icon-button" aria-label="Disconnect" title="Disconnect" @click="runtime && disconnect(runtime)"><DisconnectIcon /></button>
      </div></template>
    </PageHead>
    <p aria-live="polite">{{ runtime?.state === 'connecting' ? 'Connecting…' : runtime?.state === 'connected' ? 'Connected' : runtime?.state === 'failed' ? 'Connection failed. Retry or see Activity.' : 'Disconnected' }}</p>
    <template v-if="device">
      <section class="device-section" aria-labelledby="services-heading">
        <h2 id="services-heading">Services</h2>
        <p class="muted">Only browser-accessible services are shown; this inventory may be incomplete.</p>
        <p v-if="runtime?.gattStatus && !(runtime.state === 'connected' && !runtime.tree.length && runtime.gattStatus.startsWith('No accessible'))" aria-live="polite">{{ runtime.gattStatus }} <a v-if="runtime.gattStatus.includes('failed')" href="#/activity">Activity</a></p>
        <p v-if="runtime?.state === 'connected' && !runtime.tree.length && runtime.gattStatus.startsWith('No accessible')">Connected. No accessible services found.</p>
        <section v-for="(service, i) in runtime?.tree ?? []" :key="i" class="inventory-service">
          <h3>{{ parts(service.service.uuid, 'service').name }} <InlineHelp label="Service identifiers"><p class="ref"><a :href="`#/registry/${encodeURIComponent(service.service.uuid)}`">{{ service.service.uuid }}</a></p></InlineHelp></h3>
          <p v-if="service.error">{{ service.error }}</p>
          <div v-for="(item, j) in service.characteristics" :key="j" :id="`gatt-row-${i}-${j}`" tabindex="-1" class="inventory-row">
            <div class="split-row">
              <div class="row-label"><strong>{{ parts(item.characteristic.uuid, 'characteristic').name }}</strong> <InlineHelp label="Characteristic identifiers and properties"><p class="ref"><a :href="`#/registry/${encodeURIComponent(item.characteristic.uuid)}`">{{ item.characteristic.uuid }}</a></p><p>Reported: {{ properties.filter(p => item.characteristic.properties[p]).join(', ') || 'none' }}. Reported properties do not guarantee access.</p></InlineHelp></div>
              <div class="inventory-actions">
                <a v-if="item.characteristic.properties.read && item.characteristic.readValue" :href="href(service, item, 'read')" @click="rememberRow(i, j)">Read</a>
                <a v-if="canWrite(item)" :href="href(service, item, 'write')" @click="rememberRow(i, j)">Write</a>
                <a v-if="canWatch(item)" :href="href(service, item, 'watch')" @click="rememberRow(i, j)">Watch</a>
              </div>
            </div>
            <p v-if="item.error">Descriptors: {{ item.error }}</p>
            <details v-if="item.descriptors.length"><summary>Descriptors</summary><ul><li v-for="(descriptor, k) in item.descriptors" :key="k">{{ parts(descriptor.uuid, 'descriptor').name }} <InlineHelp label="Descriptor identifier"><a :href="`#/registry/${encodeURIComponent(descriptor.uuid)}`">{{ descriptor.uuid }}</a></InlineHelp> <a :href="href(service, item, 'read', descriptor)" @click="rememberRow(i, j)">Read</a></li></ul></details>
          </div>
        </section>
      </section>
      <DeviceAccess />
      <details class="device-section"><summary>More</summary>
        <p class="muted">{{ device.id }}</p>
        <form class="split-row" @submit.prevent="rename(device!, draft)"><label class="row-label">Name <input v-model="draft" spellcheck="false"></label> <button type="submit">Save</button></form>
        <div class="buttons">
          <button class="icon-button" :disabled="!runtime || runtime.state !== 'connected' || runtime.gattBusy || runtime.subscriptions > 0" aria-label="Discover services" title="Discover services" @click="runtime && inspect(runtime)"><DiscoverIcon /></button>
          <button v-if="device.watchAdvertisements" class="icon-button" :disabled="!!watched && watched.id !== route" :aria-label="watched?.id === route ? 'Stop watching advertisements' : 'Watch advertisements'" :aria-pressed="watched?.id === route" @click="watchAdvertisements(device!)"><WatchIcon /></button>
          <button v-if="device.forget" class="icon-button" :disabled="selecting || managing" aria-label="Forget device" title="Forget device" @click="revoke(device!)"><ForgetIcon /></button>
        </div><pre v-if="watched?.id === route">{{ advertisement }}</pre>
      </details>
    </template>
    <p v-else class="muted">No browser handle available. Choose this device again from Devices.</p>
  </section>
</template>

<style scoped>
.inventory-service { margin: 1.5rem 0; }
.inventory-service h3 { margin-bottom: .5rem; }
.inventory-row { padding: .65rem 0; border-top: 1px solid var(--border, #ccc); overflow-wrap: anywhere; }
.inventory-actions { display: flex; gap: .75rem; flex-wrap: wrap; justify-content: flex-end; }
.inventory-row details { margin-top: .3rem; }
</style>
