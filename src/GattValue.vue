<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { hex, labelParts, parseHex, properties, type Characteristic, type Descriptor } from './bluetooth.ts';
import InlineHelp from './components/InlineHelp.vue';
import SendIcon from './icons/SendIcon.vue';
import gssData from './gss.json';
import { decodeUtf8, isUtf8Value } from './value-format.mjs';

const props = defineProps<{
  target: Characteristic | Descriptor;
  characteristic?: Characteristic;
  disabled: boolean;
  run: (label: string, operation: () => Promise<void>) => Promise<void>;
  subscribe: (target: Characteristic, listener: EventListener) => Promise<(() => Promise<void>) | null>;
}>();
const emit = defineEmits<{ log: [text: string]; subscription: [delta: number] }>();
const drafts = ref({ write: '', writeWithoutResponse: '' });
const textDrafts = ref({ write: '', writeWithoutResponse: '' });
const format = ref<'hex' | 'utf8'>('hex');
const expanded = ref(false);
const inputErrors = ref({ write: '', writeWithoutResponse: '' });
const errorId = useId();
const parts = computed(() => labelParts(props.target.uuid, props.characteristic ? 'characteristic' : 'descriptor'));
const refHref = computed(() => `#/registry/${encodeURIComponent(parts.value.uuid)}`);
const supportsUtf8 = computed(() => !!props.characteristic && !!parts.value.id && isUtf8Value((gssData as Record<string, { structure?: { type?: string; size?: string }[] }>)[parts.value.id]));
type ValueKey = 'read' | 'write' | 'writeWithoutResponse' | 'notify' | 'indicate';
const lastValues = ref<Partial<Record<ValueKey, { label: string; bytes: Uint8Array }>>>({});
function output(key: ValueKey) {
  const entry = lastValues.value[key];
  if (!entry) return '';
  const { label, bytes } = entry;
  if (format.value === 'utf8' && supportsUtf8.value) {
    const text = decodeUtf8(bytes);
    return `${label}: ${text === null ? '(invalid UTF-8; switch to hex to see bytes)' : text || '(empty)'}`;
  }
  return `${label}: ${hex(bytes) || '(empty)'}`;
}
const stop = ref<(() => Promise<void>) | null>(null);
const reportedProperties = computed(() => properties.filter(prop => props.characteristic?.properties[prop]));
const propertyNames: Record<(typeof properties)[number], string> = {
  broadcast: 'Broadcast', read: 'Read', writeWithoutResponse: 'Write without response', write: 'Write with response',
  notify: 'Notify', indicate: 'Indicate', authenticatedSignedWrites: 'Authenticated signed writes',
  reliableWrite: 'Reliable write', writableAuxiliaries: 'Writable auxiliaries',
};
const canWriteWithResponse = computed(() => !!props.characteristic?.properties.write && !!props.characteristic.writeValueWithResponse);
const canWriteWithoutResponse = computed(() => !!props.characteristic?.properties.writeWithoutResponse && !!props.characteristic.writeValueWithoutResponse);
const canSubscribe = computed(() => !!(props.characteristic?.properties.notify || props.characteristic?.properties.indicate) && !!props.characteristic?.startNotifications && !!props.characteristic?.stopNotifications);

function value(keys: ValueKey[], label: string, data: DataView | Uint8Array) {
  const raw = hex(data);
  const bytes = data instanceof DataView ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : data;
  for (const key of keys) lastValues.value[key] = { label, bytes: new Uint8Array(bytes) };
  emit('log', `${label} ${props.target.uuid}: ${raw.slice(0, 240) || '(empty)'}${raw.length > 240 ? '…' : ''}`);
}
function read() {
  return props.run('Read', async () => value(['read'], 'Read', await props.target.readValue()));
}
function write(method: 'writeValueWithResponse' | 'writeValueWithoutResponse', label: string) {
  let bytes: ReturnType<typeof parseHex>;
  const prop = method === 'writeValueWithResponse' ? 'write' : 'writeWithoutResponse';
  try { bytes = supportsUtf8.value && format.value === 'utf8' ? new TextEncoder().encode(textDrafts.value[prop]) : parseHex(drafts.value[prop]); inputErrors.value[prop] = ''; }
  catch (cause) { inputErrors.value[prop] = cause instanceof Error ? cause.message : String(cause); return; }
  return props.run(label, async () => {
    await props.characteristic![method]!(bytes);
    value([prop], label, bytes);
  });
}
function toggle() {
  return props.run('Subscription', async () => {
    if (stop.value) {
      await stop.value();
      stop.value = null;
      emit('subscription', -1);
      emit('log', `Unsubscribed ${props.target.uuid}.`);
    } else if (props.characteristic) {
      const characteristic = props.characteristic;
      stop.value = await props.subscribe(characteristic, () => {
        if (characteristic.value) {
          const keys: ValueKey[] = [];
          if (characteristic.properties.notify) keys.push('notify');
          if (characteristic.properties.indicate) keys.push('indicate');
          value(keys, 'Update', characteristic.value);
        }
      });
      if (stop.value) {
        emit('subscription', 1);
        emit('log', `Subscribed ${props.target.uuid}.`);
      }
    }
  });
}
</script>

