<script setup lang="ts">
import PageHead from '../components/PageHead.vue';
import { demo } from '../adapter.ts';
import { useDeviceDirectory, toggleAuto, clearSaved } from '../devices/directory.ts';

const { auto, saved } = useDeviceDirectory();
function toggleDemo() { location.href = demo ? './' : '?demo'; }
</script>

<template>
  <section class="instrument" aria-label="Settings">
    <PageHead title="Settings" icon="settings" />
    <label class="check"><input v-model="auto" type="checkbox" class="toggle" role="switch" @change="toggleAuto"> Auto-connect saved choice</label>
    <label class="check"><input type="checkbox" class="toggle" role="switch" :checked="demo" @change="toggleDemo"> Demo mode</label>
    <div class="buttons"><button :disabled="!saved" @click="clearSaved">Forget saved choice</button></div>
  </section>
</template>
