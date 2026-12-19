<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue';
import { hex, parseHex } from '../bluetooth.ts';
import { createFakeApplicationSession, type FakeApplicationSession, type FakeSessionState } from '../fakeApplicationSession.ts';

// This lab deliberately does not use the demo GATT adapter. Its manually
// completed sink makes queued and ambiguous sends observable without hardware.
const session = shallowRef<FakeApplicationSession>();
const state = shallowRef<FakeSessionState>();
const outgoing = ref('');
const incoming = ref('');
const outgoingError = ref('');
const incomingError = ref('');
const records = ref<{ id: number; text: string }[]>([]);
const pending = shallowRef<{ resolve: () => void; reject: () => void }>();
let nextSession = 0;
let nextRecord = 0;
let unsubscribeState = () => {};
let unsubscribeReceived = () => {};

function add(text: string) {
  const id = ++nextRecord;
  records.value = [...records.value, { id, text }].slice(-50);
  return id;
}
function update(id: number, text: string) {
  records.value = records.value.map(item => item.id === id ? { id, text } : item);
}
function start() {
  if (session.value && !session.value.state.closed) return;
  unsubscribeState();
  unsubscribeReceived();
  const id = `demo-${++nextSession}`;
  const next = createFakeApplicationSession({
    deviceId: 'demo-session-lab', sessionId: id,
    sink: () => new Promise<void>((resolve, reject) => {
      pending.value = { resolve, reject: () => reject(new Error('Simulated failure')) };
    }),
  });
  session.value = next;
  unsubscribeState = next.subscribeState(value => { state.value = value; });
  unsubscribeReceived = next.subscribeReceived(event => add(`${event.sessionId} received: ${hex(event.bytes)}`));
  next.ready();
  add(`${id} ready`);
}
function disconnect() {
  session.value?.close();
  // Release the simulated sink only after close has settled its outcome.
  pending.value?.resolve();
  pending.value = undefined;
}
function complete(fail = false) {
  const operation = pending.value;
  pending.value = undefined;
  if (fail) operation?.reject(); else operation?.resolve();
}
function readHex(value: string, error: typeof outgoingError) {
  try { const bytes = parseHex(value); error.value = ''; return bytes; }
  catch { error.value = 'Enter complete hex bytes, for example 01 ff.'; return null; }
}
async function send() {
  const target = session.value;
  const bytes = readHex(outgoing.value, outgoingError);
  if (!target || !bytes) return;
  const description = `${target.state.sessionId} send ${hex(bytes)}`;
  const id = add(`${description}: pending`);
  const outcome = await target.bytes.send(bytes);
  update(id, `${description}: ${outcome.status}${'reason' in outcome ? ` (${outcome.reason})` : ''}`);
}
function receive() {
  const bytes = readHex(incoming.value, incomingError);
  if (bytes) session.value?.receive(bytes);
}
onBeforeUnmount(() => { disconnect(); unsubscribeState(); unsubscribeReceived(); });
start();
</script>

<template>
  <section class="device-section demo-session-lab" aria-labelledby="demo-session-heading">
    <h2 id="demo-session-heading">Demo byte session</h2>
    <p class="muted">Independent simulation, not a GATT device or secure connection. Complete or fail each simulated write to explore the queue. Nothing is sent to Bluetooth.</p>
    <p aria-live="polite">Session {{ state?.sessionId }}: {{ state?.ready ? 'ready' : 'disconnected' }}</p>
    <div class="buttons">
      <button v-if="state?.ready" type="button" @click="disconnect">Disconnect demo session</button>
      <button v-else type="button" @click="start">Start new demo session</button>
      <button type="button" :disabled="!pending" @click="complete()">Complete simulated write</button>
      <button type="button" :disabled="!pending" @click="complete(true)">Fail simulated write</button>
    </div>
    <p class="muted">Completed means the simulated sink finished, not that a device processed the bytes. Failed or interrupted writes may have an unknown outcome and are never retried. Input fields stay unchanged after sending or disconnecting.</p>
    <form @submit.prevent="send">
      <label for="demo-send">Bytes to send (hex)</label>
      <div class="buttons"><input id="demo-send" v-model="outgoing" spellcheck="false" autocomplete="off" :aria-invalid="!!outgoingError" :aria-describedby="outgoingError ? 'demo-send-error' : undefined"><button type="submit" :disabled="!state?.ready">Send bytes</button></div>
      <p v-if="outgoingError" id="demo-send-error" role="alert">{{ outgoingError }}</p>
    </form>
    <form @submit.prevent="receive">
      <label for="demo-receive">Simulated incoming bytes (hex)</label>
      <div class="buttons"><input id="demo-receive" v-model="incoming" spellcheck="false" autocomplete="off" :aria-invalid="!!incomingError" :aria-describedby="incomingError ? 'demo-receive-error' : undefined"><button type="submit" :disabled="!state?.ready">Simulate receive</button></div>
      <p v-if="incomingError" id="demo-receive-error" role="alert">{{ incomingError }}</p>
    </form>
    <h3>Session activity</h3>
    <p class="muted">Showing the most recent 50 entries.</p>
    <ol aria-label="Demo session activity" aria-live="polite"><li v-for="record in records" :key="record.id">{{ record.text }}</li></ol>
  </section>
</template>
