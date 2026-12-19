<script setup lang="ts">
import PageHead from '../components/PageHead.vue';
import { activity, clearActivity } from '../stores/activity.ts';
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
    <ol class="log" aria-label="Newest events first">
      <li v-for="item in activity" :key="item.id">{{ item.text }}</li>
    </ol>
  </section>
</template>
