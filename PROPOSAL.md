# Proposal: A bidirectional device PWA

## Goal

Give users an installable browser interface for sending data to a device and receiving data back. Start with BLE and a simple text input, but separate GATT access, application sessions, device protocols, and user-facing I/O so new controls and views do not require transport changes. Use commands for addressed operations and pub/sub for observing events and state; neither requires an external broker.

The existing app is archived at `archive/gatto-keys/` as a reference for GATT writes, ordered sending, text encoding, and extra-key mappings. The current device manager provides generic GATT inspection; it does not yet implement the application session or secure transport described below. No settings migration from the archived app is planned.

## Architecture

```text
Byte-entry layout → mapping → byte destination ─┬→ raw GATT characteristic
                                               └→ application-session capability
Output views ← state / events ← application session
                                     ↕
                              profile / protocol
                                     ↕
                        secure middleware, if required
                                     ↕
                           designated GATT access
                                     ↕
                              device firmware

Generic GATT inspection ────────────────────→ GATT access
```

The raw destination bypasses the application session and any application security. A profile may expose a byte destination, but a capability with higher-level commands need not pretend to be one. The optional security layer protects only the application protocol that uses it. This diagram describes logical boundaries, not necessarily separate modules or a fixed wire-message format.

A **device profile** selects the characteristics and protocol for a compatible device and declares the capabilities and security policy it supports. A protocol plugin translates between application messages and the device's wire format. I/O plugins provide controls or views for capabilities without needing to know GATT UUIDs. Start with built-in modules and explicit interfaces; external plugin installation and an external message broker are not prerequisites.

An **application session** owns the lifecycle of a profile on a particular device: setup, readiness, routing commands and events, and cleanup. It exposes capability-specific commands with a destination and an explicit success or failure. It publishes events such as received messages and session state to interested views. Device and session identity must accompany events so simultaneous devices do not get mixed up. Subscriptions are removed when their owner or session ends. Current state may be made available to new subscribers, but commands and transient events are not silently replayed or persisted across reconnects.

Keep **BLE connected** distinct from **application ready** and, for secure profiles, **secure session ready**. On disconnect, stop delivery, clear pending operations and subscriptions, discard secure state, and report that the application session is unavailable. A reconnect starts a fresh session; it must not silently resend old input. A GATT write acknowledgment confirms the write operation, not that the device processed an application command.

The secure session is a stateful middleware boundary: it authenticates the peer, protects and validates messages, and handles framing and session lifecycle, using a protocol also implemented by the firmware. A profile that requires security must block application traffic until the secure session is ready and must never fall back to plaintext. Generic GATT inspection remains separate: it operates directly on browser-accessible GATT attributes and is not automatically protected by the application secure session.

The archived keyboard is a reference for terminal-byte mappings and a compatible plaintext GATT destination, not a design for the new keyboard UI. Its keys produce terminal bytes, not HID reports; a plaintext profile must be presented as such. A receive characteristic and compatible firmware behavior need confirmation before promising a bidirectional console. A future secure profile may reuse input controls while using a different protocol and session policy.

Keep input composition separate from the destination. A native text input and configurable action buttons can produce text or explicit actions; a mapping translates them into terminal bytes or another supported protocol. A generic byte composer can target a selected writable GATT characteristic, while a compatible application session can provide a different destination. Raw GATT writes do not automatically pass through application encryption. Keyboard-like controls do not themselves implement standard HID or imply that the browser can act as a BLE keyboard peripheral.

## Working contract and lifecycle sketch

The following is a proposal to test, not a settled API or a requirement to build a plugin system:

