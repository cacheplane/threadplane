# A2UI 1.0 fixtures

Source [a2ui-project/a2ui at e5b34f59902b75d491eb3a9221aefa97351d8ab4](https://github.com/a2ui-project/a2ui/tree/e5b34f59902b75d491eb3a9221aefa97351d8ab4). Copyright 2024 Google LLC. See [A2UI-LICENSE](../../A2UI-LICENSE).

* The message, common and data model JSON files come from `specification/v1_0/json`. The catalog comes from `catalogs/basic/v1/catalog.json`. Copy these files and the six suites under `conformance/core`, `conformance/adapter/markdown_subset.yaml` and the four 1.0 scenarios in `conformance/e2e` verbatim when refreshing. The pointer and deletion suites check model outcomes and rejected writes.
* `foundation.json` is the complete experimental alpha.12 catalog from the revision linked below. `src/foundation/foundation.spec.ts` checks the runtime projection in `src/foundation/schema.ts` and exercises all 31 functions. The installed browser suite mounts the 26 native controls using the same frames in Angular and React.
* `booking.json` is an internal mixed-catalog test. Its Slider, Dialog, Button and setValue schemas derive from [Foundation alpha.12](https://github.com/a2ui-project/a2ui/blob/1ff5fdafe9b0d2d8ea310ef5e7ebc7742e12bd9d/catalogs/foundation/v1/catalog.json), copyright Google LLC, Apache 2.0. Descriptions and unrelated entries are omitted. The frames are authored here. Never advertise this subset to a live agent as a complete catalog. The fixture and its action registration stay out of the packages.
* `examples.json` maps each filename in `catalogs/basic/v1/examples` to its `messages` array, ordered by filename. Titles and descriptions were removed.
* `src/v1/basic.ts` contains the component schemas, the array-aware `length` function schema and definitions with string descriptions removed. The drift test compares this projection against the catalog. The published package includes that projection, attribution and license. These fixtures are test inputs.
* Run `npx nx test a2ui`. The processor subset exercises single-frame Basic sessions with streaming topology rules, mapping the upstream aliases `basic` and `test-catalog-v10` to the Basic ID. It asserts acceptance, rejection, surface existence and model outcomes. The three expanded-node scenarios also check the 10,000-node boundary and recursion error code with and without fallback rendering. It excludes multi-version and wrapper inputs, custom catalog scenarios, per-step configuration, non-processing actions and permissive execution of undeclared functions. It does not compare every diagnostic field or count the rest of the conformance repository as passing.

Unit tests check 16 adapter projections and all 105 template parser cases in `conformance/core/expressions.yaml`. The browser harness runs all 22 scenarios from `conformance/core/adapter_conformance.yaml` on each installed renderer. It checks the mounted DOM, control values, view identity, outbound messages, model changes and cleanup. The harness observes SDK subscriptions and disposal in the isolated test app. Unmount includes disposal of the host's session. Navigation is intercepted. The runtime tests also adapt the five array length and two dynamic text cases from `functions.yaml` and `node_resolution.yaml` to the public 1.0 wire format.

## Engine maintenance

`npx nx run a2ui:engine` creates the ignored private module for direct source imports. The Nx library builds and A2UI tests run this target automatically. The pinned SDK expects Zod's v3 interface. The build resolves both schema users to `a2ui-zod/v3` from Zod 4.6.7, includes license texts and rejects unexpected bundled dependencies. The SDK depends on Zod 4 and still checks `ZodEffects` in its resolver.

Review the pinned input hashes and the four changes in `scripts/build-engine.mjs` on every SDK or validator upgrade. Recheck whether early array termination, array slot deletion, typed media and icon binding and opt-in cycle placeholders are still necessary. Run the unit tests and installed consumers after any change.

## Installed consumers

Build with `npx nx run-many -t build -p angular,react,ag-ui`. Then run the following commands from the workspace root.

* `node scripts/react-parity/verify-a2ui-v1-transport.mjs` compiles the upstream Direct JSON examples through the official agent SDK, compares their frames and tests a custom AG-UI event and state binding using the SDK's renderer message processor. The HTTP responses are local fixtures. This does not test hosted inference.
* `node scripts/react-parity/verify-a2ui-v1.mjs` installs fresh local tarballs, type-checks public imports with strict TypeScript settings and runs the interactive form, mixed-catalog booking, adapter, activation, Markdown and accessibility tests in Chromium. The accessibility fixtures specify the axe rules to run. The media and link checks apply to Basic Text only.
* The renderer turns in `conformance.spec.ts` use the expected wire frames to validate views, model edits and outgoing actions and errors independently of the agent parser. The tests do not send passwords to an external service.
