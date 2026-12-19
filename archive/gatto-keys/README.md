# Gatto Keys

Gatto Keys is a static keyboard for BLE peripherals that accept GATT writes
with response. The page shows the controls; the phone sends the bytes
straight to the peripheral. No build step, backend, or Android app is required.

This is the archived keyboard app. Run the commands below from `archive/gatto-keys/` using the repository root’s Node version or Nix shell. `workflow.yml` is an inactive copy of the old workflow. See the [rewrite proposal](../../PROPOSAL.md) for the successor.

## Check and preview locally

From the repository root, enter the Nix development shell with `nix develop`,
or use the Node version pinned in `.node-version`. No `npm install` is needed.
If the flake files are still untracked in Git, use `nix develop path:.`.

```sh
node --test tests/*.test.mjs
node scripts/serve.mjs
```

Open `http://127.0.0.1:8080/` on the machine running the server. The Node
preview serves only the static site and listens only on loopback. The tests
check profile validation, key mapping, BLE chooser/discovery options, ordered
writes (including overflow, disconnect, and write failure), both pages and
their PWA assets at a simulated GitHub Pages project path, and the local
preview server. If the service worker serves stale files while developing,
enable **Bypass for network** in DevTools → Application → Service Workers.

## Keyboard layouts

The default US QWERTY preset uses a compact phone layout. The main layer
keeps comma and full stop; tap **?123** for numbers and punctuation or
**ABC** to go back. Navigation and control keys sit above the typing rows.
Tap **Fn** to toggle F1–F12. **Ctrl** and **Alt** send nothing
on their own and apply to the next key: Ctrl sends ASCII control
codes for compatible characters and Alt prefixes Esc. These are terminal
bytes, not HID reports. Under **Keyboard settings → Key mappings**, every
sendable key is listed in ascending byte order, including Ctrl combinations
like `Ctrl+C`. Edit a row to send up to 20 hex bytes for that key or
combination, or reset it to the default. **Reset** beside Key mappings
restores every mapping without changing the other settings. Theme and ticker
options are in the separate **Appearance** tab. The old Standard and
Thumb layouts have been removed; saved
profiles switch to the new layout without losing their other settings.

To add a preset in source, add an entry to `web/gatto-keys/layouts.mjs`
with a unique ID, a `label`, and `rows` in display order. A row slot is
a key ID or `[keyId, width, fnKeyId]`, where `width` defaults to `1`
and `fnKeyId` is an optional replacement for the Fn layer. Optional
`navigation` and `controls` rows go above the typing rows. Provide
`symbols` for alternate typing rows and put `Symbols` in the shared
`bottom` row to let users switch. For example:

```js
navigation: {
  label: 'Navigation and editing',
  navigation: ['Home', 'End', 'PageUp', 'PageDown'],
  controls: ['Escape', 'Fn', ['Delete', 1, 'Insert']],
  rows: [['ArrowLeft', 'ArrowRight']],
  bottom: [['Space', 3], 'Enter'],
},
```

Use the IDs from `web/gatto-keys/keys.mjs`, which also holds legends,
shifted characters, and default control bytes. Include `Shift` wherever
you want a Shift button. New presets appear in the layout picker under
**Keyboard settings**; no renderer or CSS changes are needed.

## Send text or encoded bytes

In the **Paste** tab, choose an input encoding before sending:

- **Text** sends UTF-8 as typed, without adding a newline.
- **b16** decodes pairs of hex digits, accepting upper or lower case.
- **b32** decodes standard Base32, Base32hex, or Crockford Base32 without a checksum.
- **b64** decodes standard or URL-safe Base64, with or without padding.

Encoded modes ignore whitespace and send the decoded bytes, not the pasted
characters. Invalid input is rejected on Send; nothing is queued. The limit
is 4,096 bytes per send, counted after decoding.

## GitHub Actions and Pages

The **Gatto Keys** workflow runs the same tests, stamps the commit SHA into
the Help page and the offline cache ID, and uploads the static directory as
**gatto-keys-site**. The semver shown in Help is maintained in
`web/gatto-keys/index.html`.
The deploy job publishes that same artifact. The files can also be served
as-is by any HTTPS static host; installation is from the live URL, not the
downloaded archive.

When ready to publish, the repository owner can select **Settings → Pages →
Build and deployment → Source → GitHub Actions**. Then push to the default
branch or run **Gatto Keys** manually from **Actions** on that branch.
Deployment requires passing tests and is skipped for pull requests,
non-default branches, and repositories without Pages enabled.

Open the HTTPS URL from **Settings → Pages** (for this repository:
`https://waalge.github.io/gatto-keys/`) in Android Chrome. Choose
**⋮ → Add to Home screen → Install**. After a successful first online
load, the app can open without internet access. Sending keys still
requires a compatible BLE receiver and a browser that supports Web
Bluetooth; installing the PWA does not add Bluetooth support to browsers
that lack it. In the installed app, use **Appearance → Check for
updates**. If an update is downloaded, close all open Gatto Keys tabs and
app windows, then reopen the app to use the new version.
