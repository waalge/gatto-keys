# Gatto: from GATT inspector to device controls

## Two reference devices

### ESP32-C3: a controlled, bidirectional example

Use a small BLE GATT firmware we control. Give it a write-with-response characteristic for commands and a readable, notifiable characteristic for reported state. Start with a logical on/off flag (also drive an LED if the board supports it). The user sees **On**, **Off**, and the state reported by the device, not hex fields. The GATT write result and the device's reported state are separate: a completed write is not grounds to flip the displayed state. Agree on UUIDs, a small wire format and payload limits with the firmware before implementing the binding.

### Wireless headphones: discover what an existing device exposes

Start with one exact model, firmware version and target browser. Inspect what BLE services are both exposed by the headphones and accessible to Web Bluetooth. A readable Battery Level, for example, could support a battery indicator, with live updates if notifications are supported. Add a headphone control only if the model exposes an accessible, documented writable BLE control and we can verify its effect or response. A read-only result is a useful finding, not evidence that writes work. This GATT interface does not provide access to the OS's Bluetooth audio playback, microphone routing or media controls. If the goal is audio rather than control/status data, evaluate that separately.

## Raw access and device modules

The inspector stays available for raw diagnostics. Use the demo piano's writable scratch characteristic to prove that selecting a live target, writing bytes and reading them back all go through the same GATT boundary. Any raw composer shows the device, service, characteristic and write mode before Send and labels the operation **raw GATT write (no application-layer encryption)**. The [archived keyboard app](archive/gatto-keys/) is a reference for optional terminal controls, not a prerequisite for a device-specific panel.

The lesson from Zigbee2MQTT is to separate device access, protocol translation and user-facing capabilities. GATT properties advertise possible operations, not what they mean. Offer built-in device panels as alternatives to raw input: the device module binds a known protocol to live targets and exposes named actions and reported state; the panel renders those without knowing UUIDs or moving bytes. Start with explicit activation and concrete modules, not a plugin loader, a generic command bus or a universal list of actions.

## Boundaries and ownership

### Byte composition (sans-I/O)

Owns layout data, action-to-byte mapping, the draft and its revision. It uses plain values and explicit actions: text is encoded as UTF-8, and a mapped button contributes its bytes. Both append to the same draft. A submission snapshots the draft.

### Feature controllers and device modules

The raw composer controller owns explicit destination selection, draft lifetime and submission state. It takes user intents, exposes a view model, and submits a snapshot to the bound destination.

A device module declares the service, characteristics and operations it needs. On activation, it resolves those prerequisites to live references and reports why it is unavailable if they aren't met. Matching UUIDs alone don't prove protocol compatibility. The module encodes typed commands and decodes device data using pure functions; a connection-scoped binding performs reads, writes and subscriptions through shared GATT access. Neither controller nor module handles Web Bluetooth objects directly.

The first ESP32-C3 binding exposes `setOn(boolean)` and reported state (`unknown`, `on` or `off`) to the panel. Subscribe and read initial state before enabling commands. Don't let a late initial read overwrite a notification received while that read was pending. On disconnect or deactivation, drop the subscription and invalidate the binding. Late notifications and results can't update a successor binding, and no commands are replayed. A headphone battery panel needs read access and can work without notifications or a send action.

### Vue views

Own rendering, focus, native input, accessibility and transient presentation state. They translate UI events into intents and render outcomes. They don't implement byte mapping, delivery policy or connection lifetime.

### Bound byte destination

Binds one live target and write mode. It provides a display identity, readiness and `send(bytes) → Promise<outcome>`. It snapshots accepted bytes and delegates to shared GATT access. Callers needn't know UUIDs and can't change the destination's lifetime.

### Shared GATT access

Owns live browser objects, discovery, target resolution, operation admission, and connection and subscription lifetimes. The inspector and destination use the same explicit read, write and subscription operations. The interface returns results to callers; it doesn't show toasts.

A discovery snapshot contains service, characteristic and descriptor instances, UUIDs, reported properties and discovery errors as data, not methods on live objects. Use instance references rather than UUIDs or tree indexes as operation identities. A saved UUID selector, if we add one later, is configuration to resolve explicitly, not a live reference. Disconnect or replacement of the discovery tree invalidates its old references; reconnect doesn't rebind a destination. The runtime owns notification cleanup. For the first device module, give each live notification target one owner at a time; if the inspector or module already owns it, surface the conflict rather than sharing start/stop calls. Keep the restriction on rediscovery with active subscriptions, including module subscriptions.

### Write outcomes and concurrency

For raw writes and module commands, distinguish these transport outcomes with enough detail to explain what happened:

- **Not sent:** no browser write was issued, e.g. busy, stale target or unsupported mode.
- **Write completed:** the browser's write-with-response operation resolved while the target was current.
- **Delivery unknown:** a browser write was issued, but failed or lost its connection before completion could be established.

