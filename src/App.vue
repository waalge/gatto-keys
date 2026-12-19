<script setup lang="ts">
// App shell: top-level page routing, toolbar, availability.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { adapter, demo } from './adapter.ts';
import { reason } from './bluetooth.ts';
import { registryRoute, page as active, startRouting, stopRouting } from './route.ts';
import { labels, dots } from './runtime.ts';
import { beginActivity, errorDetails, log } from './stores/activity.ts';
import { toasts, dismissToast } from './stores/toast.ts';
import { useSessions, disconnectAll } from './devices/sessions.ts';
import { useWatch, stopWatch } from './devices/watch.ts';
import DevicesRoot from './devices/DevicesRoot.vue';
import RegistryPage from './views/RegistryPage.vue';
import RegistryEntryPage from './views/RegistryEntryPage.vue';
import ActivityPage from './views/ActivityPage.vue';
import SettingsPage from './views/SettingsPage.vue';
import FaqPage from './views/FaqPage.vue';

const pages = [
  { id: 'device', label: 'Devices', icon: 'device' },
  { id: 'registry', label: 'Registry', icon: 'registry' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'faq', label: 'Help', icon: 'help' },
] as const;
const availability = ref(demo ? 'Demo mode does not access Bluetooth or save preferences.' : !adapter ? (isSecureContext ? 'Web Bluetooth is not available in this browser.' : 'Web Bluetooth requires HTTPS or loopback.') : '');
const { runtimes } = useSessions();

const readout = computed(() => {
  const list = [...runtimes.values()];
  // Show the least healthy state across all device sessions, regardless of page.
  const state = (['failed', 'disconnected', 'idle', 'connecting', 'connected'] as const)
    .find(candidate => list.some(entry => entry.state === candidate));
  return state ? { label: labels[state], dot: dots[state] } : { label: 'No link', dot: 'offline' };
});

async function refreshAvailability() {
  if (!adapter?.getAvailability) return;
  const finish = beginActivity('Check Bluetooth availability');
  try {
    const available = await adapter.getAvailability();
    availability.value = available ? 'Browser reports Bluetooth available.' : 'Browser reports Bluetooth unavailable.';
    finish('completed', { available });
  } catch (cause) {
    availability.value = reason(cause);
    finish('failed', errorDetails(cause));
  }
}

onMounted(() => {
  log('Device Manager opened.', { mode: demo ? 'demo' : 'browser', secureContext: isSecureContext, adapterPresent: !!adapter });
  startRouting();
  if (!demo) {
    adapter?.addEventListener?.('availabilitychanged', refreshAvailability);
    void refreshAvailability();
  }
});
onBeforeUnmount(() => {
  stopRouting();
  adapter?.removeEventListener?.('availabilitychanged', refreshAvailability);
  stopWatch();
  disconnectAll();
});
</script>

<template>
  <main class="shell">
    <div class="toolbar">
      <img id="logo-day" class="mini-logo" src="/cat-day.svg" width="144" height="104" alt="Gatto">
      <img id="logo-night" class="mini-logo" src="/cat-night.svg" width="144" height="104" alt="Gatto">
      <nav class="pages" aria-label="Pages">
        <a v-for="p in pages" :key="p.id" :href="p.id === 'device' ? '#/devices' : `#/${p.id}`" :aria-label="p.label" :title="p.label"
          :aria-current="active === p.id ? 'page' : undefined">
          <svg aria-hidden="true"><use :href="`./tab-icons.svg#${p.icon}`" /></svg>
        </a>
      </nav>
      <div class="readout">
        <span role="status" :aria-label="`Device status: ${readout.label}`" :title="`Device status: ${readout.label}`"><span id="indicator" :data-state="readout.dot" aria-hidden="true"></span></span>
      </div>
    </div>
    <div class="toast-stack" aria-label="Notifications">
      <div v-for="item in toasts" :key="item.id" class="toast" :class="`toast-${item.kind}`">
        <span :role="item.kind === 'error' ? 'alert' : 'status'">{{ item.message }}</span>
        <button type="button" class="toast-dismiss" :aria-label="`Dismiss notification: ${item.message}`" title="Dismiss" @click="dismissToast(item.id)">×</button>
      </div>
    </div>
    <p v-if="availability" class="muted">{{ availability }}</p>

    <DevicesRoot v-show="active === 'device'" />
    <RegistryPage v-show="active === 'registry' && !registryRoute" />
    <RegistryEntryPage v-show="active === 'registry' && registryRoute" />
    <ActivityPage v-if="active === 'activity'" />
    <SettingsPage v-show="active === 'settings'" />
    <FaqPage v-if="active === 'faq'" />
    <section v-if="active === 'unknown'" class="instrument"><h1>Page not found</h1><a href="#/devices">Devices</a></section>
  </main>
</template>
