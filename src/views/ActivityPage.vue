<script setup lang="ts">
import PageHead from '../components/PageHead.vue';
import ForgetIcon from '../icons/ForgetIcon.vue';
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
        <div class="buttons">
          <button type="button" class="icon-button" aria-label="Download diagnostics" title="Download diagnostics" @click="downloadDiagnostics"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 18v2h16v-2"/></svg></button>
          <button class="icon-button" :disabled="!activity.length" aria-label="Clear activity" title="Clear activity" @click="clearActivity"><ForgetIcon /></button>
        </div>
      </template>
    </PageHead>
    <p class="muted">Diagnostics stay in this tab until you reload or clear them. The download includes device names and service UUIDs but not raw GATT values. Review it before sharing.</p>
    <p v-if="droppedActivity" class="muted">Older events omitted: {{ droppedActivity }}.</p>
    <ol class="log rows" aria-label="Newest events first">
      <li v-for="item in activity" :key="item.id" class="list-row">
        <time :datetime="item.at">{{ new Date(item.at).toLocaleTimeString() }}</time> · {{ item.text }}
        <template v-if="item.details?.device"> ({{ item.details.device }})</template>
        <details v-if="item.details"><summary>Details</summary><pre>{{ JSON.stringify(item.details, null, 2) }}</pre></details>
      </li>
    </ol>
  </section>
</template>
