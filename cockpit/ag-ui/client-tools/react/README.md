# React AG-UI client tools preview

Five browser tools demonstrate simulated weather, a cancellable status check, and an explicit fictional booking decision. This experimental source-build preview uses private React, core, content, and framework-neutral AG-UI candidate packages. These native APIs are not published npm packages. Angular continues to use the same canonical Python backend, stock model, and prompt.

## Execute a typed browser catalog

Choose **Run**. Each of the six example prompts sends its question, or type your own and choose **Send**. **get_weather** returns a fixed simulated reading. **slow_status_check** waits three seconds and supports **Stop**. **weather_card** renders a local reading and follows up. **weather_snapshot** renders the same reading without an automatic follow-up. **confirm_booking** waits in a card below its call for **Confirm booking** or a cancel action. **Plan a trip** checks the weather and asks for the booking in one turn. No tool fetches real weather or makes a real reservation.

Source: `cockpit/ag-ui/client-tools/react/src/tools.ts`

Source: `cockpit/ag-ui/client-tools/react/src/app.tsx`

`<Chat>` renders the transcript, the tool progress view and the composer. The application hands it a core session: **projectAgentSnapshot** turns the native transcript and local calls into the messages, calls and plan that `<Chat>` reads, while admission, Stop and New stay with the application. Under each call, the app renders its local execution record and any validated weather reading.

The **messageActions** prop turns on the built-in actions: **Copy** under an answer and **Edit** under a sent message, shown on hover or focus. Because the application's session has an **edit** command, `<Chat>` offers Edit and sends the new text through it. The application admits an edit like a new message, and the native session replaces that turn and every turn after it, in the browser and on the server. Tool calls of the turns that stay are not run again, and an answered booking record leaves with the turn that asked for it. While the example requires a new conversation, the application reports blocked input and Edit stays disabled.

The native session owns the catalog and physical continuations. The app owns a local tool store, typed executors, and authored panels. Native tool observations retain literal call arguments and results; local execution records separately report browser work. A local result is not proof of server receipt: **unsent**, **sent-unconfirmed**, and **observed** describe delivery. A physical run can finish while the overall command still awaits browser execution, a continuation, or your decision.

Source: `cockpit/ag-ui/client-tools/react/src/application.ts`

Source: `cockpit/ag-ui/client-tools/react/src/projection.ts`

## Render weather and decide a fictional booking

**weather_card** uses **followUp: true**. **weather_snapshot** uses **followUp: false**: its local result ends the command without an automatic final assistant response. The next explicit human question carries the result in native history without replaying the tool. Cards require a complete validated local reading and belong to the native assistant that requested them.

Source: `cockpit/ag-ui/client-tools/react/src/weather-card.tsx`

A fictional booking resolves a browser promise through your explicit decision. This is separate from a native agent pause/resume. The booking is an **ask** tool from `@threadplane/react/chat`: `createClientTools` turns it into a function tool whose handler waits for the answer, and `<Chat clientTools>` draws its **ApprovalCard** below the message's tool calls while the call keeps its running row. The application checks the arguments and the native call before the question is asked. The composer asks you to answer the booking first, and an answer the booking admits stays in the transcript as a one-line record. Once resolved, stopped, replaced, or unmounted, the card cannot make another decision.

Source: `cockpit/ag-ui/client-tools/react/src/booking.tsx`

When a turn requests more than one call, the graph writes a **todos** list to its state, and the session publishes it as the plan. While the trip waits for the booking, the running tool group lists the plan's pending steps, such as **Summarize the results**.

## Stop and start fresh

The first Send creates a UUID lazily. **New conversation** clears local state and answered records; the next Send creates a fresh UUID. There is no automatic reconnect, replay, saved-history restoration, durable store, or promise of server persistence. Unknown calls, native pauses, errors, and uncertain outcomes conservatively require New. Validation failures may produce legitimate error ToolMessages and a native continuation; they are not manufactured cancellation results.

**Stop** revokes active local controls and execution. The view can retain the last captured native observations for inspection. A last record marked running is historical evidence, not authority to continue, and a local completion or cancellation does not confirm native delivery. Leaving Run or changing frontend disposes the old session; returning starts empty and lazy.

## Use the shared native runtime

**Shared runtime** uses the existing **/ag-ui/client-tools/agent** route. Runtime settings can supply a Developer runtime; its configured address stays outside the visible preview. This React frontend uses **/ag-ui/client-tools/react/** and the AG-UI adapter. It shares the canonical backend with Angular.

Source: `cockpit/ag-ui/client-tools/react/src/connection.ts`

Source: `cockpit/ag-ui/client-tools/python/src/graph.py`

Source: `cockpit/ag-ui/client-tools/python/src/server.py`

Source: `cockpit/ag-ui/client-tools/python/prompts/client-tools.md`

## Source build and offline verification

From a checkout, with Node/npm, uv, and Python 3.12 available:

~~~sh
npm ci
npx nx build cockpit-ag-ui-client-tools-react
npx nx e2e cockpit-ag-ui-client-tools-react
~~~

The build installs the real private package artifacts with strict types. Deterministic offline browser checks run the actual graph behind the locked AG-UI adapter, with scripted model responses replayed by aimock, over HTTP/SSE. They verify local execution and physical continuations, and that the model receives each exact local result; they do not prove a live model-provider request. Docs, Code, and Run select this same source implementation.

Source: `cockpit/ag-ui/client-tools/react/project.json`
