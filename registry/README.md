# Bluetooth SIG Assigned Numbers snapshot

The YAML files are unmodified copies from [Bluetooth SIG public, revision `6459980bf36077040b7874d93c8b30034914e806`](https://bitbucket.org/bluetooth-SIG/public/src/6459980bf36077040b7874d93c8b30034914e806/assigned_numbers/uuids/). Their copyright and source notices are retained. Each category stays separate: standard GATT services, member-assigned UUIDs, characteristics, descriptors and declarations. Protocol IDs and other Assigned Numbers tables are not treated as GATT UUIDs.

`gss/` contains the unmodified GATT Specification Supplement YAML files from the same revision, including the upstream notices. `scripts/gss.mjs` generates `src/gss.json`; entries are joined by their GSS identifier. GSS describes characteristic values, not service behavior; other definitions must be consulted in the relevant specification.

To update, copy the five assigned-numbers files and the GSS directory from a single upstream revision and update `revision` in `scripts/registry.mjs`. Run `node scripts/registry.mjs` and `node scripts/gss.mjs`, then commit the snapshots and generated files. CI runs `npm run registry:check` without network access to verify both generated files match the YAML.