<template>
  <div class="gatt-item">
    <div class="gatt-header">
      <button class="gatt-toggle" :aria-expanded="expanded" @click="expanded = !expanded">{{ parts.name }}</button>
      <InlineHelp v-if="parts.known" :label="characteristic ? 'Characteristic identifiers' : 'Descriptor identifiers'">
        <p class="ref">
          <a v-if="parts.id" :href="refHref">{{ parts.id }}</a>
          <a :href="refHref">{{ parts.uuid }}</a>
        </p>
      </InlineHelp>
    </div>
    <div v-show="expanded" class="gatt-content">
    <label v-if="supportsUtf8" class="value-format">Value format
      <select v-model="format" @change="inputErrors = { write: '', writeWithoutResponse: '' }"><option value="hex">Hex bytes</option><option value="utf8">UTF-8 text</option></select>
    </label>
    <template v-if="characteristic">
      <div class="properties-heading"><h3>Properties</h3><InlineHelp label="Characteristic properties"><p>Reported properties do not guarantee access; permissions, pairing or device state may prevent an operation.</p></InlineHelp></div>
      <p v-if="!reportedProperties.length">None exposed.</p>
      <section v-for="prop in reportedProperties" :key="prop" class="property-widget" :aria-label="`${propertyNames[prop]} property`">
        <h4 v-if="prop !== 'read' && !((prop === 'notify' || prop === 'indicate') && canSubscribe)">{{ propertyNames[prop] }}</h4>
        <div class="property-io">
          <template v-if="(prop === 'write' && canWriteWithResponse) || (prop === 'writeWithoutResponse' && canWriteWithoutResponse)">
            <input v-if="supportsUtf8 && format === 'utf8'" v-model="textDrafts[prop]" placeholder="Text to write" :aria-label="`UTF-8 text for ${propertyNames[prop]}`" spellcheck="false">
            <input v-else v-model="drafts[prop]" placeholder="e.g. 01 ff" :aria-label="`Hex bytes for ${propertyNames[prop]}`" :aria-invalid="!!inputErrors[prop]" :aria-describedby="inputErrors[prop] ? `${errorId}-${prop}` : undefined" spellcheck="false" @input="inputErrors[prop] = ''">
            <button class="icon-button" :disabled="disabled" :aria-label="propertyNames[prop]" :title="propertyNames[prop]" @click="write(prop === 'write' ? 'writeValueWithResponse' : 'writeValueWithoutResponse', propertyNames[prop])"><SendIcon /></button>
          </template>
          <button v-else-if="prop === 'read'" :disabled="disabled" @click="read">Read</button>
          <button v-else-if="(prop === 'notify' || prop === 'indicate') && canSubscribe" :disabled="disabled" :aria-pressed="!!stop" :aria-label="`${stop ? 'Unsubscribe from' : 'Subscribe to'} ${propertyNames[prop]}`" :title="`${stop ? 'Unsubscribe from' : 'Subscribe to'} ${propertyNames[prop]}`" @click="toggle">{{ propertyNames[prop] }}</button>
        </div>
        <p v-if="(prop === 'write' && !canWriteWithResponse) || (prop === 'writeWithoutResponse' && !canWriteWithoutResponse) || ((prop === 'notify' || prop === 'indicate') && !canSubscribe)">This operation is unavailable in this browser.</p>
        <p v-if="(prop === 'notify' || prop === 'indicate') && characteristic.properties.notify && characteristic.properties.indicate">Subscription is shared with {{ prop === 'notify' ? 'Indicate' : 'Notify' }}; the browser selects the mode.</p>
        <p v-if="(prop === 'write' || prop === 'writeWithoutResponse') && inputErrors[prop]" :id="`${errorId}-${prop}`" class="field-error" role="alert">{{ inputErrors[prop] }}</p>
        <pre v-if="(prop === 'read' || prop === 'write' || prop === 'writeWithoutResponse' || prop === 'notify' || prop === 'indicate') && output(prop)">{{ output(prop) }}</pre>
      </section>
    </template>
    <section v-else class="property-widget" aria-label="Read descriptor">
      <div class="property-io"><button :disabled="disabled" @click="read">Read</button></div>
      <pre v-if="output('read')">{{ output('read') }}</pre>
    </section>
    <slot />
    </div>
  </div>
</template>
