# Threadplane Intelligent UI

Private ESM preview for streaming interactive answers. The Node compiler accepts a small line-oriented language. The browser runs a separate QuickJS runtime for each answer and returns validated data to a renderer you own. This package implements a Threadplane protocol inspired by OpenAI's Intelligent UI article. It has no dependency on a particular model or frontend framework.

**This package is not published to npm.** The workspace builds a private preview in `dist/packages/intelligent-ui` with `npx nx run intelligent-ui:package`. CI runs lint, unit tests and a package check. The package is outside the release group. Every `npx threadplane-ui` command below assumes you installed the local build. The published `@threadplane/react`, `@threadplane/angular` and `@threadplane/content` packages do not depend on it.

## In one conversation with A2UI and JSON Render

Stock chat can show three generated formats in one conversation. A JSON Render spec or an A2UI stream is the whole message. Intelligent UI is different: the message stays Markdown, and up to four `threadplane-ui-v1` fences inside it become interactive blocks, in order, between the prose.

| Entry | For stock chat | Where it goes |
| --- | --- | --- |
| `@threadplane/intelligent-ui/react/chat`, also in `/react` | `intelligentUi({ accepts, components?, labels?, options?, parts? })` | `<Chat generativeUi={{ registry, renderA2ui, intelligentUi }} />` |
| `@threadplane/intelligent-ui/angular/chat`, also in `/angular` | `intelligentUiRenderer({ accepts, components?, labels?, options? })` | `<chat [views] [a2ui] [intelligentUi]>`, and the same input on `<chat-popup>` and `<chat-sidebar>` |
| `@threadplane/intelligent-ui/compiler` | `messageInstructions()`, `compileMessage(text)` | A server that prompts the model and optionally validates the answer |

`accepts(message)` is the authorization. The fence only locates a block. Return true for a message your own session produced on a route you trust, never because of what the text says. A user message, a tool result or an unauthorized assistant message that contains the fence shows it as an ordinary code block.

The limits come from one function, `interactiveLimits()` in `@threadplane/content/messages`: the fence language `threadplane-ui-v1`, 4 blocks, and 65,536 UTF-16 code units for the whole message. In the browser a fifth block, or any block of an over-long message, is `incomplete` with reason `limit`. So is a block with no closing fence (`unclosed`) and every block of a run that ended in an error, an abort or an interruption (`delivery`). Chat shows a labelled fallback in place of an incomplete block, and the prose and the other blocks stay usable. `compileMessage` on a server is stricter and rejects such a message whole.

Copy on a completed mixed answer copies the prose with each block removed. Nothing in this package starts a model request: rendering, remounting, a local edit, replay and Retry all run in the browser.

## Generate model instructions

For chat, call `messageInstructions()` from `/compiler`, or run `npx threadplane-ui instructions --message > instructions.txt` at build time for a server that cannot import it, such as a Python graph. Both return the same text. The model writes Markdown with top-level `threadplane-ui-v1` fences. `npx threadplane-ui --help` lists every command and the limits it enforces. Use `threadplane-ui check-message <file|->` or `compileMessage(text)` from `/compiler` to validate the full message. The return value is an array of program sequences in reading order. Plain Markdown returns an empty array. `createMessageCompiler((index, program) => ...)` accepts text deltas via `push`. Call `finish` on success and `dispose` on cancellation. Treat streamed revisions as provisional.

