<script setup lang="ts">
// Registry entry page: assigned-numbers state first, then the connected
// devices whose GATT trees expose this UUID.
import { computed } from 'vue';
import PageHead from '../components/PageHead.vue';
import DeviceRow from '../components/DeviceRow.vue';
import RegistryDefinition from '../components/RegistryDefinition.vue';
import { findNumber, type Kind } from '../bluetooth.ts';
import { registryRoute } from '../route.ts';
import { labels, dots } from '../runtime.ts';
import { useSessions, nameById } from '../devices/sessions.ts';
import { treeHasUuid } from '../devices/tree.ts';

const { runtimes } = useSessions();
const kindLabels: Record<Kind, string> = { service: 'Service', member: 'Member UUID', characteristic: 'Characteristic', descriptor: 'Descriptor', declaration: 'Declaration' };
const entry = computed(() => {
  if (!registryRoute.value) return null;
  try { return findNumber(registryRoute.value); } catch { return null; }
});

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
      <dl class="registry-identifiers">
        <dt>Type</dt><dd>{{ kindLabels[entry.kind] }}</dd>
        <dt>Short UUID</dt><dd>0x{{ entry.short }}</dd>
        <template v-if="entry.id"><dt>Identifier</dt><dd>{{ entry.id }}</dd></template>
        <dt>UUID</dt><dd>{{ entry.uuid }}</dd>
      </dl>
      <RegistryDefinition :id="entry.id" />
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
