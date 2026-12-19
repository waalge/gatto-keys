<script setup lang="ts">
// Shared device-row card: name + id on the left, optional metrics in the
// middle (signal, last message, last connected — per-listing divergence),
// status dot + label on the right.
defineProps<{ href: string; name: string; id: string; status?: string; dot?: string | null }>();
defineEmits<{ navigate: [event: MouseEvent] }>();
</script>

<template>
  <a class="device-row" :href="href" @click="$emit('navigate', $event)">
    <span class="device-main">
      <span class="device-name">{{ name }}</span>
      <span class="muted">{{ id }}</span>
    </span>
    <slot name="metrics" />
    <span v-if="status" class="device-status" :aria-label="dot ? status : undefined" :title="dot ? status : undefined">
      <span v-if="dot" class="dot" :data-state="dot" aria-hidden="true"></span><template v-else>{{ status }}</template>
    </span>
  </a>
</template>
