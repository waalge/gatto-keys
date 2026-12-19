<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import PageHead from '../components/PageHead.vue';
import { hex, labelParts, parseHex } from '../bluetooth.ts';
import { decodeUtf8, isUtf8Value } from '../value-format.mjs';
import gssData from '../gss.json';
import { gattRun, subscribeOf, nameById } from './sessions.ts';
import { reserveSubscription } from './subscription-reservations.ts';
import { run } from '../stores/error.ts';
import { actionTarget, isLive } from './action-targets.ts';
import { baseusHint } from './baseus-hints.mjs';

const props = defineProps<{ deviceId: string; token: string }>();
const target = computed(() => actionTarget(props.deviceId, props.token));
const live = computed(() => !!target.value && isLive(target.value));
const format = ref<'hex' | 'utf8'>('hex');
const draft = ref('');
const error = ref('');
const result = ref<Uint8Array | null>(null);
const sent = ref(false);
const pending = ref(false);
const stopping = ref(false);
const stop = ref<(() => Promise<void>) | null>(null);
let generation = 0;
const characteristic = computed(() => target.value?.item.characteristic);
const withResponse = computed(() => !!characteristic.value?.properties.write && !!characteristic.value.writeValueWithResponse);
const withoutResponse = computed(() => !!characteristic.value?.properties.writeWithoutResponse && !!characteristic.value.writeValueWithoutResponse);
const mode = ref<'with' | 'without'>(withResponse.value ? 'with' : 'without');
const supportsUtf8 = computed(() => { const c = characteristic.value; if (!c || target.value?.descriptor) return false; const id = labelParts(c.uuid, 'characteristic').id; return !!id && isUtf8Value((gssData as Record<string, { structure?: { type?: string; size?: string }[] }>)[id]); });
const output = computed(() => { if (!result.value) return ''; if (format.value === 'utf8' && supportsUtf8.value) return decodeUtf8(result.value) ?? '(invalid UTF-8; switch to hex)'; return hex(result.value) || '(empty)'; });
const details = computed(() => ({ serviceUuid: target.value?.service.service.uuid ?? '', characteristicUuid: characteristic.value?.uuid ?? '', ...(target.value?.descriptor ? { descriptorUuid: target.value.descriptor.uuid } : {}) }));
function valid(epoch: number) { return epoch === generation && live.value && location.hash === `#/action/${encodeURIComponent(props.deviceId)}/${props.token}`; }
function capture(data: DataView) { result.value = new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)); }
async function read() {
  const t = target.value; if (!t || !live.value || pending.value) return;
  const epoch = generation; pending.value = true;
  await gattRun(t.runtime)('Read', async () => { const data = await (t.descriptor ?? t.item.characteristic).readValue(); if (valid(epoch)) capture(data); return { byteCount: data.byteLength }; }, details.value);
  if (valid(epoch)) pending.value = false;
}
async function write() {
  const t = target.value; if (!t || !live.value || pending.value) return;
  let bytes: Uint8Array<ArrayBuffer>; try { bytes = supportsUtf8.value && format.value === 'utf8' ? new TextEncoder().encode(draft.value) : parseHex(draft.value); error.value = ''; } catch (e) { error.value = e instanceof Error ? e.message : String(e); return; }
  const epoch = generation; pending.value = true; sent.value = false;
  await gattRun(t.runtime)('Write', async () => { const c = t.item.characteristic; if (mode.value === 'with') await c.writeValueWithResponse!(bytes); else await c.writeValueWithoutResponse!(bytes); if (valid(epoch)) sent.value = true; }, { ...details.value, byteCount: bytes.byteLength });
  if (valid(epoch)) pending.value = false;
}
async function teardown(unsubscribe: () => Promise<void>) {
  stopping.value = true;
  try { await run('Stop subscription', unsubscribe); } finally { stopping.value = false; }
}
async function start() {
  const t = target.value; if (!t || !live.value || pending.value || stop.value || stopping.value) return;
  const epoch = generation; pending.value = true;
  // Reserve before Start settles, so discovery cannot race the subscription.
  const release = reserveSubscription(t.runtime);
  let unsubscribe: (() => Promise<void>) | null = null;
  await gattRun(t.runtime)('Start subscription', async () => {
    unsubscribe = await subscribeOf(t.runtime)(t.item.characteristic, () => { if (valid(epoch) && t.item.characteristic.value) capture(t.item.characteristic.value); }, details.value);
    return { subscribed: !!unsubscribe };
  }, details.value);
  if (unsubscribe) {
    const fn = unsubscribe as () => Promise<void>;
    const reservedStop = async () => { try { await fn(); } finally { release(); } };
    if (valid(epoch)) stop.value = reservedStop;
    else await teardown(reservedStop);
  } else release();
  if (valid(epoch)) pending.value = false;
}
async function stopWatch() { const fn = stop.value; if (!fn) return; stop.value = null; await teardown(fn); }
function invalidate() { generation++; const fn = stop.value; stop.value = null; if (fn) void teardown(fn); }
watch(live, value => { if (!value) invalidate(); }, { flush: 'sync' });
watch(target, () => invalidate(), { flush: 'sync' });
onBeforeUnmount(() => invalidate());
</script>

