<script setup lang="ts">
import { ref } from 'vue';
import PageHead from '../components/PageHead.vue';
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
    <label class="check"><input v-model="auto" type="checkbox" class="toggle" role="switch" @change="toggleAuto"> Auto-connect saved choice</label>
    <label class="check"><input type="checkbox" class="toggle" role="switch" :checked="demo" @change="toggleDemo"> Demo mode</label>
    <div class="buttons"><button :disabled="!saved" @click="clearSaved">Forget saved choice</button></div>
    <div class="buttons">
      <button :disabled="busy" @click="forceRefresh">Force refresh</button>
      <button :disabled="busy" @click="removeAllData">Remove all data</button>
    </div>
    <p class="muted">Remove all data clears saved app preferences and activity by reloading. Browser Bluetooth permissions are managed separately in your browser settings.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p class="muted">Git version: <code>{{ buildRevision }}</code></p>
  </section>
</template>
