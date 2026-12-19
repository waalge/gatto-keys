<script setup lang="ts">
import { nextTick, watch } from 'vue';
import PageHead from '../components/PageHead.vue';
import { faqTopic } from '../route.ts';

watch(faqTopic, async topic => {
  if (!topic) return;
  await nextTick();
  document.getElementById(`faq-${topic}`)?.scrollIntoView({ block: 'start' });
}, { immediate: true });
</script>

<template>
  <section class="instrument" aria-label="Help">
    <PageHead title="Help" icon="help" />
    <section id="faq-support">
      <h2>What do I need to use Bluetooth?</h2>
      <p>Use a browser that supports Web Bluetooth, such as Chrome on Android, on HTTPS or localhost. Enable Bluetooth and grant any permissions requested by the browser or operating system. Demo mode works without Bluetooth.</p>
    </section>
    <section id="faq-troubleshooting">
      <h2>Why can't I find or connect to my device?</h2>
      <p>Check that the device is nearby, powered on and advertising, and that Bluetooth and browser permissions are enabled. Check the service filters, or try without filters. A device already connected to another app may not accept another connection.</p>
    </section>
    <section id="faq-status">
      <h2>What do the status colours mean?</h2>
      <p>Green means connected, amber means connecting, grey means no link, and red means a link error. The toolbar shows the worst state across device sessions: error, no link, connecting, then connected. Hover or use a screen reader for the status text.</p>
    </section>
    <section id="faq-discover">
      <h2>What does Discover services do?</h2>
      <p>It asks a connected device for its accessible GATT services, characteristics and descriptors. Access is limited by the services requested when the device was selected and by browser and device permissions.</p>
    </section>
    <section id="faq-watch">
      <h2>What does Watch advertisements do?</h2>
      <p>It listens for Bluetooth advertisements from the selected device and displays received data. Stop watching to end the listener. Availability depends on browser support.</p>
    </section>
    <section id="faq-forget">
      <h2>What does Forget device do?</h2>
      <p>It asks the browser to remove its grant for this device. You must select the device again to grant access. This does not factory-reset the device.</p>
    </section>
    <section id="faq-filters">
      <h2>What are service UUID filters and additional access?</h2>
      <p>Service UUID filters restrict which devices the browser chooser offers. Additional access requests permission to use services without using them to filter the chooser. Enter the services you need before selecting a device; browser support and device permissions still apply.</p>
    </section>
    <section id="faq-name">
      <h2>What is a pretty name?</h2>
      <p>A local nickname for the device in this app. Changing it does not rename the Bluetooth device itself.</p>
    </section>
  </section>
</template>