<template>
  <section class="instrument" aria-label="GATT action">
    <PageHead :back-href="`#/device/${encodeURIComponent(deviceId)}`" back-label="Device"><template #title><h1>{{ target ? (target.action === 'read' ? 'Read' : target.action === 'write' ? 'Write' : 'Watch') : 'Action' }}</h1></template></PageHead>
    <p v-if="!live" role="status">This target is stale or disconnected. Return to the device and select an action again.</p>
    <template v-else-if="target">
      <nav aria-label="Target"><a :href="`#/device/${encodeURIComponent(deviceId)}`">Device</a> / {{ nameById(deviceId) }} / {{ labelParts(target.service.service.uuid, 'service').name }} / {{ labelParts(target.item.characteristic.uuid, 'characteristic').name }}<template v-if="target.descriptor"> / {{ labelParts(target.descriptor.uuid, 'descriptor').name }}</template></nav>
      <p class="muted">{{ target.service.service.uuid }} / {{ target.item.characteristic.uuid }}<template v-if="target.descriptor"> / {{ target.descriptor.uuid }}</template></p>
      <label v-if="supportsUtf8">Format <select v-model="format"><option value="hex">Hex bytes</option><option value="utf8">UTF-8 text</option></select></label>
      <section v-if="target.action === 'read'"><button :disabled="pending || target.runtime.gattBusy" @click="read">Read</button></section>
      <section v-else-if="target.action === 'write'">
        <label v-if="withResponse && withoutResponse">Mode <select v-model="mode"><option value="with">With response</option><option value="without">Without response</option></select></label>
        <label>Value <input v-model="draft" :placeholder="format === 'hex' ? 'e.g. 01 ff' : 'Text'" spellcheck="false"></label>
        <button :disabled="pending || target.runtime.gattBusy" @click="write">Send</button><p v-if="error" role="alert">{{ error }}</p><p v-if="sent">Write completed. This does not confirm that the device applied a change.</p>
      </section>
      <section v-else><button v-if="!stop" :disabled="pending || stopping || target.runtime.gattBusy" @click="start">Start</button><button v-else :disabled="stopping" @click="stopWatch">Stop</button></section>
      <pre v-if="result">{{ output }}</pre>
      <details v-if="baseusHint(target.action, target.service.service.uuid, target.item.characteristic.uuid, !!target.descriptor)">
        <summary>Baseus protocol hints</summary>
        <p>These examples come from the third-party baseus-desktop project, not the Bluetooth SIG. Shared UUIDs do not identify this device or establish protocol compatibility. EP10 is not covered; firmware support is unspecified. Do not send commands without verifying your device.</p>
        <template v-if="target.action === 'write'">
          <p>The project's example uses these plain command bytes. They are examples, not automatic actions; other models or firmware may use different framing.</p>
          <ul><li>Bass BC1 / Bowie MC1: <code>BA 02</code> — request battery; <code>BA 01</code> — request status dump</li><li>BP1 Pro ANC: <code>BA 24 01</code> / <code>BA 24 00</code> — game mode on / off</li><li>BP1 Pro ANC: <code>BA 34 00 FF</code> / <code>BA 34 01 68</code> / <code>BA 34 02 FF</code> — ANC off / on / transparency</li></ul>
          <p>A completed write or acknowledgement does not necessarily establish the resulting state.</p>
          <a href="https://github.com/elaxptr/baseus-desktop/blob/afa90bd436273d9e75af175b10a7871f35b1fb62/crates/baseus-transport/examples/connect.rs" target="_blank" rel="noopener noreferrer">Command example source</a>
        </template>
        <template v-else>
          <p>For BP1 Pro ANC, the source decodes <code>AA 02 L 00 R 01</code> as left and right battery percentages (the marker bytes are not charging flags), and <code>AA 23 00</code> / <code>AA 23 01</code> as game mode off / on. It describes <code>AA 30</code> as a periodic keepalive, not ANC state. ANC acknowledgements can vary by firmware and may not report the actual mode.</p>
          <a href="https://github.com/elaxptr/baseus-desktop/blob/afa90bd436273d9e75af175b10a7871f35b1fb62/crates/baseus-protocol/src/models/bp1_pro_anc.rs" target="_blank" rel="noopener noreferrer">Decoder source</a>
        </template>
      </details>
    </template>
  </section>
</template>
