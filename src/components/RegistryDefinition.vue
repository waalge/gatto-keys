<script setup lang="ts">
import { computed } from 'vue';
import gssData from '../gss.json';
import { registryRevision } from '../assigned-numbers.mjs';
import ExternalIcon from './ExternalIcon.vue';

const props = defineProps<{ id?: string }>();
type Field = { field?: string; type?: string; size?: string; description?: string };
type Detail = { name?: string; description?: string; values?: Record<string, string>[] };
type Definition = { description?: string; structure?: Field[]; fields?: Detail[]; sourceFile: string };
const definition = computed(() => props.id ? (gssData as Record<string, Definition>)[props.id] : undefined);
const source = computed(() => `https://bitbucket.org/bluetooth-SIG/public/src/${registryRevision}/gss/${encodeURIComponent(definition.value?.sourceFile ?? '')}`);
// The GSS uses LaTeX cross references; the original specification remains authoritative.
function text(value?: string) { return (value ?? '').replace(/\\autoref\{[^}]+\}/g, 'the referenced section in the original specification'); }
</script>
<template>
  <section class="registry-definition" aria-label="Description">
    <h2>Description <ExternalIcon v-if="definition" :href="source" label="Open original GATT Specification Supplement entry in a new tab" /></h2>
    <template v-if="definition">
      <p class="definition-text">{{ text(definition.description) }}</p>
      <h3 v-if="definition.structure?.length">Structure</h3>
      <dl v-if="definition.structure?.length">
        <template v-for="(field, index) in definition.structure" :key="index">
          <dt><strong>{{ field.field }}</strong><span class="field-format"><span v-if="field.type"> · {{ field.type }}</span><span v-if="field.size"> · {{ field.size }} byte(s)</span></span></dt>
          <dd v-if="field.description" class="definition-text">{{ text(field.description) }}</dd>
        </template>
      </dl>
      <template v-for="(field, index) in definition.fields" :key="index">
        <h3>{{ field.name }}</h3>
        <p v-if="field.description" class="definition-text">{{ text(field.description) }}</p>
        <ul v-if="field.values?.length">
          <li v-for="(row, i) in field.values" :key="i" class="definition-text"><span v-for="(value, key) in row" :key="key"><template v-if="value"><strong>{{ String(key).replaceAll('_', ' ') }}:</strong> {{ text(value) }} </template></span></li>
        </ul>
      </template>
    </template>
    <p v-else class="muted">No definition is available in the current registry snapshot.</p>

  </section>
</template>
