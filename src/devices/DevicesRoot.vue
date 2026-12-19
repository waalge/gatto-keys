<script setup lang="ts">
// Device-level routing: list | scanner | device page (hash-routed).
import { computed, onMounted, watch } from 'vue';
import { route, scanRoute, wizardRoute } from '../route.ts';
import { useScan, scanPage, stopScan, selecting } from './scan.ts';
import { useSessions, connect } from './sessions.ts';
import { useDeviceDirectory, listDevices } from './directory.ts';
import { run } from '../stores/error.ts';
import DevicesPage from './DevicesPage.vue';
import ScannerPage from './ScannerPage.vue';
import DevicePage from './DevicePage.vue';
import DeviceWizard from './DeviceWizard.vue';

const { saved, auto, devices } = useDeviceDirectory();
const { managing } = useSessions();
const showList = computed(() => !route.value && !scanRoute.value && !wizardRoute.value);
const showScanner = scanRoute;

watch(scanRoute, () => { stopScan(); scanPage.value = 0; }, { immediate: true });
function open() { location.hash = '#/scan'; }
function back() {
  if (scanPage.value) { stopScan(); scanPage.value = 0; }
  else location.hash = '#/devices';
}

onMounted(() => {
  void run('Restore saved choice', async () => {
    await listDevices();
    const rememberedDevice = devices.value.find(item => item.id === saved.value);
    if (auto.value && rememberedDevice && !(selecting.value || managing.value)) await connect(rememberedDevice, 'auto reconnect');
  });
});
</script>

<template>
  <!-- Single root: v-show from the shell cannot target a fragment. -->
  <div>
    <DevicesPage v-show="showList" @scan="open" />
    <ScannerPage v-show="showScanner" @back="back" />
    <DeviceWizard v-if="wizardRoute" />
    <DevicePage v-show="!!route" />
  </div>
</template>
