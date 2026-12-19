<script setup lang="ts">
import { computed, ref } from 'vue';
import PageHead from '../components/PageHead.vue';
import DeviceRow from '../components/DeviceRow.vue';
import { labels, dots } from '../runtime.ts';
import { adapter, demo } from '../adapter.ts';
import DemoSessionLab from '../components/DemoSessionLab.vue';
import { useSessions, nameById } from './sessions.ts';
import { useDeviceDirectory, lastConnected } from './directory.ts';
defineEmits<{ scan: [] }>();

const { runtimes } = useSessions();
const { devices, cache } = useDeviceDirectory();

const sort = ref<'recent' | 'name'>('recent');
const filter = ref<'all' | 'connected' | 'ungranted'>('all');

interface Row { id: string; name: string; status: string; dot: string | null; connected: boolean; ungranted: boolean; last: number }

// One row per device: granted, live-runtime, or cache-only; never duplicated.
const rows = computed<Row[]>(() => {
  const list: Row[] = [];
  const seen = new Set<string>();
  for (const id of new Set([...devices.value.map(item => item.id), ...runtimes.keys()])) {
    seen.add(id);
    const state = runtimes.get(id)?.state ?? 'idle';
    list.push({ id, name: nameById(id), status: labels[state], dot: dots[state], connected: state === 'connected', ungranted: false, last: lastConnected.value[id] ?? 0 });
  }
  for (const entry of cache.value) {
    if (seen.has(entry.id)) continue;
    list.push({ id: entry.id, name: nameById(entry.id), status: 'Scan to reconnect', dot: null, connected: false, ungranted: true, last: entry.lastConnected ?? 0 });
  }
  return list;
});
const visible = computed(() => {
  let list = rows.value;
  if (filter.value === 'connected') list = list.filter(row => row.connected);
  if (filter.value === 'ungranted') list = list.filter(row => row.ungranted);
  const byName = (a: Row, b: Row) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  return sort.value === 'name' ? [...list].sort(byName) : [...list].sort((a, b) => b.last - a.last || byName(a, b));
});

function when(stamp: number) {
  const seconds = Math.round((Date.now() - stamp) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return new Date(stamp).toLocaleDateString();
}
</script>

<template>
  <section class="instrument" aria-label="Devices">
    <PageHead title="Devices" icon="device">
      <template #actions>
        <button class="primary icon-button" aria-label="Scan for a device" title="Scan for a device" :disabled="!adapter" @click="$emit('scan')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        </button>
      </template>
    </PageHead>
    <details class="list-controls">
      <summary>Sort &amp; filter</summary>
      <div class="control-group">
        <span class="control-label">Sort</span>
        <div class="segment" role="group" aria-label="Sort devices">
          <button type="button" :aria-pressed="sort === 'recent'" @click="sort = 'recent'">Latest linked</button>
          <button type="button" :aria-pressed="sort === 'name'" @click="sort = 'name'">Name</button>
        </div>
      </div>
      <div class="control-group">
        <span class="control-label">Show</span>
        <div class="segment" role="group" aria-label="Filter devices">
          <button type="button" :aria-pressed="filter === 'all'" @click="filter = 'all'">All</button>
          <button type="button" :aria-pressed="filter === 'connected'" @click="filter = 'connected'">Linked</button>
          <button type="button" :aria-pressed="filter === 'ungranted'" @click="filter = 'ungranted'">Not granted</button>
        </div>
      </div>
    </details>
    <ol class="device-list">
      <li v-for="row in visible" :key="row.id">
        <DeviceRow :href="`#/device/${encodeURIComponent(row.id)}`" :name="row.name" :id="row.id" :status="row.status" :dot="row.dot">
          <template #metrics>
            <span v-if="row.last" :title="new Date(row.last).toLocaleString()">{{ when(row.last) }}</span>
          </template>
        </DeviceRow>
      </li>
    </ol>
    <p v-if="!visible.length" class="muted">No devices.</p>
    <details v-if="demo" class="demo-lab-disclosure">
      <summary>Try the demo byte session</summary>
      <DemoSessionLab />
    </details>
  </section>
</template>
