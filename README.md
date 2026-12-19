# Gatto Device Manager

A Vue 3 + TypeScript PWA for inspecting BLE peripherals through Web Bluetooth. The [original keyboard app](archive/gatto-keys/) is archived as a runnable reference. The [proposal](PROPOSAL.md) describes the path from raw inspection to device-specific controls, starting with an ESP32-C3 and an investigation of wireless headphones. Optional encryption and later features are in the [backlog](BACKLOG.md).

## Local feedback

Use the Node version in `.node-version` or the repository's `nix develop` shell.

```sh
npm ci
npm run dev
```

Open **http://localhost:5173/?demo** for simulated peripherals, or remove `?demo` to use Web Bluetooth. In demo mode, choose a device from the simulated picker or cancel; selection follows the same connect and inspect flow without accessing Bluetooth or saving preferences. The Devices page also offers a separate demo byte-session lab. Vite serves live updates; only production builds register a service worker. For a phone test, use a trusted HTTPS host or an Android USB port forward to loopback; plain HTTP at a LAN IP is not sufficient for Web Bluetooth.

```sh
npm run check                       # registry, unit tests, typecheck, build, and browser tests
npm run test:browser                # browser tests only, against the existing production build
```

On Linux, `nix develop` supplies Chromium and sets `CHROMIUM_PATH` for Playwright. Outside that shell (including on macOS), install Playwright's browser with `npx playwright install --only-shell chromium` or set `CHROMIUM_PATH` to a compatible Chromium executable. CI installs Playwright's headless Chromium with `npx playwright install --with-deps --only-shell chromium` and runs `npm run check` with `CI=true`; using the Nix Chromium locally does not exactly reproduce CI's browser or OS.

## Inspecting devices

- **Choose and connect:** on Devices, select **+** to open the browser chooser. The default request has no advertised-service filter and requests standard services. Selecting a device opens its page and starts connection and discovery; canceling stays on the current page. **Advanced** provides a one-off advertised-service filter and additional service UUIDs: the former narrows the chooser, while the latter requests access without filtering. The browser controls the chooser and grants.
- **Return:** the directory shows connected devices, available handles and remembered devices. Open a live device, connect with an available handle, or choose again if the handle is unavailable. A remembered record is not a browser grant, and an unavailable handle does not prove permission was revoked. Reconnect on page open is opt-in; there is no background reconnect.
- **Inspect:** the device page lists accessible services and characteristics without expanding each one. Read, Write and Watch links open focused actions; opening an action does not itself perform value I/O. Descriptor reads are available under Descriptors. A completed write does not prove the device applied a change. Advertisement watching is separate from characteristic Watch and depends on browser support.
- **Access:** on the device page, paste service UUIDs or add them from the registry, review them, and explicitly request access. Select the same device in the chooser to refresh discovery. If a different device is selected, the request applies to that selection, not the original device. UUIDs may also be remembered locally; remembered UUIDs, requested access and discovered services are distinct, and none proves that a device exposes a service.
- **Look up:** services, characteristics and descriptors come from YAML sources in `registry/`. The bundled Bluetooth SIG snapshots and third-party sources remain distinct, and unknown UUIDs are shown as-is. Names do not establish what a device exposes. Registry entries show available characteristic value definitions from the pinned GATT Specification Supplement; not every entry has one.

The browser-visible inventory may be incomplete. The app cannot enumerate nearby radios, Bluetooth Classic devices, or arbitrary GATT services the browser has not granted; it does not display BLE packet captures, operating-system bonds, or a complete GATT database. No characteristic reads, writes or subscriptions are initiated by choosing a device.

## Registry sources

`registry/services/`, `registry/characteristics/`, and `registry/descriptors/` each contain an unmodified `_sig.yaml` snapshot from [Bluetooth SIG public at revision `6459980bf36077040b7874d93c8b30034914e806`](https://bitbucket.org/bluetooth-SIG/public/src/6459980bf36077040b7874d93c8b30034914e806/assigned_numbers/uuids/). Additional YAML files use the same `uuids` list (`uuid`, `name`, optional `id`) and add a top-level `source` string. The Baseus entries are third-party evidence, not SIG assignments or confirmation for EP10. Conflicting entries remain visible in the registry; ambiguous labels are not guessed.

`registry/gss/` contains the unmodified GATT Specification Supplement snapshot from the same SIG revision. Run `node scripts/registry.mjs` and `node scripts/gss.mjs` after updating the respective sources; `npm run registry:check` checks for drift. The registry is bundled at build time; runtime file management is not implemented.

Pages use hash URLs: `#/devices`, `#/device/<encoded-id>`, `#/registry`, `#/registry/<uuid>`, `#/activity`, `#/settings`, and `#/faq` (including `#/faq/<topic>`). Legacy `#/scan` returns to Devices and `#/wizard/<encoded-id>` returns to the device page. GATT action links use `#/action/<encoded-id>/<token>`; their targets are tied to the current discovery in the current tab, not shareable or restorable after reload, disconnect or rediscovery.

The Vue components live in `src/`. The Bluetooth types, session logic, registry lookup, and demo are framework-independent modules alongside them. The manager does not yet implement QR enrollment, encrypted app transport, or a device-specific message protocol.

## Collect diagnostics from the deployed app

1. Open the deployed app without `?demo` in the browser you want to test. Confirm **Activity** has a **Download diagnostics** button; if not, reload before starting to pick up the deployed build. Keep the same tab open for the entire run; reloading or closing it loses the history.
2. On **Devices**, select **+**, choose the device and inspect its page. For a known vendor/custom service, open **Access**, enter its UUID and select **Request**, then select the same device again. Alternatively, use **Advanced** before choosing to request additional services or filter by an advertised service. Repeat from Devices for another device. If the chooser doesn't list a device, cancel and note what you saw; the app cannot inventory unselected devices. Only perform reads, writes or watches you intend to test.
3. Open **Activity → Download diagnostics** and share the JSON with the expected device models, what appeared in the chooser, and which action failed or hung. Download before trying a reload. The bounded report includes the build revision, browser context, chooser options, connection and discovery events, and operation outcomes. It uses per-tab device aliases instead of deliberately exporting raw browser IDs. Review device names, UUIDs and browser error messages before sharing. Characteristic values and advertisement payloads aren't deliberately collected, and nothing is uploaded by the app.

## CI and deployment

Each branch push and PR checks the registry, tests and builds, then runs browser smoke tests against that build. Superseded checks for the same ref are cancelled. Passing runs upload a static `device-manager-site` artifact. With Pages configured for GitHub Actions, only successful default-branch runs publish to Pages. Builds use relative asset URLs and support project paths. Nothing on this branch deploys over the existing default-branch site before merge.
