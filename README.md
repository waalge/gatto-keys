# Gatto Device Manager

A Vue 3 + TypeScript PWA for inspecting BLE peripherals through Web Bluetooth. The [original keyboard app](archive/gatto-keys/) is archived as a runnable reference. The [proposal](PROPOSAL.md) describes the path from raw inspection to device-specific controls, starting with an ESP32-C3 and an investigation of wireless headphones. Optional encryption and later features are in the [backlog](BACKLOG.md).

## Local feedback

Use the Node version in `.node-version` or the repository's `nix develop` shell.

```sh
npm ci
npm run dev
```

Open **http://localhost:5173/?demo** for a simulated peripheral, or remove `?demo` to try hardware. The demo exercises the same Vue UI and connection controller without touching Bluetooth or saving preferences. Vite serves live updates; only production builds register a service worker. For a phone test, use a trusted HTTPS host or an Android USB port forward to loopback; plain HTTP at a LAN IP is not sufficient for Web Bluetooth.

```sh
npm run check                       # registry drift, unit tests, typecheck, build
npx playwright install --only-shell chromium  # first time, or set CHROMIUM_PATH
npm run test:browser                # production preview, simulated GATT and offline reload
```

## Inspecting devices

- **Choose:** filter by an advertised service UUID, browse all browser-visible devices, or request access to additional services without filtering. The app shows the exact request. The browser retains control of the chooser and grants. On a device page you can remember service UUIDs locally, including discovered services, and reuse them as additional access in scan settings. These associations are not grants or proof that a device exposes a service; forgetting a browser grant does not delete them, but you can remove them on the device page.
- **Connect:** see the browser ID, permitted devices, and connection state. Reconnect manually or opt in to one attempt on page open. Clearing the local choice is separate from revoking a grant. There is no background reconnect.
- **Inspect:** see primary services, characteristic properties, descriptors, raw reads/writes, and updates. Advertisement watching is separate and only shown as available when the selected device exposes the Web Bluetooth API for it. The app cannot enumerate nearby radios, Bluetooth Classic devices, or arbitrary GATT services the browser has not granted. It does not display BLE packet captures, operating-system bonds, or a complete GATT database.
- **Look up:** services, member service UUIDs, characteristics, descriptors, and declarations come from [pinned Bluetooth SIG YAML files](registry/README.md), not a hand-maintained name table. Unassigned or custom UUIDs are shown as-is. Names describe assignments, not what a particular device advertises or exposes. Registry entries show available characteristic value definitions from the pinned GATT Specification Supplement and link to specifications; not every entry has a definition.

A [versioned custom registry](registry/custom/README.md) includes third-party Baseus evidence. Matching device names and discovered service UUIDs are only hints, not proof of identity or compatibility: explicitly add suggested UUIDs to known services, then review a separate browser access request. No access or writes are automatic.

Pages have shareable hash URLs: `#/devices`, `#/scan` (scan settings only), `#/device/<encoded-id>`, `#/registry`, `#/registry/<uuid>`, `#/activity`, and `#/settings`. Scan results are transient and are not restored by a URL or reload.

The Vue components live in `src/`. The Bluetooth types, session logic, registry lookup, and demo are framework-independent modules alongside them. The manager does not yet implement QR enrollment, encrypted app transport, or a device-specific message protocol.

## Collect diagnostics from the deployed app

1. Open the GitHub Pages app without `?demo` in the browser you want to test. Confirm **Activity** has a **Download diagnostics** button; if not, reload before starting to pick up the deployed build. Keep the same tab open for the entire run; reloading or closing it loses the history.
2. Open **Devices → Scan for a device**. Start with no service filter if a device doesn't appear. Use **Additional access** for known vendor/custom service UUIDs you want to inspect; it doesn't filter the chooser. Advance with **Scan**, then select **Open chooser**. Choose device A if it appears, inspect it, and try the relevant operations. Return to **Devices** and repeat for device B. If the chooser doesn't list a device, close it and note what you saw; the Web Bluetooth API doesn't give the app an inventory of unselected devices.
3. Open **Activity → Download diagnostics** and share the JSON with the expected device models, what appeared in the chooser, and which action failed or hung. Download before trying a reload. The report includes the CI commit, browser context, chooser options, per-device connection attempts, the browser-accessible GATT tree, and operation outcomes. It uses per-tab device aliases instead of exporting raw browser IDs. Review device names, UUIDs and browser error messages before sharing. Characteristic values and advertisement payloads aren't deliberately collected, and nothing is uploaded by the app.

## CI and deployment

Each branch push and PR checks the registry, tests and builds, then runs browser smoke tests against that build. Superseded checks for the same ref are cancelled. Passing runs upload a static `device-manager-site` artifact. With Pages configured for GitHub Actions, only successful default-branch runs publish to Pages. Builds use relative asset URLs and support project paths. Nothing on this branch deploys over the existing default-branch site before merge.
