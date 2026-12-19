<script setup lang="ts">
import { ref } from 'vue';
import PageHead from '../components/PageHead.vue';
import InlineHelp from '../components/InlineHelp.vue';
import ForgetIcon from '../icons/ForgetIcon.vue';
import { key } from '../bluetooth.ts';
import { demo } from '../adapter.ts';
import { useDeviceDirectory, toggleAuto, clearSaved } from '../devices/directory.ts';

const buildRevision = import.meta.env.VITE_BUILD_REVISION || (import.meta.env.DEV ? 'development' : 'local build');
const { auto, saved } = useDeviceDirectory();
function toggleDemo() { location.href = demo ? './' : '?demo'; }

const busy = ref(false);
const error = ref('');
async function forceRefresh() {
  busy.value = true;
  error.value = '';
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.update();
      if (registration.waiting) {
        const worker = registration.waiting;
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => { navigator.serviceWorker.removeEventListener('controllerchange', changed); reject(new Error('Update activation timed out')); }, 10000);
          function changed() { clearTimeout(timeout); resolve(); }
          navigator.serviceWorker.addEventListener('controllerchange', changed, { once: true });
          worker.postMessage('SKIP_WAITING');
        });
      }
    }
    const url = new URL(location.href);
    url.searchParams.set('_refresh', Date.now().toString());
    location.replace(url.href);
  } catch {
    error.value = 'Could not refresh the app. Check your connection and try again.';
    busy.value = false;
  }
}
function removeAllData() {
  if (!confirm('Remove all locally saved app data and reload? Browser Bluetooth permissions must be removed separately in your browser settings.')) return;
  try {
    for (const suffix of ['', '.auto', '.names', '.cache', '.known-services', '.scan']) localStorage.removeItem(key + suffix);
    location.reload();
  } catch {
    error.value = 'Could not remove saved data. Check your browser storage settings.';
  }
}
</script>

<template>
  <section class="instrument" aria-label="Settings">
    <PageHead title="Settings" icon="settings" />
    <section class="settings-section" aria-labelledby="settings-device">
      <h2 id="settings-device">Connection</h2>
      <label class="check"><input v-model="auto" type="checkbox" class="toggle" role="switch" @change="toggleAuto"> Auto-connect saved choice</label>
      <div class="settings-action">
        <div class="row-label">Saved choice <InlineHelp label="Saved choice"><p>Forgetting the saved choice does not remove browser Bluetooth permissions.</p></InlineHelp></div>
        <button class="icon-button" :disabled="!saved" aria-label="Forget saved choice" title="Forget saved choice" @click="clearSaved"><ForgetIcon /></button>
      </div>
    </section>
    <section class="settings-section" aria-labelledby="settings-demo">
      <h2 id="settings-demo">Demo</h2>
      <label class="check"><input type="checkbox" class="toggle" role="switch" :checked="demo" @change="toggleDemo"> Demo mode</label>
    </section>
    <section class="settings-section" aria-labelledby="settings-maintenance">
      <h2 id="settings-maintenance">Maintenance</h2>
      <div class="settings-action">
        <div class="row-label">App update <InlineHelp label="App update"><p>Check for an app update and reload.</p></InlineHelp></div>
        <button class="icon-button" :disabled="busy" aria-label="Force refresh" title="Force refresh" @click="forceRefresh"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5 9a7.5 7.5 0 0 1 13-2l2 5M4 12l2 5a7.5 7.5 0 0 0 13-2"/></svg></button>
      </div>
      <div class="settings-action">
        <div class="row-label">Saved app data <InlineHelp label="Saved app data"><p>Remove saved app preferences and reload, clearing activity. Browser Bluetooth permissions are managed separately in your browser settings.</p></InlineHelp></div>
        <button class="icon-button" :disabled="busy" aria-label="Remove all data" title="Remove all data" @click="removeAllData"><ForgetIcon /></button>
      </div>
    </section>
    <p v-if="error" role="alert">{{ error }}</p>
    <p class="muted">Git version: <code>{{ buildRevision }}</code></p>
  </section>
</template>
