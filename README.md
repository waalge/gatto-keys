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
