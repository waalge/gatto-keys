# Gatto Keys

Gatto Keys is a static keyboard for BLE peripherals that accept GATT writes
with response. The page shows the controls; the phone sends the bytes
straight to the peripheral. No build step, backend, or Android app is required.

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
writes (including overflow, disconnect, and write failure), and both pages
and their assets at a simulated GitHub Pages project path, plus the local
preview server.

## GitHub Actions and Pages

On pull requests and pushes, the **Gatto Keys** workflow runs the same tests and
uploads the static directory as the **gatto-keys-site** artifact. The directory
can also be served as-is by any HTTPS static host.

When ready to publish, the repository owner can select **Settings → Pages →
Build and deployment → Source → GitHub Actions**. Then push to the default
branch. A successful check job on that push is required before deployment; the
deploy job is skipped for pull requests, non-default branches, and repositories
without Pages enabled. Use the HTTPS URL shown in **Settings → Pages**, typically
`https://OWNER.github.io/REPO/` for a project site.

## Test on Android Chrome

Open the HTTPS site directly in Chrome on the Moto G54. For private testing
without publishing, use a trusted HTTPS static server, or run the local preview
above and, with USB debugging and `adb` set up, run
`adb reverse tcp:8080 tcp:8080` and open `http://127.0.0.1:8080/` on the phone.
Chrome treats loopback as a secure context; an ordinary HTTP LAN address
does not qualify.

1. Turn on Bluetooth, allow Chrome to scan if prompted, and disconnect any
   other BLE app from the reference receiver. Gatto Keys opens disconnected
   on **Device & Settings**. Tap **Connect** and select the receiver. If it
   advertises without the configured service UUID, enable **Show all devices**
   and retry. The **Keyboard** tab opens after a successful connection.
2. With defaults, tap `Shift`, `h`, `i`, `Space`, `x`, `Backspace`, `Enter`,
   `Shift`, `o`, `k`. The OLED should update with each tap and end with `Hi `
   on the first line and `Ok` on the second.
3. In **Device & Settings → Key payloads**, select **Enter**, choose **Hex bytes**,
   enter `0D 0A`, and tap **Save key**. Reload, confirm the override is still
   there, reconnect, and verify that a tap on Enter moves down one line.
   Disconnect and reconnect again; pending keystrokes should not replay.

The prefilled UUIDs come from the reference receiver profile in the proposal.
For a different device, find its service UUID and writable characteristic
UUID in its documentation or a BLE inspector. Enter both under
**Device & Settings → Bluetooth target**. If your device documentation lists a
16-bit Bluetooth SIG UUID such as `180f`, expand it to the full form
`0000180f-0000-1000-8000-00805f9b34fb`.
