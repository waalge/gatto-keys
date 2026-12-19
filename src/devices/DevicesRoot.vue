<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { route, actionRoute, scanRoute, wizardRoute } from '../route.ts';
import { selecting, demoChoices, chooseDemo } from './scan.ts';
import { useSessions, connect } from './sessions.ts';
import { useDeviceDirectory, listDevices } from './directory.ts';
import { run } from '../stores/error.ts';
import DevicesPage from './DevicesPage.vue';
import DevicePage from './DevicePage.vue';
import GattActionPage from './GattActionPage.vue';

const { saved, auto, devices } = useDeviceDirectory();
const { managing } = useSessions();
const showList = computed(() => !route.value && !actionRoute.value);
watch([scanRoute, wizardRoute], ([scan, wizard]) => {
  if (scan) location.replace('#/devices');
  else if (wizard) location.replace(`#/device/${encodeURIComponent(wizard)}`);
}, { immediate: true });
onMounted(() => {
  void run('Restore saved choice', async () => {
    await listDevices();
    const remembered = devices.value.find(item => item.id === saved.value);
    if (auto.value && remembered && !(selecting.value || managing.value)) await connect(remembered, 'auto reconnect');
  });
});
</script>
<template>
  <div>
    <DevicesPage v-show="showList" />
    <DevicePage v-if="route" :key="route" />
    <GattActionPage v-if="actionRoute" :key="`${actionRoute.deviceId}/${actionRoute.token}`" :device-id="actionRoute.deviceId" :token="actionRoute.token" />
    <div v-if="demoChoices" role="dialog" aria-modal="true" aria-label="Choose demo device" class="instrument">
      <h2>Choose a demo device</h2>
      <p v-if="!demoChoices.length">No matching devices.</p>
      <ul><li v-for="device in demoChoices" :key="device.id"><button @click="chooseDemo(device)">{{ device.name }}</button></li></ul>
      <button @click="chooseDemo(null)">Cancel</button>
    </div>
  </div>
</template>
