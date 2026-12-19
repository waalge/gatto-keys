<script setup lang="ts">
import HelpIcon from '../icons/HelpIcon.vue';
defineProps<{ label: string }>();
</script>

<template>
  <details class="inline-help">
    <summary :aria-label="`Help: ${label}`" :title="`Help: ${label}`">
      <HelpIcon />
    </summary>
    <div class="help-content"><slot /></div>
  </details>
</template>
