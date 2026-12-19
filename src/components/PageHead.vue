<script setup lang="ts">
// Standardized page layout: optional [<] back (link or button) on the left,
// title in the middle, actions on the right.
defineProps<{ title?: string; icon?: 'device' | 'registry' | 'activity' | 'settings' | 'help'; backLabel?: string; backHref?: string }>();
defineEmits<{ back: [] }>();
</script>

<template>
  <header class="page-head">
    <a v-if="backHref" class="back" :href="backHref" :aria-label="backLabel" :title="backLabel">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
    </a>
    <button v-else-if="backLabel" type="button" class="back" :aria-label="backLabel" :title="backLabel" @click="$emit('back')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
    </button>
    <span v-else-if="icon" class="page-icon" aria-hidden="true"><svg><use :href="`./tab-icons.svg#${icon}`" /></svg></span>
    <slot name="title"><h1>{{ title }}</h1></slot>
    <slot name="actions" />
  </header>
</template>
