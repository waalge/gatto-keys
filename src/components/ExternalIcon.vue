<script setup lang="ts">
defineProps<{ href: string; label: string }>();
</script>
<template>
  <a :href="href" :aria-label="label" :title="label" target="_blank" rel="noopener noreferrer"><slot /><svg class="external-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5h6v6M19 5l-9 9M19 13v6H5V5h6" /></svg></a>
</template>