Reject competing operations at the shared per-device GATT guard for this slice. Do not add a queue or treat invalidating a user-facing attempt as cancellation of the browser call. If an old call is still settling, don't release its guard early to start work on the successor connection. A late completion may release its own guard, but cannot update the successor's data or turn an invalidated attempt into success. No automatic retries or replay.

## Build order and acceptance

### 1. Prove the seam in the existing inspector

Introduce plain discovery data and live instance references for the inspector. Move direct attribute operations behind the GATT boundary; use the inspector write as the first result-preserving path. Split operation admission from `gattRun`'s toast/log wrapper rather than calling that wrapper from a destination. Reads, discovery and subscription setup/teardown continue to share the same guard. Retain existing inspector behavior; this isn't a redesign of its editors.

Use controlled adapter promises to prove that a busy conflict or stale reference doesn't reach the browser, a rejected write doesn't appear successful, and a disconnect during a write reports uncertainty. Rediscover or reconnect and verify that late completions cannot alter the new tree, old references cannot write, and the guard can admit new work once the previous call settles.

### 2. Prove raw I/O on the demo adapter

Add a browser test that selects the demo piano's scratch characteristic, writes known bytes, and verifies the exact value via an inspector read. The existing raw inspector can drive this test. Don't block the device panel on a keyboard composer.

#### Optional keyboard composer

If added, the composer uses the same GATT write path:

- Explicitly select a discovered characteristic that supports **write with response**; even a sole candidate isn't preselected for sending. The inspector may still offer other modes. No raw write fallback.
- Use a native text field with an **Add text** action as the first commit boundary. Add only the committed value, not intermediate IME input or individual key events. Pasting works through the same field. Supply two supplemental buttons (Esc and Up) through a small layout and mapping. Every add action appends bytes in order; nothing adds an implicit newline. A hex preview is read-only; text staging is not the byte draft.
- Send on click only. Allow one submission at a time and one small write per submission, with no chunking. Start with a 20-byte console draft limit to keep this demonstration small; that's a UI constraint, not a claim about the browser, BLE or firmware limits. Reject an append that would exceed the limit without partially adding it.
- Keep the draft on both failure outcomes. On completion, clear it only if it still matches the submitted revision and destination; a later edit is not part of that write. Retain the draft in memory on disconnect or target change. Require explicit selection of a fresh target and confirmation before sending a retained draft to it. Never resend just because a link returned.

Test mapping and draft behavior without Vue or Bluetooth. Test the controller against a fake destination, including a newer draft edit during a send and old results arriving after selection changes. `src/destination.ts` and the independent demo session lab are experiments; reuse their tests or code where they fit, but don't make their queue or session API a dependency of the console.

If the composer is included, test committed text plus a control button (e.g. `Hi` followed by Esc is `48 69 1b`), exact readback and draft retention on disconnect.

### 3. Ship the ESP32-C3 state panel

Add a simulated ESP32-C3 to the demo adapter with the same command and state contract as the intended firmware. In the browser test, activate the panel, read its initial state, send On, and verify that the panel changes only after a device notification. Test an unsolicited state change to prove receiving isn't just a write callback. Use controlled adapter tests for a failed subscription, inspector ownership conflict, malformed notification and disconnect with late data. On reconnect, the new binding starts from freshly read state; it never replays a command. Repeat the round trip on the board in the target browser before claiming hardware support.

### 4. Check the headphones in parallel

Use the inspector on the selected model to record accessible services, actual reads/notifications, and any known, documented write operation. This investigation doesn't block the ESP32-C3 panel. If only battery is available, implement a read-only battery panel as the second example. Claim bidirectional support only after verifying both directions on that model. If no useful BLE capability is accessible, record that limit rather than inventing a module. See [BACKLOG.md](BACKLOG.md) for features beyond these examples.

## Package boundaries: start in one package

Keep the existing npm/Vite package for this slice. Give new or changed code clear module boundaries as it moves, rather than reorganizing the whole app first. For example, put pure composition rules in `src/core/`, GATT access and handle ownership in `src/gatt/`, and feature/controller wiring near the app's device and console views. The dependency direction is **views → controllers → core and I/O interfaces**. Only the GATT implementation and its adapters touch Web Bluetooth handles. The devices route can wire a bound destination into the console; the console doesn't import the adapter. Core modules don't import Vue, DOM or GATT code. Standard byte and text primitives are fine in the core.

Keep views **thin, not logicless**. Focus, composition events, text staging, disclosure and accessibility belong in the UI. A decision that should be identical in another view or in a Node test—how bytes are generated, when a draft clears, what a failed write means—belongs below it. As these seams land, add a small import-boundary check to `npm run check` for the new directories: catch relative or aliased imports that bypass the GATT interface or pull app/framework code into the core. Keep core tests runnable in Node without browser or Vue setup. Don't widen the first slice into a rewrite of unrelated views.

Revisit npm workspaces when there is an independently built consumer, a package that needs its own platform/dependency configuration, or a concrete need for separately enforced exports. At that point extract along the proven module boundaries. Package manifests alone don't enforce thin views.
