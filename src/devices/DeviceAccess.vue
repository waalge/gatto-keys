<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { chooserOptions, reason } from '../bluetooth.ts';
import { adapter } from '../adapter.ts';
import { registryEntries } from '../assigned-numbers.mjs';
import { route } from '../route.ts';
import { knownServices } from './directory.ts';
import { choose, selecting, accessMessage } from './scan.ts';

const draft = ref('');
const search = ref('');
watch(route, id => { draft.value = id ? knownServices.list(id).join('\n') : ''; search.value = ''; accessMessage.value = ''; }, { immediate: true });
const matches = computed(() => {
  const query = search.value.trim().toLowerCase();
  if (query.length < 2) return [];
  return registryEntries.filter(row => row.kind === 'service' && [row.name, row.uuid, row.id ?? ''].some(value => value.toLowerCase().includes(query)))
    .filter((row, index, rows) => rows.findIndex(other => other.uuid === row.uuid) === index).slice(0, 8);
});
const error = computed(() => { try { chooserOptions({ extra: draft.value, standard: true }); return ''; } catch (cause) { return reason(cause); } });
function add(value: string) { draft.value = [draft.value.trim(), value].filter(Boolean).join('\n'); }
function remember() {
  if (!route.value || error.value) return;
  for (const value of draft.value.split(/[\s,]+/).filter(Boolean)) knownServices.add(route.value, value);
}
function clearSaved() { if (route.value) knownServices.clear(route.value); }
</script>
<template>
  <details class="device-section">
    <summary>Access</summary>
    <p>Request additional services without filtering the chooser. Select the same device. A request is not a guarantee of access; saved UUIDs and discovered services are separate.</p>
    <label>Search registry <input v-model="search" type="search" spellcheck="false"></label>
    <ul v-if="matches.length"><li v-for="row in matches" :key="row.uuid" class="split-row"><span class="row-label">{{ row.name }} <code>{{ row.uuid }}</code></span> <button :aria-label="`Add ${row.name}`" @click="add(row.uuid)">Add</button></li></ul>
    <label>Additional service UUIDs <textarea v-model="draft" spellcheck="false" placeholder="One UUID per line"></textarea></label>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="accessMessage" role="status">{{ accessMessage }}</p>
    <p>Review these UUIDs before requesting. Standard services are also requested. You can remember UUIDs locally for later; this does not request access.</p>
    <button :disabled="!!error || !route || !draft.trim()" @click="remember">Remember</button>
    <button :disabled="!route || !knownServices.list(route).length" @click="clearSaved">Clear</button>
    <button :disabled="!adapter || selecting || !!error || !route" @click="choose('', draft, route!)">Request</button>
  </details>
</template>