- **Byte destination:** a session-bound, explicitly selected target accepts an immutable snapshot of bytes and returns an asynchronous outcome. Its identity and readiness are visible to the composer; it does not interpret layout or modifiers. A raw characteristic adapter and a profile-provided byte capability can both satisfy this boundary, while advertising their different security and delivery semantics.
- **Profile:** built-in definitions describe compatibility, required accessible characteristics, capabilities and security policy. Selection may initially be explicit; a UUID match alone is not proof of protocol compatibility or device identity. Activation checks prerequisites and reports why it cannot proceed. Browser service grants can limit what is discoverable.
- **Application session:** one active profile per device is a proposed initial restriction, not a limit on connected devices. It borrows the existing device connection rather than owning the physical link. Switching profiles closes the old application session; disconnect invalidates its capabilities. Neither action should disconnect the underlying link merely because a view unmounts. A new connection creates a new application-session identity, so late completions and events cannot affect its successor.
- **Commands and observation:** commands are addressed to a specific session and capability and return an outcome to their caller. Observable state has a current snapshot plus updates; transient received events are delivered only to current subscribers. Subscribers can unsubscribe independently; closing a session ends its subscriptions. No broker or global unscoped event bus is necessary.
- **Shared GATT access:** raw inspection remains available alongside a profile, but access to the same characteristic can interfere with profile traffic or notification ownership. Coordination of operations and shared subscriptions is needed before claiming safe concurrent use; until then, surface conflicts rather than assuming isolation. Raw writes are explicitly outside profile security.

### Delivery and draft: candidate semantics

- Serialize submissions to the same destination in acceptance order. Limit pending work and report rejection when unavailable or full; do not create an unbounded offline queue. A reconnect never resumes an old queue. Ordering across different destinations or raw inspector writes is not implied.
- Each accepted send retains its own byte snapshot. A successful result means only the level of acceptance the destination can actually establish—for example, a browser GATT write completed, not that firmware processed the data. An in-flight operation at disconnect may have an **unknown** outcome; queued operations not started can be reported as **not sent**. Do not automatically retry either.
- If one send is split into writes, a failure can leave a prefix delivered and the remainder unsent, with the boundary potentially uncertain. Expose confirmed progress only when the transport can support it; never present the entire operation as definitely unsent merely because it failed. Chunking, payload limits and any application acknowledgments depend on the profile and firmware.
- A batch send uses a snapshot; edits made while it is in flight must not be erased by its completion. Preserve or clearly account for unsent bytes on failure, and show any ambiguous outcome rather than encouraging an automatic resend. Exact draft-clearing and manual recovery UX remain open. A nonempty draft must not be silently sent or discarded on mode change, profile change or disconnect.
- Viewing or switching formats leaves the byte draft unchanged. A possible safe starting point is to make lossy UTF-8 views read-only and direct byte edits to a lossless representation, but this needs a user decision. Invalid edits must not silently replace the byte draft.

Ctrl is one-shot, but exactly when it is consumed, Shift's lifecycle, and how paste, IME commits, multi-character input and unsupported combinations interact with modifiers remain open. Layouts should be able to express unsupported mappings without silently producing a different command.

### Fit with the current manager

`src/devices/sessions.ts` already maintains one runtime per device, and `DeviceSession` in `src/bluetooth.ts` owns connection cleanup and guards some asynchronous work with an epoch. It is a GATT connection session, not yet an application session or a queued byte destination. `src/GattValue.vue` performs direct characteristic operations through the existing GATT runner; those writes do not pass through a profile. Its separate text and hex input drafts are not a canonical byte draft for the proposed composer. Notification sharing and coordination between a profile and the inspector need design work; the present subscription helper starts and stops notifications per subscription.

## Phase 1 — Connection management

Build on the existing device manager's choosing, connecting, and GATT inspection. Add a profile-specific byte interface over designated characteristics, keeping browser and GATT details behind a session interface that sends bytes, delivers received bytes, and reports connection state. Use a fake session for UI and lifecycle tests; verify actual behavior on supported hardware and a browser with Web Bluetooth.

Confirm the firmware's service and characteristic IDs, write mode, receive path, and message size limits. A GATT write acknowledgment is not a device message. If a profile requires inbound bytes, it becomes ready only after the required receive subscription succeeds; a write-only profile need not claim bidirectional readiness. A receive characteristic or firmware change may be needed for a bidirectional profile, but has not yet been confirmed.

**Candidate acceptance:** A fake destination exercises readiness, ordering, failures and disconnect without hardware. On supported hardware, a diagnostic screen sends test bytes and, if the firmware supports it, displays received data. Disconnect reports pending outcomes honestly, cleans up subscriptions and allows a fresh session without replay. Label plaintext destinations explicitly; they are distinct from, not a fallback for, secure profiles.

