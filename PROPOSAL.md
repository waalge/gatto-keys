# Proposal: A bidirectional device PWA

## Goal

Give users an installable browser interface for sending data to a device and receiving data back. Start with BLE and a simple text input, but keep connection management, security, and user-facing I/O separate so new controls and views do not require transport changes.

Archive the existing app at `archive/gatto-keys/` as a reference for GATT writes, ordered sending, text encoding, and extra-key mappings. Build the successor from scratch. The rewrite branch does not deploy over the existing default-branch site; no settings migration is planned.

## Phase 1 — Connection management

Build a minimal PWA screen for choosing a device, connecting, disconnecting, and retrying. Show whether the connection is usable and why it failed. Keep browser and GATT details behind a session interface that sends bytes, delivers received bytes, and reports connection state. Use a fake session for UI and lifecycle tests; verify the actual behavior on supported hardware and a browser with Web Bluetooth.

Confirm the firmware's service and characteristic IDs, write mode, receive path, and message size limits first. A GATT write acknowledgment is not a device message. Use notifications or indications for inbound bytes; if the firmware does not expose either, adding a receive characteristic is part of this phase. Only mark the connection usable after discovery and receive subscription succeed.

**Acceptance:** A diagnostic screen exchanges test data in both directions with a real device. A dropped connection clears pending writes and subscriptions, updates the UI, and allows a fresh connection without replaying old data. Plaintext diagnostics are for development, not a fallback in the released app.

## Phase 2 — Authenticated, encrypted transport

Evaluate Noise over the byte connection with QR-based verification of the device key. Agree with firmware on peer identity and first-use trust, controller enrollment if required, key storage and reset, and framing across BLE size limits. A QR code can identify the expected key; the handshake must prove possession. Document the trust model before selecting the protocol.

Distinguish **BLE connected** from **secure session ready**. Block app traffic until the handshake succeeds; discard session state when the link drops and establish a new secure session on reconnect. Do not fall back to plaintext.

**Acceptance:** Browser and firmware exchange encrypted messages in both directions. Tests cover handshake failure, a wrong peer identity, tampered messages, and reconnect. No application data is sent before the secure session is ready.

## Phase 3 — Extensible I/O

Define a small, versioned message envelope shared with firmware. Route outbound messages from input controls to the secure session, and route inbound messages to output handlers by type. Define payload limits and how unsupported message types are handled. Start with a simple receive viewer so device-to-user communication is visible before the new composer ships.

**Acceptance:** The viewer displays a real device message. Unknown or malformed messages do not break the connection UI, and a new handler can be added without changing BLE or Noise code.

## Phase 4 — First input: native keyboard plus extra buttons

Replace the full on-screen keyboard in the successor with one text box for typing or pasting, a dedicated **Send** button, and a small row of device actions such as **Esc**, **Tab**, and **Ctrl+C**. Extra buttons send explicit actions without modifying the text draft. In manual mode, send the draft as entered, with no implicit newline.

Offer **Instant send** as an opt-in. Send committed insertions, including paste, without resending the whole field or sending intermediate IME composition. Do not infer remote delete or cursor commands from local edits; use explicit controls where needed. Make the mode visible and do not silently queue or replay input across disconnects. If a send fails, make it clear what was not confirmed rather than retrying automatically.

**Acceptance:** On a phone, typing and paste work through the native keyboard. Manual Send, instant send, and extra actions behave distinctly. Tests cover composition, paste, mode changes, and connection loss, including no duplicate sends.

## First milestone

Confirm the firmware receive path and target browser/device combination, then build the Phase 1 diagnostic screen. Use the real-device round trip to settle transport constraints before finalizing Noise framing. Full keyboard parity, additional transports, and a richer set of output views are outside this proposal.
