# Intelligent answers · Public API

Start with the [cross-format architecture review](generative-ui.md) for how this fits alongside A2UI and JSON Render. The [design specification](../../../docs/superpowers/specs/2026-12-22-generative-ui-design.md) is the source for the shared chat lifecycle.

**Private preview.** `@threadplane/intelligent-ui` is not published to npm. The ready-made components, the `range` override, the headless bindings, the compiler and the worker runtime below exist in the package source and are checked by its tests. The standalone `/server` helpers in [Optional standalone server](#optional-standalone-server) are still a proposal: no such entry point exists. The [agent integration](agents.md) describes the experimental middleware and the private compatibility example. [Migrating from the prototype](#migrating-from-the-prototype) lists the names this revision replaced.

## The contract

An assistant message can contain Markdown and several interactive blocks. Each block has one `AnswerSource` and one mounted owner. The model writes restricted JSX, the Threadplane compiler turns it into a program, and a QuickJS guest evaluates it in a worker. The host receives validated data and supplies the actual UI. React and Angular never compile the generated JSX.

> My pancake recipe uses 240 g of flour and two eggs for four people. How much do I need for a crowd?

The [saved model answer](../demo/answer-pancakes.txt) creates a People range, ingredient amounts and an explanation. Move from four to five people and the guest computes 300 g of flour and 2.5 eggs locally. No second generation is needed. The model can compose the same primitives into unrelated behavior for a different question.

| Adoption   | React | Angular | What the application owns |
| ---------- | ----- | ------- | ------------------------- |
| Ready-made | `intelligentUi({ accepts })` in stock chat, or `<IntelligentAnswer part={part} />` | `intelligentUiRenderer({ accepts })` in stock chat, or `<tp-intelligent-answer [part]="part()" />` | Authorization |
| Composable | `components: { range: Stepper }` | `components: { range: StepperComponent }` | Selected controls and theme tokens |
| Headless   | `usePartAnswer(part, { rowId })` or `useAnswer(source)` | `injectPartAnswer(part, { rowId })` or `injectAnswer(source)` | Rendering, accessibility, events and error UI |

Choose per block. Changing a theme or override must preserve the guest. Changing the owning component can remount it. Mount only one owner per block. A second owner would create another feed and guest. Owners are keyed by row ID plus `part.key`: both chat registrations pass the message ID, and a headless caller passes `rowId`, because two messages can each hold a block `0:0` with identical text.

## In stock chat

Start with [LangGraph in Python or JavaScript, AG-UI or B4.run](agents.md). The agent produces an ordinary Markdown assistant message. The application authorizes a message by trusted provenance, never by its text. Chat then renders the Markdown slices and the blocks in order, keeps the built-in actions, and copies the prose without the blocks' source.

```tsx
import { Chat } from '@threadplane/react/chat';
import { intelligentUi } from '@threadplane/intelligent-ui/react/chat';

const answers = intelligentUi({ accepts: (message) => trustedIds.has(message.id) });

<Chat session={session} generativeUi={{ registry, renderA2ui, intelligentUi: answers }} />;
```

```ts
import { intelligentUiRenderer } from '@threadplane/intelligent-ui/angular/chat';

readonly answers = intelligentUiRenderer({ accepts: (message) => this.trusted().has(message.id) });
// <chat [agent]="agent" [views]="registry" [a2ui]="a2ui" [intelligentUi]="answers" />
```

Neither registration loads the renderer, the compiler or the worker until chat hands over the first authorized block, when its fence opens. All three then start loading together. The `/react/chat` and `/angular/chat` entries hold only the registration, which keeps the renderer out of the initial chunks of a bundler that splits by file. In stock chat a block releases its worker about 400 ms after it leaves the screen and restores its state on return; `options: { workers: 'always' | 'managed' | 'pooled' }` selects [the policy](../package/README.md#choose-a-worker-policy). A block is one root-level fence tagged `threadplane-ui-v1` that starts in column one. `interactiveLimits()` from `@threadplane/content/messages` holds the limits: 4 blocks and 65,536 UTF-16 code units per message. A block that is unclosed, over a limit or part of a failed run is `incomplete`: chat shows a labelled fallback in its place, and the prose and the other blocks stay usable. Reopening a saved message recompiles its source locally and starts from authored defaults. No second run or answers endpoint is required.

The sections below use `source` because they also cover an answer outside a transcript. Inside one, pass the `part` from `row.presentation.parts` instead.

## Optional standalone server

Use a normal application route. For the examples, the app has already persisted the user message when they press Send. The browser gets an opaque message ID. The server resolves the text from the authenticated conversation. A client that already has a replayable stream can skip the model integration entirely.

### Live generation · proposed

`/server` is a server-only entry point. The application supplies the model client, auth and billing policy. `answerResponse` supplies the versioned language instructions, incremental compiler, cancellation and framing. The optional adapter translates an OpenAI Responses stream into provider-neutral events. It accepts the SDK stream by shape without creating a client.

```ts
// route.ts
import OpenAI from 'openai';
import { answerResponse, fromOpenAI } from '@threadplane/intelligent-ui/server';

const openai = new OpenAI();

// Application integration point. Validate the ID and origin, check ownership
// and quota, and reuse the stored output for an existing message/attempt.
type ServeMessage = (
  request: Request,
  generate: (prompt: string) => Response
) => Promise<Response>;

export function createAnswerRoute(serveMessage: ServeMessage) {
  return (request: Request) =>
    serveMessage(request, (prompt) =>
      answerResponse({
        signal: request.signal,
        async generate({ instructions, signal }) {
          const events = await openai.responses.create(
            {
              model: 'gpt-5.4-mini',
              instructions,
              input: prompt,
              stream: true,
              store: false,
              max_output_tokens: 4000,
            },
            { signal }
          );
          return fromOpenAI(events);
        },
      })
    );
}
```

Mount `createAnswerRoute(serveMessage)` as the POST handler at `/api/answers`. Your backend implements `serveMessage`. Deduplicate generation by authenticated message and attempt, including concurrent opens. Store only completed output for replay. For an in-flight shared generation, give generation a separate lifetime and abort it only when its last reader disconnects. The example directly connects one request to one generation. Keep credentials server-side. The [playground middleware](../server/endpoint.ts) is deliberately loopback-only.

**Proposed server surface**

```ts
// server-contract.ts
export type ModelEvent =
  | { type: 'text'; text: string }
  | { type: 'complete' }
  | { type: 'error'; code: 'refused' | 'incomplete' | 'provider' };

export type GenerateAnswer = (context: {
  instructions: string;
  signal: AbortSignal;
}) => AsyncIterable<ModelEvent> | Promise<AsyncIterable<ModelEvent>>;

export declare function answerResponse(options: {
  signal: AbortSignal;
  generate: GenerateAnswer;
  includeSource?: boolean;
}): Response;

export declare function fromOpenAI(
  events: AsyncIterable<{ type: string; delta?: unknown }>
): AsyncIterable<ModelEvent>;
```

A different model integration returns the same three event kinds. Require explicit completion. EOF, truncation, refusals and provider failures cannot commit a partial answer. A provider's text is one designated JSX file. The helper adds the `:::jsx` envelope, compiles incrementally and closes it only on completion. The response is a Fetch `Response` with `application/x-ndjson`, no caching and backpressure. Disconnects cancel the iterator and the signal passed to `generate`.

Return auth, validation or quota failures as HTTP errors before opening the response. After streaming begins, emit ordered `program` events and exactly one terminal `done` or sanitized `error`. Include raw `delta` events only when `includeSource` is enabled for an editor. Compiled programs still contain executable guest code. Do not put secrets in a program.

For a custom transport, the existing `@threadplane/intelligent-ui/compiler` exposes `createCompiler(publish)` with `push` and `finish`. The host owns the envelope, provider completion, framing and cancellation at that level. The existing browser decoder is `readAnswerStream`. A chat application can carry the events on its existing message channel and expose each answer as its own replayable source.

### Standalone browser source · available today

```ts
// source.ts
import type { AnswerSource } from '@threadplane/intelligent-ui';

export function sourceFor(messageId: string): AnswerSource {
  return (signal) =>
    fetch('/api/answers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId }),
      signal,
    });
}
```

Construct `sourceFor(id)` once when creating the message view model. Pass the resulting **stable value** down to either framework. A new function on every render or template evaluation would restart the answer. An authenticated read-only URL string or trusted `readonly Program[]` also works. A consumed `Response` cannot be retried. Each call to the factory must return a fresh response. Pass `null` to release the answer.

**Deployment.** The examples assume the worker and Wasm URLs resolve. The current [asset guide](../package/README.md#serve-the-browser-runtime) describes the packaged Vite path and the `threadplane-ui assets public/runtime` path for static deployment. The components and both chat registrations accept `options` with the binding's `loadRuntime` and pool or compact setting. The component owns the visibility target. Keep the loader stable and create pools from the same loaded runtime. A worker asset path should be configured once per host app.

## 1 · Ready-made

The developer places an answer in a message bubble. The component handles the first usable frame, subsequent revisions, keyboard and pointer input, visibility, cleanup and an accessible failure state. A refused block shows the `unavailable` label and a Retry control. Retry compiles and runs the same source again in the browser and makes no request. The component never starts a model call, so it never initiates a paid repair. The four strings (`incomplete`, `unavailable`, `retry`, `loading`) are English unless `labels` replaces them.

### React

```tsx
// ready.tsx
'use client';
import {
  IntelligentAnswer,
  type AnswerSource,
} from '@threadplane/intelligent-ui/react';

export function Message({ source }: { source: AnswerSource }) {
  return <IntelligentAnswer source={source} />;
}
```

### Angular

```ts
// ready-angular.ts
import { Component, input } from '@angular/core';
import {
  IntelligentAnswerComponent,
  type AnswerSource,
} from '@threadplane/intelligent-ui/angular';

@Component({
  selector: 'app-message',
  standalone: true,
  imports: [IntelligentAnswerComponent],
  template: `<tp-intelligent-answer [source]="source()" />`,
})
export class Message {
  readonly source = input.required<AnswerSource>();
}
```

Server rendering produces an idle shell. Start browser work on mount. In a message list key or track by immutable message ID. A recycled row must detach the previous source.

## 2 · Composable

Start with CSS custom properties on the wrapping message. `--tp-answer-ink`, `--tp-answer-paper`, `--tp-answer-signal`, `--tp-answer-muted` and `--tp-answer-tint` map to the five paint tokens. Each defaults to the chat theme token of the page. No model-authored CSS crosses the boundary. Under a Content Security Policy that forbids inline styles, call `installAnswerStyles(document, { nonce })` or serve `answerStyles` yourself.

For a behavioral change, replace the range with a compact decrement and increment control. This changes every range in this message. It does not depend on the word “People”, an index, or which user-defined JSX function produced the range. The same override will work for a volume or tempo control.

```ts
// range-contract.ts
export interface RangeControl {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly disabled: boolean;
  readonly change: (next: number) => void;
}
```

The renderer binds this context to the current node and item. It clamps the value to the range, snaps it to the step and sends `viewChange` through the existing input path. A custom control gets a value and a scoped callback. It cannot access guest functions or arbitrary application commands. An old callback goes inert when its control is replaced or disabled. The host reconciles pending edits with acknowledged values and restores rejected changes. Overrides own focus, accessible names and disabled behavior.

### React

```tsx
// custom.tsx
'use client';
import {
  IntelligentAnswer,
  type AnswerSource,
  type RangeControl,
} from '@threadplane/intelligent-ui/react';

function Stepper(f: RangeControl) {
  return (
    <fieldset disabled={f.disabled}>
      <legend>{f.label}</legend>
      <button
        type="button"
        disabled={f.value - f.step < f.min}
        onClick={() => f.change(f.value - f.step)}
      >
        Decrease
      </button>
      <output>{f.value}</output>
      <button
        type="button"
        disabled={f.value + f.step > f.max}
        onClick={() => f.change(f.value + f.step)}
      >
        Increase
      </button>
    </fieldset>
  );
}

const components = { range: Stepper };

export function CustomMessage({ source }: { source: AnswerSource }) {
  return <IntelligentAnswer source={source} components={components} />;
}
```

### Angular

```ts
// custom-angular.ts
import { Component, input } from '@angular/core';
import {
  IntelligentAnswerComponent,
  type AnswerComponents,
  type AnswerSource,
  type RangeControl,
} from '@threadplane/intelligent-ui/angular';

// A range override is a standalone component with one input named `control`.
@Component({
  selector: 'app-stepper',
  standalone: true,
  template: `
    <fieldset [disabled]="control().disabled">
      <legend>{{ control().label }}</legend>
      <button
        type="button"
        [disabled]="control().value - control().step < control().min"
        (click)="control().change(control().value - control().step)"
      >
        Decrease
      </button>
      <output>{{ control().value }}</output>
      <button
        type="button"
        [disabled]="control().value + control().step > control().max"
        (click)="control().change(control().value + control().step)"
      >
        Increase
      </button>
    </fieldset>
  `,
})
export class Stepper {
  readonly control = input.required<RangeControl>();
}

@Component({
  selector: 'app-custom-message',
  standalone: true,
  imports: [IntelligentAnswerComponent],
  template: `<tp-intelligent-answer [source]="source()" [components]="components" />`,
})
export class CustomMessage {
  readonly source = input.required<AnswerSource>();
  protected readonly components: AnswerComponents = { range: Stepper };
}
```

Angular takes a standalone component type whose one input is `control`. React uses an ordinary component type whose props are the control. An omitted override keeps the default. One typed override ships: `range`. It applies to a range input inside a view and to a frame-level slider. Template overrides are not part of this candidate, and checkbox and button overrides can follow the same pattern later. Layout, SVG, keyboard navigation and pointer capture stay in the renderer. In stock chat pass the same map to the registration: `intelligentUi({ accepts, components })` or `intelligentUiRenderer({ accepts, components })`. A domain-specific application component that runs a command is a separate capability decision. This preview gives no new authority to the model.

### When the app also owns the loading and error UI

Use the presentation-only `AnswerView` (`AnswerViewComponent`, `<tp-answer-view>`, in Angular) with the headless binding. This is still the composable level. `IntelligentAnswer` uses this same view internally. The view accepts a validated frame, an input function and the same overrides. It has no source, worker or fetch of its own. Keep the host mounted and supply a visibility target as in the headless examples for long lists.

```tsx
// controlled.tsx
'use client';
import {
  AnswerView,
  useAnswer,
  type AnswerSource,
} from '@threadplane/intelligent-ui/react';

export function WithStatus({ source }: { source: AnswerSource }) {
  const a = useAnswer(source);
  if (a.error) {
    return (
      <div role="alert">
        Recipe unavailable.{' '}
        <button type="button" onClick={a.retry}>
          Retry
        </button>
      </div>
    );
  }
  return a.frame ? (
    <AnswerView frame={a.frame} input={a.input} />
  ) : (
    <p role="status">Loading recipe…</p>
  );
}
```

```ts
// controlled-angular.ts
import { Component, input } from '@angular/core';
import {
  AnswerViewComponent,
  injectAnswer,
  type AnswerSource,
} from '@threadplane/intelligent-ui/angular';

@Component({
  selector: 'app-with-status',
  standalone: true,
  imports: [AnswerViewComponent],
  template: `
    @if (a.error()) {
    <div role="alert">
      Recipe unavailable.
      <button type="button" (click)="a.retry()">Retry</button>
    </div>
    } @else if (a.frame(); as frame) {
    <tp-answer-view [frame]="frame" [input]="a.input" />
    } @else {
    <p role="status">Loading recipe…</p>
    }
  `,
})
export class WithStatus {
  readonly source = input.required<AnswerSource>();
  readonly a = injectAnswer(this.source);
}
```

The app can swap a view for a custom presentation while the same binding remains mounted. Do not mount `IntelligentAnswer` inside either of these wrappers. That would open a second session.

## 3 · Headless

Both bindings manage the stream and guest. Inside a transcript use `usePartAnswer(part, { rowId })` or `injectPartAnswer(part, { rowId })`, which own one feed and one guest per block and make no request. The app chooses what a frame means for its UI. For a recipe-only surface, show the serving control and the large result lines as a shopping list. This projection is intentionally limited to the [saved answer shape](../demo/answer-pancakes.txt). It is unsuitable for arbitrary model output. Use the default renderer for general chat.

### Shared projection

```ts
// recipe.ts
import {
  viewChange,
  type AnswerActions,
  type Frame,
} from '@threadplane/intelligent-ui';

export function recipe(frame: Frame | null, input: AnswerActions['input']) {
  if (!frame) return null;
  const items = frame.nodes.flatMap((node, position) =>
    node.type === 'view'
      ? node.items.map((item, index) => ({ item, position, index }))
      : []
  );
  const ranges = items.filter(
    ({ item }) => item.tag === 'input' && item.type === 'range'
  );
  if (ranges.length !== 1) return null;
  const { item, position, index } = ranges[0];
  const { label, min, max, step = 1, value, disabled = false } = item;
  if (!label || min === undefined || max === undefined || value === undefined)
    return null;
  return {
    label,
    min,
    max,
    step,
    value,
    disabled,
    change: (next: number) => input(position, viewChange(index, next)),
    lines: items.flatMap(({ item }) =>
      item.tag === 'text' && item.size === 'large' && item.text
        ? [item.text]
        : []
    ),
  };
}
```

The outer position selects a frame node. The inner index identifies a primitive **inside that node**. Keep both before filtering. Never parse captions to recover the quantities or duplicate the recipe math in the host.

### React

```tsx
// headless.tsx
'use client';
import { useState } from 'react';
import {
  useAnswer,
  type AnswerSource,
} from '@threadplane/intelligent-ui/react';
import { recipe } from './recipe';

export function ShoppingList({ source }: { source: AnswerSource }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const answer = useAnswer(host ? source : null, { target: host ?? undefined });
  const r = recipe(answer.frame, answer.input);

  return (
    <section ref={setHost} aria-label="Recipe">
      {answer.error ? (
        <button type="button" onClick={answer.retry}>
          Retry recipe
        </button>
      ) : r ? (
        <>
          <label>
            {r.label}
            <input
              type="range"
              min={r.min}
              max={r.max}
              step={r.step}
              disabled={r.disabled}
              defaultValue={r.value}
              ref={(el) => {
                if (el) el.valueAsNumber = r.value;
              }}
              onInput={(e) => r.change(e.currentTarget.valueAsNumber)}
            />
          </label>
          <ul>
            {r.lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </>
      ) : (
        <p>
          {answer.status === 'ready' ? 'Unsupported recipe' : 'Loading recipe…'}
        </p>
      )}
    </section>
  );
}
```

### Angular

```ts
// headless-angular.ts
import { Component, ElementRef, computed, inject, input } from '@angular/core';
import {
  injectAnswer,
  type AnswerSource,
} from '@threadplane/intelligent-ui/angular';
import { recipe } from './recipe';

@Component({
  selector: 'app-shopping-list',
  standalone: true,
  styles: [':host { display: block; }'],
  template: `
    @if (answer.error()) {
    <button type="button" (click)="answer.retry()">Retry recipe</button>
    } @else if (shopping(); as r) {
    <label
      >{{ r.label }}
      <input
        #count
        type="range"
        [min]="r.min"
        [max]="r.max"
        [step]="r.step"
        [disabled]="r.disabled"
        [value]="r.value"
        (input)="r.change(count.valueAsNumber)"
      />
    </label>
    <ul>
      @for (line of r.lines; track $index) {
      <li>{{ line }}</li>
      }
    </ul>
    } @else {
    <p>
      {{
        answer.status() === 'ready' ? 'Unsupported recipe' : 'Loading recipe…'
      }}
    </p>
    }
  `,
})
export class ShoppingList {
  readonly source = input.required<AnswerSource>();
  readonly answer = injectAnswer(this.source, {
    target: inject(ElementRef<HTMLElement>).nativeElement,
  });
  readonly shopping = computed(() =>
    recipe(this.answer.frame(), this.answer.input)
  );
}
```

React subscribes to a snapshot. Angular reads signals and takes the source signal itself so it can observe changes. The visibility target must stay mounted while loading. Both examples are deliberately small. A general renderer also needs focus preservation, input rejection handling, pointer and keyboard support, limits on what it renders and an accessible fallback for unsupported content.

For a framework-independent host, `createAnswer` accepts frame and failure callbacks. Install each program in order, await `whenFrame(finalRevision)` after stream completion, and call `dispose()` on teardown or failure. The [current guide](../package/README.md#connect-the-browser-to-the-stream-directly) covers manual ownership. Never mount a second binding to drive the same view.

## Behavior shared by all levels

| Situation                       | Expected behavior                                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| First child arrives             | Publish the first usable frame. Later revisions extend the same guest and retain early interactions.                                                         |
| User changes People             | The worker processes the input and recomputes affected expressions. Neither the server nor the UI adapter owns this state.                                   |
| Stream ends                     | `ready` requires a complete stream and the last revision delivered to the host. A visible frame alone is insufficient.                                       |
| Source changes or becomes null  | Abort the old request, release the answer, ignore late events. Start a new session only for a non-null source.                                               |
| Hidden or offscreen             | Suspend via the target. Restore state on visibility. This is independent of the stream's loading status.                                                     |
| Failure after partial rendering | Retain only clearly marked, inert content or replace it with an error. Retry starts fresh. A rejected input is recoverable and distinct from stream failure. |
| App unmounts                    | Cancel the stream and dispose the session. The creator of a shared pool disposes the pool.                                                                   |

### Decisions for the experimental release

- Keep `/react`, `/angular`, `/messages`, `/compiler` and a framework-independent root. Keep model SDKs and secrets server-side. The compiler loads when the first block opens and runs on the caller's thread; move it to a worker before public release. A standalone `/server` helper can follow separately.
- Prefer `source` over the earlier `stream` sketch. It covers stored answers and retries and matches the existing bindings. Keep the JSX language profile and compiler from the same package version. Replay stored programs only with a compatible runtime.
- Keep generation explicit. An ordinary control change is local. A follow-up or repair is a new, separately authorized request. Leave comparison, one-level undo and review in the playground until a session API can coordinate them without duplicating guest ownership. No hidden model calls.
- Keep existing effects experiments outside the recommended entry path. Model-authored local functions and bounded clocks remain available. Application actions, workflows and unrestricted JavaScript are out of scope.
- Reuse the existing worker and frame validation. Default to dedicated workers. In stock chat a dedicated worker is released off screen (`workers: 'managed'`), so a long transcript holds a worker only for the blocks in view. Pooling remains opt-in because answers sharing a worker also share a failure boundary.
- A valid frame establishes that an interaction can render. It does not establish factual correctness. Show assumptions, preserve explanatory text in the default renderer and allow users to decline changes.

### What is built, and what is next

The default renderer and the typed `range` override are extracted into the package (`src/view`) with thin React and Angular wrappers, and both stock chats register it through one slot. Next: exercise the same registration against live LangGraph and B4.run routes, and verify cancellation, restored history and auth before publishing. The milestone is a real application adjusting the servings before the stream finishes, reopening that message without generation and replacing the range without altering the JSX. The host must never evaluate model code as JavaScript, HTML or a framework template.

## What is isolated, and what is not promised

- Model output runs only inside a QuickJS guest in a worker, and only for a message the application authorized. The guest has two host functions, `track` and `local`. It has no DOM, no network, no timers of its own, and no access to the application's render store or handlers.
- The language is a restricted JSX subset. Unrestricted browser JavaScript is not supported and is not a goal.
- The host validates every frame before rendering it. A valid frame shows that an interaction can render. It does not show that a calculation is correct.
- Wall-clock deadlines can reject a valid block on a throttled device. Durable user edits are not restored after a reload: a block restarts from its authored defaults.
- In Angular, a renderer failure is contained while the renderer is created, while its inputs are set and during its first change detection. A later failure in change detection, an effect or asynchronous work is not contained.

## Migrating from the prototype

The prototype names were never released. They are removed, not deprecated.

| Prototype | Now |
| --- | --- |
| React `<Chat renderInteractiveAnswer>` | `generativeUi={{ intelligentUi: intelligentUi({ accepts }) }}` |
| Angular `[interactiveAnswer]` selector returning a `TemplateRef` | `[intelligentUi]="intelligentUiRenderer({ accepts })"` |
| `createMessageContent({ interactiveAnswers })` | `createMessageContent({ interactive })`, or let stock chat project |
| `MessageRow.parts` | `MessageRow.presentation.parts`, and `presentation.copyText` for Copy |
| `interactiveMessageParts` | `presentMessage(message, markdown, parts)` and `createMessageParts()` from `@threadplane/content/message-parts` |
| `interactiveAnswerLanguage`, literals `4` and `65536` | `interactiveLimits()` |
| `fromAgentMessage(session, { id, generation, index })` per block | `usePartAnswer(part, { rowId })` / `injectPartAnswer(part, { rowId })` |
| `<ng-template tpAnswerRange>` (proposed, never built) | `components: { range: StepperComponent }` |
| Angular `IntelligentAnswer`, `AnswerView` class names (proposed) | `IntelligentAnswerComponent`, `AnswerViewComponent` |

The [agent guide](agents.md#migrating-from-the-prototype) has the longer table, including identity and Copy.