In chat, register the default renderer as shown under [Default renderer in React](#default-renderer-in-react) or [Default renderer in Angular](#default-renderer-in-angular). A host with message rows and its own rendering passes each interactive part to `usePartAnswer(part)` or `injectPartAnswer(part)`. A host with no projector imports `fromAgentMessage` from `@threadplane/intelligent-ui/messages` and passes the session and `{ id, index }` for the block; keep the returned source stable when text changes. None of these entries contains the compiler. It loads from `/compiler` when the first block opens. To avoid client compilation entirely, use a trusted server-compiled program sequence as the source. Do not treat serialized model output as a compiled program.

For a standalone plain JSX answer, omit `--message`. Wrap the returned model source in a single `:::jsx` region before passing it to the compiler. Keep the instructions and compiler versions aligned.

## Validate a recording

Save this as `quote.txt`. Use one component per line and declare state before the stack.

```txt
:::logic
const [copies, setCopies] = useState(30)
:::
<stack>
<slider label="Copies" min={10} max={100} value={copies} onChange={setCopies} />
:::logic
const cost = copies * 2
:::
<metric label="Printing" value={"$" + cost} />
</stack>
```

```sh
npx threadplane-ui check quote.txt
npx threadplane-ui compile quote.txt > quote.ndjson
```

Both commands accept `-` for stdin, compile the entire region and run the initial frames in QuickJS before writing output. They exit nonzero on error. This checks one initial state. Test edits and formula correctness separately.

## Stream from a server

Import `@threadplane/intelligent-ui/compiler` on Node. For a complete recording, `compileAnswer(source)` returns `Program[]`. For a stream, create a new compiler per answer. The callback receives a program and the consumed UTF-16 offset. Send each record followed by a newline.

```ts
import { createCompiler } from '@threadplane/intelligent-ui/compiler';

export async function compileStream(
  deltas: AsyncIterable<string>,
  write: (line: string) => void
) {
  let revision = 0;
  const compiler = createCompiler((program) => {
    revision = program.revision;
    write(JSON.stringify({ type: 'program', program }) + '\n');
  });
  try {
    for await (const text of deltas) compiler.push(text);
    compiler.finish();
    write(JSON.stringify({ type: 'done', revision }) + '\n');
  } catch {
    write(
      JSON.stringify({ type: 'error', message: 'Answer unavailable' }) + '\n'
    );
  }
}
```

Feed only a designated UI region. Confirm model completion before ending the iterator, propagate refusal or truncation as errors and cancel generation on disconnect. Keep credentials on the server. The compiler checks syntax, identifiers and expression forms. The guest checks actual component values. Early programs may already have reached a browser when a later line fails.

## Serve the browser runtime

For a Vite production build, use the package import below. The worker has one entry file. A second file containing the inline QuickJS build loads only when the external Wasm startup path fails.

For Angular or an esbuild app that serves static files, stage the browser runtime during your build. Choose a dedicated public directory. This command replaces matching files there and leaves the CLI and compiler out of the directory.

```sh
npx threadplane-ui assets public/runtime
```

Use the deployed URL with a native module import in place of the bare package import below. Preserve the paths inside the directory and serve it from your own origin over HTTPS or loopback. Serve JavaScript as modules and Wasm as `application/wasm`. Allow same-origin workers, fetches and Wasm compilation under your content security policy.

```ts
const url = new URL('./runtime/index.js', document.baseURI);
const {
  createAnswer,
  readAnswerStream,
}: typeof import('@threadplane/intelligent-ui') = await import(
  /* @vite-ignore */ url.href
);
```

## React

Install the `react` and `react-dom` peers in the host app. The hook starts after mount and closes the stream and worker on unmount. This example renders the first slider from the quote above.

```tsx
import { useAnswer } from '@threadplane/intelligent-ui/react';

export function Quote({ url }: { url: string }) {
  const { frame, input, error, retry } = useAnswer(url);
  const copies = frame?.nodes[0];
  if (error) return <button onClick={retry}>Retry quote</button>;
  if (copies?.type !== 'slider') return <p>Loading quote…</p>;
  return (
    <label>
      {copies.label}
      <input
        type="range"
        min={copies.min}
        max={copies.max}
        defaultValue={copies.value}
        ref={(el) => {
          if (el) el.valueAsNumber = copies.value;
        }}
        onInput={(event) => input(0, event.currentTarget.valueAsNumber)}
      />
    </label>
  );
}
```

## Angular

Call `injectAnswer` in a component field initializer or another injection context. A signal input can replace the stream. Angular destroys the session with the component. For a static deployment, stage the runtime as shown above.

<!-- prettier-ignore -->
```ts
import { Component, input } from '@angular/core';
import { injectAnswer } from '@threadplane/intelligent-ui/angular';

@Component({
  selector: 'app-quote',
  template: `
    @if (answer.error()) {
      <button (click)="answer.retry()">Retry quote</button>
    } @else {
      @for (node of answer.frame()?.nodes; track $index) {
        @if (node.type === 'slider') {
          <label>
            {{ node.label }}
            <input #range type="range" [min]="node.min" [max]="node.max"
              [value]="node.value" (input)="answer.input($index, range.valueAsNumber)" />
          </label>
        }
      }
    }
  `,
})
export class Quote {
  readonly url = input.required<string>();
  readonly answer = injectAnswer(this.url, {
    loadRuntime: () => import(/* @vite-ignore */ new URL('./runtime/index.js', document.baseURI).href),
  });
}
```

## Default renderer in React

The `/react` entry has three levels. `intelligentUi()` registers the ready-made renderer with stock chat. `<IntelligentAnswer>` is the same block outside chat. `<AnswerView>` draws one frame for a binding you hold yourself, and `useAnswer` and `usePartAnswer` stay headless.

```tsx
import {
  AnswerView,
  IntelligentAnswer,
  intelligentUi,
  usePartAnswer,
  type InteractivePart,
  type RangeControl,
} from '@threadplane/intelligent-ui/react';

// Composable: every range becomes your own control.
function Stepper(control: RangeControl) {
  const { label, value, step, min, max, disabled, change } = control;
  return (
    <div role="group" aria-label={label}>
      <button
        type="button"
        disabled={disabled || value <= min}
        onClick={() => change(value - step)}
      >
        Less
      </button>
      <output>{value}</output>
      <button
        type="button"
        disabled={disabled || value >= max}
        onClick={() => change(value + step)}
      >
        More
      </button>
    </div>
  );
}

// The IDs of the answers your own session received from a route you trust.
const trustedIds = new Set<string>();

// Ready-made, for stock chat: generativeUi={{ intelligentUi: answers }}.
export const answers = intelligentUi({
  accepts: (message) => trustedIds.has(message.id),
  components: { range: Stepper },
  labels: { retry: 'Run again' },
});

// Ready-made, outside chat. A block key is unique only within its message,
// so name the row too.
export function Block({ rowId, part }: { rowId: string; part: InteractivePart }) {
  return <IntelligentAnswer rowId={rowId} part={part} components={{ range: Stepper }} />;
}

// Headless binding, default frame renderer, your own states.
export function Custom({ rowId, part }: { rowId: string; part: InteractivePart }) {
  const { frame, input, status, retry } = usePartAnswer(part, { rowId });
  if (status === 'error') return <button onClick={retry}>Run again</button>;
  return <AnswerView frame={frame} input={input} />;
}
```

`accepts` is the authorization. Return true only for a message your application trusts by provenance. `intelligentUi()` loads nothing when called: the renderer is a `React.lazy` component, and the renderer, the compiler and the worker runtime start loading together when chat hands over the first authorized block, which is when its fence opens. A transcript of plain Markdown loads none of them. Import the registration from `@threadplane/intelligent-ui/react/chat` in the file that sets up chat. That entry holds only the registration and its types. The `/react` entry also exports the renderer, and a bundler that splits by file, as esbuild and the Angular CLI do, then puts the renderer in the initial download even though nothing uses it yet. `<IntelligentAnswer>` takes `part` or `source`, shows a placeholder until the first usable frame, marks a block that can still change with `aria-busy`, and replaces a block that did not finish or was refused with a `role="status"` message. A refused block also gets a Retry button. Retry compiles and runs the same source again in the browser. It makes no request, and nothing in the package asks a model to repair a block.

`part.key` is unique only within one message. `intelligentUi()` passes the message id for you. Outside chat, pass `rowId` (the row's id) to `<IntelligentAnswer>` and to `usePartAnswer` whenever one mounted component can be handed blocks of different messages, such as a detail pane or a list keyed by position. A new `rowId`, a new `part.key`, or a source that is not more of the same block disposes the guest and starts the new block from its authored defaults. Without `rowId` two blocks with the same key and the same text cannot be told apart.

### Blocks in the first render

By default chat loads the block tracker the first time an accepted message names the block language, so an application whose answers are plain Markdown never downloads it. The first render of such a message, on a server and in a browser alike, is its prose with the fence withheld. The block appears when the tracker arrives, which a server render never waits for. Pass the tracker yourself when the first render has to hold the blocks:

```tsx
import { createMessageParts } from '@threadplane/content/message-parts';
import { intelligentUi } from '@threadplane/intelligent-ui/react/chat';

export const answers = intelligentUi({
  accepts: (message) => trustedIds.has(message.id),
  parts: createMessageParts,
});
```

`intelligentUi()` hands `parts` to chat unchanged as `generativeUi.intelligentUi.parts`. Use it for a server render or a static export whose HTML should hold each block's placeholder in its place, and for a page that restores a saved conversation and should not show the prose first. The cost is the tracker in the first download. The renderer, the compiler and the worker still load with the first block, and a server render shows the block's loading placeholder, never a running program. Leave `parts` out when most transcripts have no block. `Chat`'s default projector reads it once for each session. `MessageList` on its own, and `Chat` with its own `content` projector, ignore it.

Outside `Chat`, rows that are projected once need the same thing on the projector: `createMessageContent({ interactive, parts: createMessageParts })`. Without it, project again when `content.subscribe` calls back.

Angular needs no option. `<chat [intelligentUi]>` places blocks after its first browser render and never loads the tracker or the block host on a server, so a server render and the first browser render agree: prose with the fence withheld.

A block that is `incomplete` with reason `limit` is not a failure. It shows the unfinished message while it is over the limit, and continues under the same key, with no Retry, if the message becomes valid again.

One override ships, `range`. It applies to a range input inside a view and to a frame-level slider. The component receives `RangeControl` (`label`, `min`, `max`, `step`, `value`, `disabled`, `change`) and nothing else. `change` clamps to the range, snaps to the step, and does nothing once its control is replaced or disabled.

## Tell the model where people left the controls

A person moves a slider, then writes "do that with what I set there". Give the registration an `AnswerSettings` and read it when a message is sent:

```tsx
import {
  createAnswerSettings,
  intelligentUi,
} from '@threadplane/intelligent-ui/react/chat';

const settings = createAnswerSettings();
export const answers = intelligentUi({ accepts, settings });

export const send = (message: string) =>
  session.submit({
    message,
    state: { intelligent_ui_settings: settings.read() },
  });
```

Angular is the same: `createAnswerSettings` from `@threadplane/intelligent-ui/angular/chat`, passed to `intelligentUiRenderer({ accepts, settings })`. Outside chat, `<IntelligentAnswer>` and `<tp-intelligent-answer>` take `settings` beside `rowId`.

`read()` returns plain data: the message id, the block's index, each control's label and value, and the text the block shows now. It lists only blocks a person used and that are still on the page, the last one used at the end, at most eight. Moving a control sends nothing and stores nothing. A block that starts over, fails or leaves the page is forgotten, so after a reload the list is empty, as the controls are back at their defaults.

On the server, treat the list as untrusted. Its labels are model text that came back through the browser. Bound it, keep only messages the conversation holds, and add it to the end of the person's message as JSON data, never to the system prompt. An empty list is worth sending too: it tells the model the controls are as they started. A retry of a failed run sends the settings the message was first sent with. `messageInstructions()` already tells the model how to use such a note, and to say which values it assumes when there is none. `with_control_settings` in the canonical example's `generative_ui.py` does all of this. Use input state that is not saved, because the settings are true only for that turn. A LangGraph regenerate or edit takes no input state, so the canonical example sends the settings as run metadata there, which the server keeps with the run and repeats in that run's own stream.

## Default renderer in Angular

The `/angular` entry mirrors React: `intelligentUiRenderer()` for stock chat, `<tp-intelligent-answer>` outside chat, `<tp-answer-view>` for one frame, and `injectAnswer` and `injectPartAnswer` headless. The components are standalone and ship partially compiled.

<!-- prettier-ignore -->
```ts
import { Component, input, signal } from '@angular/core';
import {
  AnswerViewComponent,
  IntelligentAnswerComponent,
  injectPartAnswer,
  intelligentUiRenderer,
  type AnswerComponents,
  type InteractivePart,
  type RangeControl,
} from '@threadplane/intelligent-ui/angular';

// Composable: every range becomes your own control. One input, `control`.
@Component({
  selector: 'app-stepper',
  template: `
    <div role="group" [attr.aria-label]="control().label">
      <button type="button" [disabled]="control().disabled || control().value <= control().min"
        (click)="control().change(control().value - control().step)">Less</button>
      <output>{{ control().value }}</output>
      <button type="button" [disabled]="control().disabled || control().value >= control().max"
        (click)="control().change(control().value + control().step)">More</button>
    </div>
  `,
})
export class Stepper {
  readonly control = input.required<RangeControl>();
}
const components: AnswerComponents = { range: Stepper };

// The IDs of the answers your own session received from a route you trust.
const trustedIds = signal(new Set<string>());

// Ready-made, for stock chat: <chat [intelligentUi]="answers" />.
export const answers = intelligentUiRenderer({
  accepts: (message) => trustedIds().has(message.id),
  components,
  labels: { retry: 'Run again' },
});

// Ready-made, outside chat.
@Component({
  selector: 'app-block',
  imports: [IntelligentAnswerComponent],
  template: `<tp-intelligent-answer [rowId]="rowId()" [part]="part()" [components]="components" />`,
})
export class Block {
  readonly rowId = input.required<string>();
  readonly part = input.required<InteractivePart>();
  protected readonly components = components;
}

// Headless binding, default frame renderer, your own states.
@Component({
  selector: 'app-custom',
  imports: [AnswerViewComponent],
  template: `
    @if (answer.status() === 'error') {
      <button type="button" (click)="answer.retry()">Run again</button>
    } @else {
      <tp-answer-view [frame]="answer.frame()" [input]="answer.input" />
    }
  `,
})
export class Custom {
  readonly rowId = input.required<string>();
  readonly part = input.required<InteractivePart>();
  readonly answer = injectPartAnswer(this.part, { rowId: this.rowId });
}
```

`intelligentUiRenderer()` returns a host component whose template defers the real renderer with `@defer (on immediate)`, so a transcript with no authorized block loads none of it. **Import it from `@threadplane/intelligent-ui/angular/chat` in an application.** The Angular CLI splits code by file: a host that imports the registration from `/angular`, which also exports the renderer, gets the renderer, its style sheet and the binding (about 30 kB) in its initial chunks. The `/angular/chat` entry holds only the registration and its types, and the same code then arrives as a lazy chunk with the first block. The compiler and the worker runtime start loading at the same moment. `accepts` is read in a reactive context. Read a signal inside it when trust can change without a new message. The states, the Retry behavior and the `range` override are the same as in React. A range override is a standalone component with one input named `control`. `rowId` works as in React: `intelligentUiRenderer()` passes the message id, and `[rowId]` on `<tp-intelligent-answer>` or `rowId` in the options of `injectPartAnswer` (a string or a signal) names the row elsewhere.

Angular has no error boundary, so the block contains its own renderer. When a range override throws while it is created or rendered, `<tp-intelligent-answer>` removes the view, shows the `unavailable` label with Retry, and reports the error once to the application's `ErrorHandler`. `<tp-answer-view>` used on its own renders nothing from then on and emits `(renderError)`. An error thrown later from an event handler of your component is yours.

## Theme and accessibility

Set six custom properties on the block or any ancestor: `--tp-answer-ink`, `--tp-answer-paper`, `--tp-answer-signal`, `--tp-answer-on-signal` (text on a selected or primary button), `--tp-answer-muted` and `--tp-answer-tint`. Each defaults to the matching chat theme token of the page and then to Threadplane's colors. The components add one `<style data-tp-answer>` element to the document when they first mount, unless the document already has an element marked `data-tp-answer`. Under a Content Security Policy that forbids inline styles that element is blocked and the blocks render unstyled. Both framework entries export what you need to prevent that. Either call `installAnswerStyles(document, { nonce })` with the nonce your policy allows before the first block mounts, or write `answerStyles` (a string of CSS) into a style sheet you serve and mark its `<link rel="stylesheet" data-tp-answer>`. No style, class or attribute comes from model output.

Every control is named by its label. Elements are kept across revisions and selective updates, so focus stays on the control the reader is using, and the renderer never moves focus on its own. Pointer, drag and keyboard input use `viewPointer`, `viewKey` and `viewChange`.

## Source and lifecycle

Both bindings accept an endpoint URL, a trusted array of compiler programs, or a function that returns a fresh `Response` for every attempt. For a POST, pass a stable function such as `signal => fetch('/quote', {method: 'POST', signal})`. Forward the abort signal so retry and teardown can stop the request. In React, keep arrays, request functions and custom runtime loaders stable across renders. A new identity starts a new answer. Pass `null` for an idle answer.

Use `status` for loading, streaming, ready and error states. Ready means the guest acknowledged the final frame. `phase` tracks the worker separately, including suspension. `frame`, `status`, `phase`, `error` and `rejection` are readonly signals in Angular. In React they are snapshot values. `retry()` restarts with the original source and fresh state. On a terminal error, disable any retained controls or show a fallback. A rejection is recoverable and leaves the answer active.

The examples above cover a simple slider. For dependent controls, reset the native draft on a new node reference even if the primitive value is unchanged. For a long thread pass a visible `target` element. `options.workers` selects the worker policy without either; see [Choose a worker policy](#choose-a-worker-policy). If you supply a pool, create it from the same runtime module used by the binding. A custom `loadRuntime` can be called more than once, first to prepare the engine when a block opens, so return the same module each time. The owner disposes the pool after all consumers unmount.

## Connect the browser to the stream directly

```ts
import {
  createAnswer,
  readAnswerStream,
  type Frame,
} from '@threadplane/intelligent-ui';

export function showQuote(card: HTMLElement, render: (frame: Frame) => void) {
  const controller = new AbortController();
  function fallback() {
    controller.abort();
    card.textContent = 'Quote unavailable';
  }
  const answer = createAnswer({
    target: card,
    onFrame: render,
    onError: fallback,
  });
  async function load() {
    const response = await fetch('/quote.ndjson', {
      signal: controller.signal,
    });
    if (!response.ok || !response.body) throw Error('Missing stream');
    let finalRevision = 0;
    await readAnswerStream(response.body, (event) => {
      if (event.type === 'program') answer.install(event.program);
      if (event.type === 'done') finalRevision = event.revision;
      if (event.type === 'error') throw Error(event.message);
    });
    await answer.whenFrame(finalRevision);
  }
  void load().catch(() => {
    if (controller.signal.aborted) return;
    answer.dispose();
    fallback();
  });
  return {
    input: answer.input,
    dispose() {
      controller.abort();
      answer.dispose();
    },
  };
}
```

Give the target layout before the first frame. An offscreen target defers startup and can keep `whenFrame` pending until the card becomes visible. A terminal `done` ends transport. For an installed revision, `whenFrame` resolves after the synchronous `onFrame` callback returns. Framework rendering and browser paint may still be pending. Unknown revisions and disposal before delivery reject the promise.

## Implement a host renderer

Treat frames as immutable. A frame contains `revision` and ordered `nodes`. Use the zero-based node index as its key. Bind events to `answer.input(index, value)`. Unchanged nodes retain identity across ordinary edits, which works with React memoization and Angular OnPush. Use text bindings for labels, cells and values. Never interpret them as HTML.

The index is stable within an answer even when the label changes. If a queued value is no longer available or the selected option changed meaning, the client drops that edit. If changing one control leaves a dependent slider or select outside its valid range, the runtime restores the prior state. It sends a fresh reference for the affected control so your renderer can reset the native draft even when its committed value stayed the same.

Use `onInputRejected` after `onFrame` to show guidance. For `constraint`, use `conflictIndex` to name the control to adjust first. For `stale-input`, invite a new selection. The answer remains usable. A terminal `onError` receives a code and the last committed revision. Disable stale controls and start a new answer to retry. Invalid component shapes, malformed worker replies and failed replay remain terminal.

| Node     | Data and behavior                                                                         |
| -------- | ----------------------------------------------------------------------------------------- |
| slider   | Integer value between min and max, inclusive                                              |
| button   | Hook answer only. Render the label, honor disabled and send input(index, 1) on press     |
| select   | Integer index into 2–12 distinct options                                                  |
| toggle   | Integer 0 or 1                                                                            |
| metric   | Label and formatted string                                                                |
| chart    | Bar or line, title, unit and 2–24 label/number pairs                                      |
| table    | 1–64 pairs of strings                                                                     |
| text     | Plain string                                                                              |
| view     | Model-authored JSX. Render the bounded list of primitives and dispatch item presses         |
| resource | Named query, 0–8 integer arguments, optional dependencies, debounce and refresh intervals |
| command  | Named action bound to a resource                                                          |
| timer    | Countdown attached to a command receipt                                                   |

The default `:::logic` language uses up to four finite numbers for state. It permits constants, computation over earlier bindings, arrays, arithmetic, comparisons, conditionals and selected Math and formatting operations. Each region has one stack of 1–32 components and at most 65,536 UTF-16 code units. Start a new answer to replace or reorder components.

## Model-authored JSX

Use `:::jsx` for a component the model assembles from smaller pieces. The compiler accepts a restricted JSX syntax. It emits QuickJS code for the worker. You own the renderer and the palette.

```txt
:::jsx
function Counter({ value, increment }) {
  return (
    <row>
      <text>{value} points</text>
      <button onPress={increment}>Score</button>
    </row>
  )
}
function Answer() {
  const [points, setPoints] = useState(0)
  const remaining = 10 - points
  return (
    <stack>
      <Counter value={points} increment={() => setPoints(n => Math.min(10, n + 1))} />
      <text>{remaining} to go</text>
    </stack>
  )
}
:::
```

Define named components in dependency order using destructured props. Components can receive callbacks and nested `children`. Keep hooks in the final parameterless `Answer` function. Its return value must be one plain `stack` containing 1–32 direct elements. Each element is an independent revision and update boundary. Use one complete child per line for early interaction. Multiline children can stream as soon as their closing tag ends a line. The compiler tries up to 128 intermediate parses at tag boundaries and validates the entire region at the closing delimiter. A first frame can be interactive even if the final source later fails validation. Always require successful stream completion.

The compiler accepts a subset of ECMAScript 2020 plus JSX. Pure file-level functions may take ordinary arguments and call earlier functions. Put them before their callers. Components start with a capital letter. File helpers cannot own state or effects. Use numeric indexing, permitted array methods and expressions instead of mutation, loops, dynamic property lookup or browser globals.

JSX calculations support ES2020 `Math` constants and methods except `Math.random`. Angles are in radians. Numeric `.toString(radix)` and zero-argument numeric `.toLocaleString()` run in the guest. Locale-specific formatting is not guaranteed. For a new sequence use `Array(n).fill(value)` or `Array.from({length: n}, (_, i) => i)`. The guest checks that the length is an integer from 0 through 512 before allocating. Existing arrays cannot be mutated with `.fill`. The separate limits on saved state, drawing points and view items still apply. A read-only binding may omit the setter, as in `const [value] = useState(0)`.

| Primitive | Contract |
| --- | --- |
| `row`, `stack`, `box` | Horizontal layout, vertical layout and padded vertical layout. No attributes. |
| `text` | String or numeric children. Optional `tone` and `size` (small or large). Inside SVG supply `x` and `y`. |
| `grid` | Integer `columns` from 1 to 8. Place children in row order. |
| `button` | Nonempty caption and a zero-argument `onPress` callback. Optional `label`, boolean `disabled` and boolean `pressed` for toggle buttons. |
| `input` | A self-closing element with a stable `label`, `onChange`, optional boolean `disabled` and either `type="range"` or `type="checkbox"`. |
| `svg` | Positive numeric `width` and `height`, accessible `label`. Accepts shapes, lines and positioned text. |
| `polyline`, `polygon` | Supply `points` as an array of up to 128 numeric [x, y] pairs. A polyline needs at least two points and `stroke`. A polygon needs three and `fill`. Both accept `strokeWidth`. |
| `rect`, `circle` | Rectangles use `x`, `y`, `width`, `height` and optional `rx`. Circles use `cx`, `cy`, `r`. Both accept `fill`. Supply a unique, stable `label` for interactive shapes. Choose `onPress` for activation or the direct input handlers below. |
| `line` | `x1`, `y1`, `x2`, `y2`, optional `stroke` and `strokeWidth`. |

Map the paint tokens `ink`, `muted`, `signal`, `tint` and `paper` to host colors. A `view` contains at most 128 `ViewItem` entries in preorder with depth 0–8. Use a fixed tag mapping, text bindings, numeric geometry and keyboard-accessible presses. Never install raw HTML or forward arbitrary attributes. For a pressable, enabled item at zero-based position `i`, call `answer.input(nodeIndex, i + 1)`. Callbacks stay inside the guest. Keep labels distinct and stable for queued presses. State, effect cleanup and checkpoint restoration follow the hook rules below. Deploy the matching worker, compiler and renderer together.

Ranges take integer `min`, `max`, `value` between −10,000 and 10,000 and an optional positive integer `step` (default 1). Align the value to the step relative to the minimum. Checkboxes take a boolean `checked`. A handler receives the new number or boolean directly.

```jsx
<input type="range" label="Level" min={0} max={100} value={level} onChange={setLevel} />
<input type="checkbox" label="Target" checked={target} onChange={setTarget} />
```

For a view item with `change: true`, render a labeled native control. Import `viewChange` from the package root. Call `answer.input(nodeIndex, viewChange(i, input.valueAsNumber))` on range input or `answer.input(nodeIndex, viewChange(i, input.checked))` on checkbox change. Both indices are zero-based. Keep labels distinct within a view, respect `disabled`, and reapply the accepted value on each new view reference. The model can ignore or transform the edit. Consecutive range events for the same item can coalesce, while checkbox changes and intervening actions retain their order.

### Direct manipulation

Use `onPointer` and `onKey` on an `svg` surface or on individual `circle` and `rect` handles. Keep target order and labels stable. A target cannot combine these handlers with `onPress`. Supply both pointer and keyboard behavior so a user can operate the drawing without a mouse.

```txt
:::jsx
function Answer() {
  const [x, setX] = useState(80)
  function move(next) { setX(Math.max(12, Math.min(308, next))) }
  function key(k) {
    if (k === "ArrowLeft") move(x - 10)
    if (k === "ArrowRight") move(x + 10)
  }
  return <stack>
    <svg width={320} height={80} label="Position">
      <line x1={12} y1={40} x2={308} y2={40} stroke="muted" />
      <circle cx={x} cy={40} r={12} label="Marker" fill="signal" onPointer={(px, py, phase) => move(px)} onKey={key} />
    </svg>
    <text>Position {x}</text>
  </stack>
}
:::
```

The guest receives absolute integer `(x, y, phase)` in the coordinate system of the enclosing SVG, measured from the top left. Phases are `down`, `move`, `up` and `cancel`. The playground captures one primary pointer per view and sends the last position on cancellation. Adjacent moves to the same target may coalesce. Compute from the latest coordinates. Use the phase if the action should happen only once, or save the initial value on down to implement rollback on cancel.

The host sees only `pointer: true` and `keyboard: true` flags for the handlers present. Import `viewPointer` and `viewKey` from the package root. For item `i` in child `j`, call `answer.input(j, viewPointer(i, phase, x, y))` or `answer.input(j, viewKey(i, key))`. Both indices are zero-based. Convert coordinates with the inverse SVG screen transform, round, and clamp them to the view box. The worker checks bounds and target capabilities. Use the returned numbers without bitwise conversion.

Forward keydown only from the focused item. Allowed key strings are the four arrow keys, Home, End, Enter, a single space and Escape. Leave Tab, text input, composition and modifier shortcuts to the browser. The guest receives no DOM event, global key stream or pointer identifier. Suspension checkpoints model state. Pointer capture belongs to the mounted host.

## Hook answers

Hook answers use Effect Atom inside the bundled worker. Each answer has its own registry. You can use these hooks without installing framework-specific Atom bindings. Deploy the compiler and worker from the same package version. The initial program now carries an `atoms` flag that earlier workers will reject.

Write derived values as ordinary `const` declarations in the hook. For example, `const annual = monthly * 12` followed by `const total = annual * years` creates two formulas. Changing only `years` skips the annual calculation. The compiler also tracks conditional reads, so `const total = enabled ? annual * years : 0` skips changes to both inputs while disabled. Each component tracks its own reads and keeps its previous reference when its serialized output is unchanged.

The hook body still runs on each state change to construct current handlers and effects. The compiler can cache scalar expressions directly in the top-level preamble and in named `useX` functions, including block-bodied arrows. Fresh arrays, object literals, function values and calls to user functions retain normal evaluation. Existing `:::logic` blocks after controls still work if you need the first control to arrive before the model generates a formula.

Start with `:::hooks` to define local behavior in QuickJS. The same compiler, transport and bindings work with either language. The hook functions belong to the guest and work with any renderer.

```txt
:::hooks
function useCounter() {
  const [running, setRunning] = useState(false)
  const [count, setCount] = useState(0)
  const elapsed = (count / 5).toFixed(1)
  useEffect(() => {
    if (!running) return
    return clock.every(200, () => setCount(n => n + 1))
  }, [running])
  function toggle() { setRunning(r => !r) }
  return {running, elapsed, toggle}
}
const {running, elapsed, toggle} = useCounter()
:::
<stack>
<button label={running ? "Pause" : "Start"} onPress={toggle} />
<metric label="Elapsed seconds" value={elapsed} />
</stack>
```

- Keep hook calls in a stable order. An answer can use 20 hook calls including up to 16 state slots. A slot holds a finite number, boolean, string of up to 1,024 code units or a flat array of up to 256 such values. Serialized size limits still apply.
- Use setters from event handlers and clock callbacks. Functional updates see the latest value. Fresh arrays and functions have new identities. A button resolves its current handler when pressed.
- Give every effect an explicit dependency array. The only external effect is `clock.every` with a literal integer period of 50–60,000 ms and an arrow callback. Return its cleanup. Up to four clocks can be active. Suspension releases timers and replay reconstructs effects from saved state. Missed ticks coalesce under load, so the count can drift from wall time.
- Use local functions, arrows, `const`, `if`, returns, destructuring, arithmetic and supported array and string methods. Imports, arbitrary properties, mutation, loops, browser access, network calls and workflow tags are unavailable.

### Controls before the hook finishes streaming

Declare the initial value and its allowed values with `useControl`. Each declaration creates one state slot and one immediately interactive component. The hook gets the value and an ordinary setter.

```txt
:::hooks
function usePrice() {
  const [copies, setCopies] = useControl({label: "Copies", value: 10, min: 1, max: 100})
  const [paper, setPaper] = useControl({label: "Paper", value: "Matte", options: ["Matte", "Gloss"]})
  const [rush, setRush] = useControl({label: "Rush", value: false})
  const total = copies * (paper === "Gloss" ? 4 : 3) + (rush ? 18 : 0)
  function reset() { setCopies(10); setPaper("Matte"); setRush(false) }
  return {total, reset}
}
const {total, reset} = usePrice()
:::
<stack>
<metric label="Quote" value={"$" + total} />
<button label="Reset" onPress={reset} />
</stack>
```

| Value in the hook | Required literal constraints | Default presentation | Numeric input sent by the renderer |
| --- | --- | --- | --- |
| Integer | `min` and `max` in −10,000 to 10,000 | Slider | Integer in range |
| Boolean | None | Toggle | 0 or 1 |
| String | `options` containing 2–12 unique labels including the value | Select | Zero-based index |

Keep each declaration on one line at the beginning of a parameterless named hook. Put the function header on its own line and call the hook once immediately after its definition. Every declaration needs a literal label. Each counts toward the 16 state slots and 32 components. Leave these controls out of the stack and include at least one result or action in it. For dynamic options or custom event handling, use `useState` and an explicit tag. Buttons and effects wait for the completed hook.

A custom renderer can use a segmented control for a small set of choices or a number field for a bounded integer. Preserve the node index and the numeric input contract. Hook code and checkpoints still see strings, booleans and numbers.

Use matching compiler and worker versions. Forward complete program objects including `early`, `controlCount` and `continuation`. Require successful stream completion even when controls are already visible. The older standalone `useSlider` form remains supported for saved answers.

## Reactive resources and commands

Append these lines inside a stack with numeric `rooms` and `people` controls.

```txt
<resource name="availability" args={[rooms,people]} debounceMs={150} refreshMs={15000} />
<command name="hold" resource="availability" />
<timer command="hold" />
```

The model can compose these declarations. The application decides which names to bind and validates the arguments for its domain. The worker has no service handles. A declaration without a matching host workflow is inert.

```ts
import { createWorkflow } from '@threadplane/intelligent-ui/effects';

type Quote = { id: string; available: boolean };
type Receipt = { expiresAt: number };
declare function search(
  rooms: number,
  people: number,
  signal: AbortSignal
): Promise<Quote>;
declare function hold(id: string, signal: AbortSignal): Promise<Receipt>;
declare const button: HTMLButtonElement;
declare const countdown: HTMLElement;

const workflow = createWorkflow<Quote, Receipt>({
  resource: 'availability',
  command: 'hold',
  async load(args, signal) {
    const [rooms, people] = args;
    if (args.length !== 2 || rooms < 1 || rooms > people || people > 10)
      throw Error('Invalid search');
    return search(rooms, people, signal);
  },
  canRun: (quote) => quote.available,
  run: (quote, signal) => hold(quote.id, signal),
  expiresAt: (receipt) => receipt.expiresAt,
  onChange(state) {
    button.hidden = !state.hasCommand;
    button.disabled = !state.canExecute;
    countdown.textContent =
      state.secondsLeft === undefined ? '' : state.secondsLeft + 's';
  },
});
button.onclick = () => {
  void workflow.execute();
};
```

Create one workflow per answer and capability pair. Call `workflow.update(frame, phase)` from a React effect or Angular effect observing both fields. Dispose on source replacement, terminal error and unmount. A suspended answer drops its reads and clock. A submitted command may finish while suspended. Returning to the answer refreshes the resource and recomputes the countdown from the absolute host deadline. The guest checkpoint contains no receipt. A full remount needs application persistence to recover a hold.

Reads coalesce over 0–5,000 ms. The next poll starts 1–3,600 seconds after the previous successful read. A failed read waits for `workflow.refresh()` or a new query. Honor the supplied abort signal. The default I/O timeout is 10 seconds. Commands run only on explicit `execute()`, using the latest ready result. A pending command or unexpired receipt prevents another submission. A timeout can leave a remote write unconfirmed. Reconcile with your service and use server-side authorization and idempotency for real reservations.

The default interpreter uses promises and browser timers. For Effect 4.2.1 install the optional `effect` peer, import `effectInterpreter` from `@threadplane/intelligent-ui/effect` and supply it as `interpreter`. Dynamic import keeps it out of the default path. Both interpreters use the same host policy.

### Compose dependent requests

The Angular chat example uses a saved trip, a selected stop and a destination preview. The service and stop selection come from the host. The guest supplies the destination day.

```txt
<resource name="saved" args={[]} debounceMs={0} refreshMs={60000} />
<resource name="stop" dependsOn={["saved"]} args={[]} debounceMs={0} refreshMs={60000} />
<resource name="preview" dependsOn={["stop"]} args={[day]} debounceMs={60} refreshMs={30000} />
<command name="move" resource="preview" />
<timer command="move" />
```

Bind `preview` as the workflow resource. Register `saved` and `stop` in `dependencies`. Each handler lists the permitted upstream names in `allowedInputs`. Its third argument is a read-only map of the requested direct results. Treat these values as unknown and validate the shape and required inputs in the handler. A declaration can request up to eight distinct inputs. A cycle, missing binding or disallowed edge prevents the reachable graph from running. Unrelated declarations remain inert.

Independent requests start together. A shared parent runs once per workflow, and an edit invalidates only the changed resource and its descendants. Use `refresh('stop')` after a local selection change. After a read failure, `failedResource` identifies the blocked step and `refresh()` retries that branch. A failed command needs a new explicit user action. After a successful host undo, `clearReceipt()` releases the command lock and refreshes the resource. This method only updates workflow state. Your application performs the undo.

### Compensate local actions

Use `runCompensated` from `@threadplane/intelligent-ui/effects` inside a host
command for synchronous, reversible changes. Capture the current state before
starting. Each step supplies `apply` and `compensate`. If a step throws,
its inverse and all previous inverses run in reverse order. This includes
a partially applied last step, so guard each inverse against unrelated edits.
If any inverse throws, the remaining inverses still run and an `AggregateError`
reports the failure. On success the function returns a one-use undo callback.
Remote writes still require application-specific reconciliation.

## Choose a worker policy

### In stock chat and the ready-made block

`options.workers` on `intelligentUi()`, `intelligentUiRenderer()`, `<IntelligentAnswer>`, `<tp-intelligent-answer>` and the headless bindings selects the policy. The type is `WorkerPolicy`.

| `workers` | Workers | Behavior |
| --- | --- | --- |
| `'managed'` | One per block that is on screen or drawing | The default of the two chat registrations. A block draws wherever it mounts. About 400 ms after it left the screen, or drew off screen, its guest state is saved in memory and its worker is released. Scrolling back, an edit or more streamed source restores the same state in a new worker. |
| `'always'` | One per block until it unmounts | The default of `<IntelligentAnswer>`, `<tp-intelligent-answer>` and the bindings. Nothing is ever restored, and the cost grows with every block in the transcript. |
| `'pooled'` | Two shared by every block of the page | The least memory. Blocks on one worker share a failure boundary: a guest that stalls delays its neighbors, and a lost worker fails the block it was running. Opt in. |

```ts
const answers = intelligentUi({
  accepts: (message) => trustedIds.has(message.id),
  options: { workers: 'always' },
});
```

Under `'managed'` and `'pooled'` each block watches its own element. Pass `target` (an element, or a function that returns one) only to watch something else, or `pool` to supply your own pool, which takes precedence over `workers`. Suspended state lives in memory for the mounted block. A reload, or a row that chat unmounts, starts the block again from its authored defaults under every policy.

Measured on the example chats in Chromium 145 on one machine, production builds, after 20 answers (21 blocks) and a forced collection. Control is the same transcript as plain Markdown. Renderer RSS in MiB:

| | Workers alive | React | Angular |
| --- | --- | --- | --- |
| Markdown only | 0 | 205 | 346 |
| `'always'` | 21 | 361 | 492 |
| `'managed'` | 2 | 245 | 359 to 377 |
| `'pooled'` | 1 to 2 | 236 | 367 |

After a reload of that thread all 21 blocks draw under each policy, within 0.6 s of navigation. `'managed'` starts 21 workers to do so and releases 19, so memory peaks first: 355 to 365 MiB in React two seconds after the reload and 285 to 291 MiB fifteen seconds after, against 399 and 387 for `'always'` and 240 and 228 for `'pooled'`. In Angular the same figures are 444 to 466 and 358 to 381, 510 and 493, and 317 and 305. The `'managed'` ranges are three runs; in one of them the Angular figure before the reload (377) was above the `'pooled'` one.

### With `createAnswer`

Start with dedicated workers. They share compiled Wasm when supported and instantiate separate memory. Offscreen answers release their guest after a 400 ms grace period and replay from numeric state when visible. Keep the returned handle until the card is removed, then call `dispose()`. State stays in memory for that session.

For answers that can share an event loop and Wasm memory, use `createWorkerPool({size: 2, idleMs: 10000})` and pass `pool` to each `createAnswer` call. Each answer still has its own QuickJS runtime, globals, state and limits. A stall delays neighbors on the same worker. On worker loss the in-flight answer fails. Healthy neighbors can replay once from validated state and queued edits. A failed replay terminates that session. Dispose all answers before disposing their pool. Set `compact: true` on a dedicated answer or on its pool to try the experimental 8 MiB variant. Unsupported module sharing can fall back to the inline engine.

## Trust boundary

Model output runs only inside a QuickJS guest in a worker. The guest has two host functions and no DOM, network, timers, application handlers or render store. The language is a restricted subset of JSX, and unrestricted browser JavaScript is not supported. The host never evaluates model text as JavaScript, HTML or a framework template, and it validates every frame before rendering.

**Programs contain executable guest code.** Only install revisions produced by your own restricted compiler over a trusted channel. Neither the stream reader nor `validateFrame` authenticates the producer. Keep untrusted strings away from application interpreters and host actions. A guest has a 4 MiB heap limit, a 256 KiB stack limit and deadlines. These do not cap total page memory or protect pooled neighbors from an engine failure. Bound active answers and input rates in your host. Treat model calculations as unverified.
