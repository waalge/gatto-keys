<script setup lang="ts">
import PageHead from '../components/PageHead.vue';
import { activity, clearActivity, diagnosticReport, droppedActivity } from '../stores/activity.ts';

function downloadDiagnostics() {
  const report = diagnosticReport();
  const blob = new Blob([JSON.stringify(report, null, 2), '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `gatto-diagnostics-${report.exportedAt.replace(/[:.]/g, '-')}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
</script>

<template>
  <section class="instrument" aria-label="Activity">
    <PageHead title="Activity" icon="activity">
      <template #actions>
        <button class="icon-button" :disabled="!activity.length" aria-label="Clear activity" title="Clear activity" @click="clearActivity">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2m-8 0 1 13h8l1-13"/></svg>
        </button>
      </template>
    </PageHead>
    <p class="muted">Diagnostics stay in this tab until you reload or clear them. The download includes device names and service UUIDs but not raw GATT values. Review it before sharing.</p>
    <p><button type="button" @click="downloadDiagnostics">Download diagnostics</button></p>
    <p v-if="droppedActivity" class="muted">Older events omitted: {{ droppedActivity }}.</p>
    <ol class="log" aria-label="Newest events first">
      <li v-for="item in activity" :key="item.id">
        <time :datetime="item.at">{{ new Date(item.at).toLocaleTimeString() }}</time> · {{ item.text }}
        <template v-if="item.details?.device"> ({{ item.details.device }})</template>
        <details v-if="item.details"><summary>Details</summary><pre>{{ JSON.stringify(item.details, null, 2) }}</pre></details>
      </li>
    </ol>
  </section>
</template>
