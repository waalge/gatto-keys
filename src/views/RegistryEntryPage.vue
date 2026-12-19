<script setup lang="ts">
// Registry entry page: assigned-numbers state first, then the connected
// devices whose GATT trees expose this UUID.
import { computed } from 'vue';
import PageHead from '../components/PageHead.vue';
import DeviceRow from '../components/DeviceRow.vue';
import RegistryDefinition from '../components/RegistryDefinition.vue';
import { findNumbers, type Kind } from '../bluetooth.ts';
import { registryRoute } from '../route.ts';
import { labels, dots } from '../runtime.ts';
import { useSessions, nameById } from '../devices/sessions.ts';
import { treeHasUuid } from '../devices/tree.ts';

const { runtimes } = useSessions();
const kindLabels: Record<Kind, string> = { service: 'Service', characteristic: 'Characteristic', descriptor: 'Descriptor' };
const entries = computed(() => {
  if (!registryRoute.value) return [];
  try { return findNumbers(registryRoute.value); } catch { return []; }
});
const entry = computed(() => entries.value[0]);

const devicesWith = computed(() => {
  const target = entry.value?.uuid;
  if (!target) return [];
  const rows: { id: string; name: string; status: string; dot: string }[] = [];
  for (const [id, runtime] of runtimes) {
    if (runtime.state !== 'connected') continue;
    const exposed = treeHasUuid(runtime.tree, target);
    if (exposed) rows.push({ id, name: nameById(id), status: labels[runtime.state], dot: dots[runtime.state] });
  }
  return rows;
});
</script>

<template>
  <section class="instrument" aria-label="Registry entry">
    <template v-if="entry">
      <PageHead back-href="#/registry" back-label="Registry">
        <template #title><h1>{{ entry.name }}</h1></template>
      </PageHead>
      <section v-for="row in entries" :key="`${row.file}-${row.uuid}`">
        <h2 v-if="entries.length > 1">{{ row.name }}</h2>
        <dl class="registry-identifiers">
          <dt>Type</dt><dd>{{ kindLabels[row.kind] }}</dd>
          <dt v-if="row.short">Short UUID</dt><dd v-if="row.short">0x{{ row.short }}</dd>
          <template v-if="row.id"><dt>Identifier</dt><dd>{{ row.id }}</dd></template>
          <dt>UUID</dt><dd>{{ row.uuid }}</dd>
          <dt>Source</dt><dd>{{ row.source }} · {{ row.file }}</dd>
        </dl>
        <RegistryDefinition :id="row.id" />
      </section>
      <p class="list-label">Devices</p>
      <ol class="device-list">
        <li v-for="row in devicesWith" :key="row.id">
          <DeviceRow :href="`#/device/${encodeURIComponent(row.id)}`" :name="row.name" :id="row.id" :status="row.status" :dot="row.dot" />
        </li>
      </ol>
      <p v-if="!devicesWith.length" class="muted">No connected device exposes this.</p>
    </template>
    <template v-else>
      <PageHead title="Registry" back-href="#/registry" back-label="Registry" />
      <p class="muted">No assigned-numbers entry for {{ registryRoute }}.</p>
    </template>
  </section>
</template>