## Phase 2 — Extensible I/O

Define application-session and capability interfaces for addressed commands, observable state, and published events. A new application protocol may need a small, versioned message envelope shared with firmware; a legacy profile need not pretend its existing byte protocol uses one. Route commands through the selected profile and session, and publish decoded inbound events to interested output views. Define payload limits, error reporting, subscription cleanup, and how unsupported or malformed messages are handled. Start with a simple receive viewer where the device supports inbound data.

**Acceptance:** The viewer displays a fake device message and, where supported, a real device message. Unknown or malformed messages do not break the connection UI; events remain scoped to their device and session; and a new handler can be added without changing BLE code. Tests cover multiple subscribers, cleanup, disconnect, and no replay of transient traffic.

## Phase 3 — Composable input layouts

Use the device's native keyboard for text entry rather than recreating a full keyboard. Provide first-class, configurable input layouts made from a text or bytestring composer and supplemental buttons. A terminal-oriented layout can add Esc, Tab, Ctrl, Shift and arrow keys; an arrow-only layout can omit text input altogether. Layout definitions should make small, purpose-built controls straightforward to add without building a new input view. Keep the layout, byte mapping, and destination distinct so compatible controls can be reused.

The keyboard here is a **byte-entry widget**: text and sendable buttons map to bytes, including Esc and arrows. Ctrl and Shift modify the mapping rather than producing bytes themselves; Ctrl is one-shot. Specify the modifier lifecycle and how mappings handle unsupported combinations and multi-character input.

Apply one clearly visible send policy to all generated bytes, whether from text or a button:

- **Instant send:** send generated bytes as input occurs. For native text, use committed insertions, including paste; do not resend the whole field or send intermediate IME composition.
- **Send on click:** accumulate generated bytes in order in a visible draft and send only when the user selects Send. Add no implicit newline.

Users can configure input formats and how the resulting bytes are represented; do not mandate either a text or hex editor. The underlying draft is bytes, including non-text bytes, regardless of the selected representation. UTF-8 representation is intentionally lossy for invalid sequences; displaying or switching representations must not alter the underlying bytes. Define format validation and editing behavior, including how edits to a lossy representation affect the byte draft.

Do not infer remote delete or cursor commands from local text edits; use explicit controls where needed. Do not silently queue or replay input across disconnects. If a send fails, make clear what was not confirmed rather than retrying automatically. Define how mode changes affect a nonempty draft without silently sending or discarding it.

**Acceptance:** On a phone, typing and paste work through the native keyboard. A terminal-style layout and an arrow-only layout can be defined without a bespoke view. Text and mapped buttons follow the same send policy and retain byte order. Tests cover composition, paste, modifiers, mode changes, failures, and connection loss, including no duplicate sends.

## Phase 4 — Optional authenticated, encrypted transport

Encryption is an additional capability, not a prerequisite for the preceding phases. If a secure profile is pursued, evaluate Noise over the byte connection with QR-based verification of the device key. Agree with firmware on peer identity and first-use trust, controller enrollment if required, key storage and reset, and framing across BLE size limits. A QR code can identify the expected key; the handshake must prove possession. Document the trust model before selecting the protocol.

Distinguish **BLE connected** from **secure session ready** and **application ready**. For a secure profile, block app traffic until the handshake succeeds; discard session state when the link drops and establish a new secure session on reconnect. Do not fall back to plaintext. Explicitly selected plaintext destinations remain separate.

**Acceptance, if pursued:** Browser and firmware exchange encrypted messages in both directions. Tests cover handshake failure, a wrong peer identity, tampered messages, and reconnect. No application data is sent before the secure session is ready.

## First milestone

First agree the byte-destination and session boundaries and exercise them with a small fake destination and representative layouts; this can be a design and test milestone before hardware-specific implementation. In parallel, confirm the target browser/device combination and firmware's write and receive behavior. Hardware results determine whether a real-device round trip is possible and inform any later secure-session design. The phase order and whether a secure profile is in scope remain decisions, not prerequisites for a useful raw or explicitly plaintext byte destination. Full keyboard parity, additional transports, external plugin installation, and a richer set of output views are outside this proposal.
