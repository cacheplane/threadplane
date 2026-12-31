# Rehearse an Answer UI rollout locally

The two apps replay the same three recordings. They use the real compiler, stream reader, worker and renderer. The inventory service is a local simulation. There is no model request, provider key, deployment or real reservation.

Use a checkout with the workspace dependencies installed. Run one command from the repository root and open the corresponding page.

| App | Command | Local page |
| --- | --- | --- |
| [Angular](angular/src/app.ts) | `npx nx serve cockpit-render-answer-ui-angular` | [Port 4407](http://localhost:4407/) |
| [React](react/src/main.tsx) | `npx nx serve cockpit-render-answer-ui-react` | [Port 4650](http://127.0.0.1:4650/render/answer-ui/react/) |

## Check one complete attempt

1. In **Print studio**, press **Restart** to pause after revision 1. Increase **Copies** from 30 to 31. Press **Next** six times. The total should be $92. The time below the answer measures when the binding received the first frame.
2. Restart, move the slider again and press **Stop answer** before advancing. The controls disappear, focus moves to Restart, and the received source stays readable. Look for **Runtime released**. An incoming revision must never restore these controls.
3. Restart. Copies starts at 30. Stop again during **Room planner**. The simulated reservation, countdown and pending inventory work disappear with the answer.

The [shared playback adapter](playback.ts) turns compiled recordings into a stream. Stop passes `null` to the headless binding. The binding aborts its reader and releases its worker. The app separately cancels its own timer and inventory workflow. **Pause** only pauses delivery and leaves controls usable.

To change a sample, edit the source in [studio.txt](../../../libs/answer-ui/demo/studio.txt), [retreat.txt](../../../libs/answer-ui/demo/retreat.txt) or [rooms.txt](../../../libs/answer-ui/demo/rooms.txt) and restart the server. The [preparation task](prepare.mts) compiles the recordings with the workspace compiler. Never substitute model output for authenticated compiler programs.

## Verify both clients

```sh
npx nx run-many -t e2e --projects=cockpit-render-answer-ui-react,cockpit-render-answer-ui-angular --parallel=1 --workers=1
```

These Chromium checks exercise keyboard navigation from Restart through the first edit, Stop answer and Source. They also check focus after worker loss, status updates, and a touch edit across two revisions at 320 × 640 in dark mode.

Follow the [phone and screen reader checklist](../../../libs/answer-ui/PHONE.md) for separate device evidence. Also test an actual phone on the deployment's worker and Wasm policy. Record the app revision, browser, worker policy, first-frame timing and whether focus returned. Leave prompts, source, values, message IDs and page URLs out of telemetry.

For stock chat use the [scripted reply and fake session](../../../libs/answer-ui/README.md#one-message-with-a-block). The [rollout guide](../../../libs/answer-ui/REFERENCE.md#roll-back-an-integration) covers both chat switches and saved history. The examples here use a headless stream so they can stop at precise revisions.
