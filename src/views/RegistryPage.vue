<script setup lang="ts">
import { computed, ref } from 'vue';
import PageHead from '../components/PageHead.vue';
import ExternalIcon from '../components/ExternalIcon.vue';
import { uuid } from '../bluetooth.ts';
import { registryEntries } from '../assigned-numbers.mjs';

const search = ref('');
const matches = computed(() => {
  const input = search.value.trim().toLowerCase();
  let token = input;
  try { token = uuid(input); } catch { /* Accept names and partial UUIDs too. */ }
  return registryEntries.filter(row => !input || row.uuid.includes(token) || row.name.toLowerCase().includes(input) || row.id?.toLowerCase().includes(input))
    .map(row => ({ key: `${row.file}-${row.uuid}`, uuid: row.uuid, text: [row.name, row.id, row.kind, row.file].filter(Boolean).join(' · ') }));
});
</script>

<template>
  <section class="instrument" aria-label="Registry">
    <PageHead title="Registry" icon="registry" />
    <label>Find by name, ID or UUID <input v-model="search" type="search" placeholder="e.g. Battery Level or 2a19"></label>
    <p class="muted">Definitions may also be found in the <ExternalIcon href="https://www.bluetooth.com/specifications/gss/" label="Open GATT Specification Supplement in a new tab">GATT Specification Supplement </ExternalIcon>, the <ExternalIcon href="https://www.bluetooth.com/specifications/specs/" label="Open Bluetooth SIG specifications in a new tab">Bluetooth service, profile and Core specifications </ExternalIcon>, or the device manufacturer's documentation.</p>
    <ul>
      <li v-for="result in matches.slice(0, 20)" :key="result.key">
        <a :href="`#/registry/${encodeURIComponent(result.uuid)}`">{{ result.text }}</a>
      </li>
      <li v-if="!matches.length">No matches.</li>
      <li v-if="matches.length > 20">{{ matches.length - 20 }} more…</li>
    </ul>
  </section>
</template>
