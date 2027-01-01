# Threadplane Answer UI

Interactive blocks inside a chat answer. The model writes Markdown, and up to four fences in it become sliders, choices, charts and results that work in the reader's browser. The program in a block runs in a sandboxed QuickJS worker, and a renderer in your app draws what it returns. Moving a control never calls a model.

**This package is experimental.** The language of a block and the API can change in any release, so install an exact version.

**Stock chat runs blocks with nothing to set up.** `Chat` from `@threadplane/react` and `<chat>` from `@threadplane/angular` find the blocks in an answer and run them. Try the [recorded answer](#one-message-with-a-block) locally, then [give the model its instructions](#instructions-for-the-model) on your server.

There are three ways to use this package, each for React 19 and for Angular 20 to 22:

1. [In stock chat](#one-message-with-a-block), which needs no code.
2. [A ready-made block](#a-block-outside-chat) anywhere else in your app.
3. [Your own renderer](#your-own-renderer) for what a block returns.

This page takes you through all three. The [reference](REFERENCE.md) has every option, the language of a block and the command line.

## Install

Start in a React 19 app with Vite and TypeScript or a standalone Angular app. Run the commands from the app root, beside `package.json`. Use the same version for all Threadplane SDK packages. The optional [middleware](https://github.com/cacheplane/threadplane/blob/main/libs/middleware/README.md) is versioned separately. npm installs `@threadplane/answer-ui` with `@threadplane/react` and `@threadplane/angular`.

React:

```sh
npm install --save-exact react@19 react-dom@19 @threadplane/react@0.5.0-rc.10 @threadplane/core@0.5.0-rc.10 @threadplane/content@0.5.0-rc.10
```

Angular:

```sh
npm install --save-exact @threadplane/angular@0.5.0-rc.10 @threadplane/core@0.5.0-rc.10 @threadplane/content@0.5.0-rc.10
```

`@threadplane/angular` needs `@angular/router`, which every new Angular app has. If yours does not, install the version of your other Angular packages first, or npm picks the newest one and stops.

Add this package to your own dependencies only when your code imports from it:

```sh
npm install --save-exact @threadplane/answer-ui@0.5.0-rc.10
```

**If your page sends a Content Security Policy**, it needs `'wasm-unsafe-eval'` in `script-src` and `worker-src 'self' blob:`. Without them a block can say that it is unavailable. See the [whole policy](#content-security-policy).

## One message with a block

Save the whole message below as `public/answer.md`, including the three backticks around the block. Both examples stream that file from your app's development server. You need no API key, model or backend.

````markdown
Two dollars a copy, and eighteen more if you need them tomorrow.

```answer-ui-v1
function Answer() {
  const [copies, setCopies] = useState(30)
  const [rush, setRush] = useState(false)
  const cost = copies * 2 + (rush ? 18 : 0)
  return (
    <stack>
      <input type="range" label="Copies" min={10} max={100} step={5} value={copies} display={copies + " copies"} onChange={setCopies} />
      <input type="checkbox" label="Ready tomorrow" checked={rush} onChange={setRush} />
      <metric label="Printing" value={"$" + cost} />
    </stack>
  )
}
```

Order ten first if you want to see a proof.
````

A block in a message is plain JSX, with one component named `Answer`. Lines that begin with `:::` belong only to the [standalone answers](REFERENCE.md#standalone-answers) in the reference. Check the file with the installed compiler before opening the app. Expect one interactive region.

```sh
npx --no-install @threadplane/answer-ui check-message public/answer.md
```

For common tasks, [local tools](REFERENCE.md#local-tools-and-source-references) come with their own controls. For example, `<slice offset={1.5} />` lets readers turn a cube and move the cutting plane. `<balance>` splits a total and includes a **Solve for** menu. When another control already selects a term, bind its name with `solveFor={selectedTerm}` to use that control alone.

Every other file on this page goes in `src` for React or in `src/app` for Angular. Save this one as `scripted-reply.ts`:

```ts
// scripted-reply.ts
import type { FakeAgentSession } from '@threadplane/core/testing';

async function readAnswer() {
  const response = await fetch(new URL('answer.md', document.baseURI));
  const type = response.headers.get('content-type');
  if (!response.ok || type?.includes('text/html')) return '';
  return response.text();
}

/** Plays public/answer.md, line by line, as the reply to every message. */
export async function scriptedReply(_input: unknown, fake: FakeAgentSession) {
  const text = await readAnswer().catch(() => '');
  const reply = fake.stream();
  if (!text) {
    reply.append('Cannot load answer.md. Check public/ and try again.');
    reply.complete();
    return;
  }
  for (const line of text.split(/(?<=\n)/)) {
    reply.append(line);
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  reply.complete();
}
```

### React chat

In a Vite app, replace `src/index.css` with `:root { color-scheme: light dark }`. The template's own file centers all text. Then replace `src/App.tsx`, run `npm run dev` and send any message:

```tsx
// App.tsx
import { createFakeAgentSession } from '@threadplane/core/testing';
import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';
import { scriptedReply } from './scripted-reply';

const createSession = async () =>
  createFakeAgentSession({ onSubmit: scriptedReply }).session;

export default function App() {
  return (
    <AgentProvider createSession={createSession}>
      <Chat placeholder="What does printing cost?" />
    </AgentProvider>
  );
}
```

### Angular chat

Add `:root { color-scheme: light dark }` to `src/styles.css`, so that the page follows the system's dark mode as the chat does. Replace `src/app/app.ts`, run `npx ng serve` and send any message:

```ts
// app.ts
import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { provideFakeAgent } from '@threadplane/angular/testing';
import { scriptedReply } from './scripted-reply';

@Component({
  selector: 'app-root',
  imports: [ChatComponent],
  providers: [provideFakeAgent({ session: { onSubmit: scriptedReply } })],
  template: `<chat [agent]="agent" />`,
})
export class App {
  protected readonly agent = injectAgent();
}
```

### Check the result

Send any message. **Printing** starts at **$60**. Focus **Copies** and press the right arrow once. The slider moves from 30 to 35 and the price becomes **$70**. Check **Ready tomorrow** to see **$88**. Neither edit submits another message.

If the reply says it cannot load the file, open `/answer.md` on the development server. It should show the Markdown. Check that your app serves `public/` at its root. For a missing block or a **Run** button, see [when a block does not appear](#when-a-block-does-not-appear).

### Watch events and turn execution off

This optional step uses `onEvent` and `workers: 'visible'` from the version installed above. [Add Answer UI as a direct dependency](#install) because the following code imports it. Keep `answer.md` and `scripted-reply.ts`. Replace just the app component with the version for your framework.

**React** in `src/App.tsx`

```tsx
// App.tsx with events
import { useState } from 'react';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';
import { answerUi } from '@threadplane/answer-ui/react/chat';
import { scriptedReply } from './scripted-reply';

const createSession = async () =>
  createFakeAgentSession({ onSubmit: scriptedReply }).session;

const answers = answerUi({
  options: {
    workers: 'visible',
    onEvent(event) {
      console.log('Answer UI', event.type, event.elapsedMs);
    },
  },
});

export default function App() {
  const [enabled, setEnabled] = useState(true);
  return (
    <AgentProvider createSession={createSession}>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.currentTarget.checked)}
        />
        Interactive answers
      </label>
      <Chat generativeUi={{ answerUi: enabled ? answers : false }} />
    </AgentProvider>
  );
}
```

**Angular** in `src/app/app.ts`

<!-- prettier-ignore -->
```ts
// app.ts with events
import { Component, signal } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';
import { provideFakeAgent } from '@threadplane/angular/testing';
import { answerUi } from '@threadplane/answer-ui/angular/chat';
import { scriptedReply } from './scripted-reply';

@Component({
  selector: 'app-root',
  imports: [ChatComponent],
  providers: [provideFakeAgent({ session: { onSubmit: scriptedReply } })],
  template: `
    <label>
      <input #toggle type="checkbox" [checked]="enabled()"
        (change)="enabled.set(toggle.checked)" />
      Interactive answers
    </label>
    <chat [agent]="agent" [answerUi]="enabled() ? answers : false" />
  `,
})
export class App {
  protected readonly agent = injectAgent();
  protected readonly enabled = signal(true);
  protected readonly answers = answerUi({
    options: {
      workers: 'visible',
      onEvent(event) {
        console.log('Answer UI', event.type, event.elapsedMs);
      },
    },
  });
}
```

Open the browser console and send a message. With the block in view, look for `start`, `first-frame` and `ready`. The number is milliseconds since the attempt began. React Strict Mode in development may start and dispose an extra attempt. [Observe a binding](REFERENCE.md#observe-a-binding) explains the other events and error codes.

Change the price, then clear **Interactive answers**. The controls disappear, the program becomes readable code and the console reports `disposed`. Check the box again. In this session the block can run again from **$60**. A reopened thread may ask you to press **Run**. See [roll back an integration](REFERENCE.md#roll-back-an-integration) for disabling execution across your app.

If Vite reports `504 Outdated Optimize Dep` after adding the import, stop the development server, run `npm run dev -- --force` and reload the page.

### Instructions for the model

For a LangGraph agent, use the [middleware guide](https://github.com/cacheplane/threadplane/blob/main/libs/middleware/README.md) or its [Python equivalent](https://github.com/cacheplane/threadplane/blob/main/packages/threadplane-middleware/README.md). The preview APIs `createAnswerUi()` and `create_answer_ui()` prepare core instructions locally. If an existing plan or server tool selects capabilities, preparation adds just those component instructions. The answering model chooses the format. No extra model request is needed.

Keep the application's own model, tools and routing. Use the prepared instructions on a copy of the current request. Keep the original conversation in the graph. The same answer can stream through the native LangGraph SDK or AG-UI.

If you used `messageInstructions(questions)` or `planMessageInstructions`, [migrate your writer](REFERENCE.md#migrate-per-question-instructions) before upgrading. Question matching, hybrid presentation and subject mapping remain available to contributors for historical comparisons. Agent middleware never falls back to them.

For a fixed prompt, `messageInstructions()` returns one text of about 32,000 characters. To write the same text at build time, run the following command in your web app so that the instructions and engine share a version.

```sh
npx @threadplane/answer-ui instructions --message > instructions.txt
```

`npx @threadplane/answer-ui check-message <file|->` tells you whether an answer compiles and draws. A server can [correct a block that does not](REFERENCE.md#generate-model-instructions) before the reader sees it fail. [Connect a server](REFERENCE.md#connect-a-server) has the LangGraph nodes for JavaScript and Python, and what to check on the server.

### Which blocks run by themselves

A block runs at once in a **new reply**: an assistant message that this page saw arrive. That includes a run the page joins, if it had the question before the answer, so load a thread's history first. In any other message, such as those of a reopened conversation, the block shows "This interactive block has not run yet." and a **Run** button. Chat cannot tell where a stored message came from, so the reader decides. Nothing of the block is compiled or run before that.

Chat remembers both for as long as it keeps the session, and another thread is another session. Under `AgentProvider` in React and after `switchThread` in Angular, a thread that you open again is a new session too, so it asks again, also for blocks that already ran. A finished block whose program already ran in this session, letter for letter, runs again without asking, because a server may give its messages new IDs. A question and its reply that arrive in one update count as stored, so that block waits too. So does one in a reply that started and ended while no chat was mounted. Over AG-UI, keep the ID the client gave the user message: a reply that comes only in a snapshot with another one also waits. A block in a message of the user or a tool never runs.

### Turn blocks off

React takes `<Chat generativeUi={{ answerUi: false }} />` and Angular `<chat [agent]="agent" [answerUi]="false" />`. Blocks are then ordinary code, and a build that splits code downloads nothing of this package.

A build that is one script cannot download anything later, so it carries the compiler and the engine from the start: about 940 kB more with gzip, whether blocks are on or off. To leave them out, turn blocks off and take the registration out of the build as well:

- **React.** Let the bundler replace `@threadplane/answer-ui/react/chat` with a module that holds `export const answerUi = () => ({ render: () => null })`. In Vite that is `resolve.alias`, in esbuild `alias`.
- **Angular.** The CLI always splits. If a second bundler joins its files into one script, name `@threadplane/answer-ui/angular/chat` in `externalDependencies` in `angular.json` and as external in that bundler. A path in `tsconfig.json` does not reach it.

### Settings of your own

`answerUi()` from `@threadplane/answer-ui/react/chat` or `/angular/chat` makes a registration. Every option may be left out. Create it once, outside the component in React, and pass it as `generativeUi.answerUi` or `[answerUi]`:

```tsx
import { answerUi } from '@threadplane/answer-ui/react/chat';

const generativeUi = {
  answerUi: answerUi({ labels: { run: 'Start' } }),
};
```

The options are `components` for [a slider of your own](#your-own-slider), `labels`, `notices`, `syncControls`, `settings` to [remember the controls manually](REFERENCE.md#tell-the-model-where-people-left-the-controls), `options` for the [worker policy](REFERENCE.md#choose-a-worker-policy) and [the engine's files](#load-the-engine), and `accepts`.

**`accepts` replaces the rule above.** Pass it when your app knows better than chat which messages to trust. It gets the message and its answer decides alone: the blocks of an accepted message run at once, also in a reopened conversation, and those of any other are code. Decide by where a message came from, never by its text. For example, add each trusted answer's `message.id` to a set where it arrives, and accept only those.

### Sharing controls on the next turn

Moving a control updates the block locally. Stock Angular and React Chat can share its current setting on the next explicit send, edit or regeneration. This requires a session configured with `answerUiControls: { version: 1, verified: true }` and an application endpoint that consumes the envelope before creating the graph run. Only declare support after verifying that endpoint. Plain connections continue to render blocks locally.

On a supported connection, `syncControls` defaults to true for Answer UI turns. Use `answerUi({ syncControls: false })` to keep controls local. A predicate such as `syncControls: ({ mode }) => mode === 'answer-ui' && consent()` can narrow sharing further. Configure the session's `answerUiControls.mode` callback when your app switches presentation modes. Views sharing a session must agree on the same policy, including the same predicate function.

Chat reports the enabled control kinds of the immediately preceding eligible reply and settings from up to eight recently used blocks, with at most 24 controls per block and an 8 KiB envelope. It shares only numbers, toggles and fixed choices with literal labels. Free-text inputs, private tools, ambiguous labels or options and unfinished replies keep a block out of the snapshot. Edits and regenerations use the history before the question being replaced. The server still needs to validate the source and treat the values as untrusted.

The optional server entry `@threadplane/answer-ui/control-replay` exports `createControlReplay()` for the middleware's `createControlAgent`. The equivalent CLI command `answer-ui replay-controls -` reads a JSON object with `previous` (the assistant message's `id` and original Markdown `content`) and `claim` (the verified block settings) on stdin. It returns JSON readings or `null`. Only use it inside an authorized receiver. Replay checks the revision and recomputes eligible outputs in an isolated guest. It cannot establish consent or thread identity. This adapter supports one completed block with up to four numeric, choice or checkbox controls. The chat transport limits above still apply.

Passing a `settings` store keeps your existing manual behavior. To transfer ownership, remove the submit wrapper's manual read and use `answerUi({ settings, syncControls: true })`, or omit both options. The automatic path uses its own filtered session store. It never forwards the manual store's displayed results or text fields.

### Checking a follow-up

For a follow-up that should retain controls, you can check the generated Markdown locally. Use the readings returned by `createControlReplay()` in an authorized receiver. Choose the expectations in your application or test. The checker makes no model calls and leaves delivery to the caller.

```ts
import { createControlContinuityCheck } from '@threadplane/answer-ui/control-replay';

const check = await createControlContinuityCheck();
const result = check(readings, replyMarkdown, {
  set: [{ label: 'Rows', value: 6 }],
  added: [{ label: 'Proof', allowed: [false, true] }],
  probes: [{ label: 'Rows', value: 8, output: 'Prints' }],
});
```

This example expects Rows to start at six and a new Proof checkbox to start in either state. Use `{ label: 'Proof', value: false }` to require an unchecked box. Every previous control keeps its label, kind, available settings and current value unless you explicitly set a new value. For a replacement, use `retain: ['Rows', 'Stock']` to name the previous controls to keep. Declare every new control in `added`.

The checker reads the initial frame before making edits. Each optional probe starts from that frame and must change the named replayable measurement. Add `expected: 16` to check its exact value after the edit. You can supply up to 16 probes. The result reports `preserved`, `ranges` (including options), `defaults`, `updates` and an overall `pass`. An unsupported answer returns `undefined`. This check requires one block with directly bound controls, fixed ranges and literal choices.

## A block outside chat

A block is an `AnswerUiPart`. In your own message rows `createMessageContent({ answerUi: accepts })` from `@threadplane/content/messages` finds them. There your `accepts` decides which messages have blocks, and your code when they run. Here is one written by hand:

```ts
// part.ts
import type { AnswerUiPart } from '@threadplane/answer-ui/messages';

export const part: AnswerUiPart = {
  type: 'answer-ui',
  key: '0:0',
  index: 0,
  position: 0,
  epoch: 0,
  phase: 'complete',
  source: `function Answer() {
  const [copies, setCopies] = useState(30)
  return (
    <stack>
      <input type="range" label="Copies" min={10} max={100} step={5} value={copies} display={copies + " copies"} onChange={setCopies} />
      <metric label="Printing" value={"$" + copies * 2} />
    </stack>
  )
}`,
};
```

React:

```tsx
// Block.tsx
import { AnswerUiBlock } from '@threadplane/answer-ui/react';
import { part } from './part';

export function Block() {
  return <AnswerUiBlock rowId="message-1" part={part} />;
}
```

Angular:

```ts
// block.ts
import { Component } from '@angular/core';
import { AnswerUiBlockComponent } from '@threadplane/answer-ui/angular';
import { part } from './part';

@Component({
  selector: 'app-block',
  imports: [AnswerUiBlockComponent],
  template: `<tp-answer-ui-block rowId="message-1" [part]="part" />`,
})
export class Block {
  protected readonly part = part;
}
```

Put it on a page as `<Block />`, or in Angular add `Block` to the `imports` of a component and write `<app-block />`.

`part.key` is unique only within one message. `rowId` names the message, so that a component which is handed another message's block starts again.

## Your own renderer

`useAnswerUiPart` and `injectAnswerUiPart` run a block and leave the drawing to you. A frame holds one node for each direct child of the block's outer `<stack>`. **The blocks of a chat message always arrive as `view` nodes**, each with a flat list of items, described under [View items](REFERENCE.md#view-items). These examples draw the slider and the result, and name anything else they do not know.

React:

```tsx
// Quote.tsx
import {
  useAnswerUiPart,
  viewChange,
  type AnswerUiPart,
} from '@threadplane/answer-ui/react';

export function Quote({ rowId, part }: { rowId: string; part: AnswerUiPart }) {
  const { frame, input, error, retry } = useAnswerUiPart(part, { rowId });
  if (part.phase === 'incomplete') return <p>This block did not finish.</p>;
  if (error?.code === 'runtime-unavailable')
    return <p>Part of this page did not load. Reload the page.</p>;
  if (error?.code === 'source-refused') return <p>This block does not work.</p>;
  if (error) return <button onClick={retry}>Try again</button>;
  if (!frame) return <p>Loading…</p>;
  return frame.nodes.map((node, n) =>
    node.type === 'view'
      ? node.items.map((item, i) => {
          const key = `${n}.${i}`;
          if (item.type === 'range')
            return (
              <label key={key}>
                {item.label}: {item.display ?? item.value}{' '}
                <input
                  type="range"
                  min={item.min}
                  max={item.max}
                  step={item.step}
                  disabled={item.disabled}
                  defaultValue={item.value}
                  ref={(field) => {
                    // The answer may have changed or refused the value.
                    if (field) field.value = String(item.value);
                  }}
                  onInput={(event) =>
                    input(n, viewChange(i, event.currentTarget.valueAsNumber))
                  }
                />
              </label>
            );
          if (item.tag === 'metric')
            return (
              <p key={key}>
                {item.label}: <strong>{item.text}</strong>
              </p>
            );
          return <p key={key}>[{item.tag}]</p>;
        })
      : null
  );
}
```

Angular:

<!-- prettier-ignore -->
```ts
// quote.ts
import { Component, input } from '@angular/core';
import {
  injectAnswerUiPart,
  viewChange,
  type AnswerUiPart,
} from '@threadplane/answer-ui/angular';

@Component({
  selector: 'app-quote',
  template: `
    @let error = answer.error();
    @if (part().phase === 'incomplete') {
      <p>This block did not finish.</p>
    } @else if (error?.code === 'runtime-unavailable') {
      <p>Part of this page did not load. Reload the page.</p>
    } @else if (error?.code === 'source-refused') {
      <p>This block does not work.</p>
    } @else if (error) {
      <button type="button" (click)="answer.retry()">Try again</button>
    } @else if (!answer.frame()) {
      <p>Loading…</p>
    } @else {
      @for (node of answer.frame()?.nodes; track $index; let n = $index) {
        @if (node.type === 'view') {
          @for (item of node.items; track $index; let i = $index) {
            @if (item.type === 'range') {
              <label>
                {{ item.label }}: {{ item.display ?? item.value }}
                <!-- On release, show the answer's value again. It may have refused this one. -->
                <input #range type="range" [min]="item.min" [max]="item.max" [step]="item.step"
                  [disabled]="!!item.disabled" [value]="item.value"
                  (input)="change(n, i, range.valueAsNumber)"
                  (change)="range.value = '' + item.value" />
              </label>
            } @else if (item.tag === 'metric') {
              <p>{{ item.label }}: <strong>{{ item.text }}</strong></p>
            } @else {
              <p>[{{ item.tag }}]</p>
            }
          }
        }
      }
    }
  `,
})
export class Quote {
  readonly rowId = input.required<string>();
  readonly part = input.required<AnswerUiPart>();
  protected readonly answer = injectAnswerUiPart(this.part, { rowId: this.rowId });
  protected change(node: number, item: number, value: number) {
    this.answer.input(node, viewChange(item, value));
  }
}
```

Put it on a page with the `part` from above: `<Quote rowId="message-1" part={part} />` in React. In Angular add `Quote` to `imports`, keep `part` in a field and write `<app-quote rowId="message-1" [part]="part" />`.

To keep the ready-made drawing and supply only your own loading and error states, give the same `frame`, `input` and `rejection` to `<AnswerUiView>` or `<tp-answer-ui-view>`.

## Your own slider

`components: { range }` replaces every slider of the ready-made blocks, in chat and outside it. Your component draws the visible label and the value: the block adds neither. Print `display` when there is one, because it is the amount in the answer's own words, such as "$6.40".

React:

```tsx
// Stepper.tsx
import type { RangeControl } from '@threadplane/answer-ui/react/chat';

export function Stepper(control: RangeControl) {
  const { label, value, display, step, min, max, disabled, change } = control;
  return (
    <fieldset disabled={disabled}>
      <legend>{label}</legend>
      <button type="button" disabled={value <= min} onClick={() => change(value - step)}>
        Less
      </button>{' '}
      <output>{display ?? value}</output>{' '}
      <button type="button" disabled={value >= max} onClick={() => change(value + step)}>
        More
      </button>
    </fieldset>
  );
}
```

Angular, a component with one input named `control`:

<!-- prettier-ignore -->
```ts
// stepper.ts
import { Component, input } from '@angular/core';
import type { RangeControl } from '@threadplane/answer-ui/angular/chat';

@Component({
  selector: 'app-stepper',
  template: `
    <fieldset [disabled]="control().disabled">
      <legend>{{ control().label }}</legend>
      <button type="button" [disabled]="control().value <= control().min"
        (click)="control().change(control().value - control().step)">Less</button>&ngsp;
      <output>{{ control().display ?? control().value }}</output>&ngsp;
      <button type="button" [disabled]="control().value >= control().max"
        (click)="control().change(control().value + control().step)">More</button>
    </fieldset>
  `,
})
export class Stepper {
  readonly control = input.required<RangeControl>();
}
```

Give it to the registration, and every chat answer uses it:

```ts
answerUi({ components: { range: Stepper } });
```

Outside chat pass the same object as `components` to `<AnswerUiBlock>`, `<AnswerUiView>` and their Angular counterparts. `change` keeps to the range and the step, and does nothing once the control is gone or disabled.

## Content Security Policy

Tested in Chromium with production builds of the examples above under a sub-path, made with Vite 8 and with Angular CLI 21:

```txt
Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'
```

- `'wasm-unsafe-eval'` lets the sandbox start. Without it every block says it is unavailable. The browser's message then suggests `'unsafe-eval'`, which is **not** needed.
- `worker-src 'self' blob:` lets the page start the worker from text that your bundler carries. Such a worker obeys the policy of the page.
- **Without `blob:`** the page starts the worker from a file of your build instead, so blocks still work in most builds. The browser reports one refused worker for each page. Send the policy with every file then, as most servers do, because that worker obeys the one its own file was served with. Two builds have no such file and need `blob:`: one that puts the whole app into a single script, and an Angular app built with `NG_BUILD_OPTIMIZE_CHUNKS`, which joins the worker with parts of the app. Angular does that only where the option is set.
- `connect-src` is for your own server. Blocks fetch nothing.
- `base-uri 'self'` lets the `<base>` element of an Angular app work. With `'none'` its page can stay blank under a sub-path.
- `style-src` needs one step. The renderer adds a `<style>` element, which a policy without `'unsafe-inline'` blocks, and the blocks then work without any styling.

**React styles.** Write the style sheet to a file when you build, and link it in `index.html`. The attribute tells the renderer not to add its own:

```sh
node --input-type=module -e "import { answerUiStyles } from '@threadplane/answer-ui/react'; console.log(answerUiStyles)" > public/answer.css
```

```html
<link rel="stylesheet" href="/answer.css" data-tp-answer-ui />
```

If your server makes a nonce for each response instead, call `installAnswerUiStyles(document, { nonce })` from `/react` before the first block.

**Angular styles.** Set `ngCspNonce` on your root element, fill it with a new nonce for each response, and add that nonce to `style-src` and `script-src`, as for every Angular app under a strict policy. The blocks use it too, so you need no style sheet:

```html
<app-root ngCspNonce="NONCE_OF_THIS_RESPONSE"></app-root>
```

Math from KaTeX is an exception, in Angular chat with `provideChatMath()` and in React chat with a `math` renderer: KaTeX lays it out with style attributes, which neither a nonce nor a style sheet covers. If your chat shows math, add `style-src-attr 'unsafe-inline'`.

**Harmless reports.** A page with a block reports a refused `eval` twice, once from the runtime and once from the compiler. A schema library tests for it and does without. Nothing looks different.

**Trusted Types.** With `require-trusted-types-for 'script'` and a list of names, add `threadplane-answer-ui` to the list. The package uses that policy only for the address of its own worker:

```txt
trusted-types angular angular#bundler threadplane-answer-ui; require-trusted-types-for 'script'
```

Without a list there is nothing to add. This works in Vite, esbuild and Angular builds. Apps built with webpack, Rspack or Next need more: there the loader of the bundler, or the framework itself, is refused first. The blocks also use a schema library that tests for `eval`, which the browser reports here as a refused `TrustedScript`. Nothing depends on it.

A page that loads more than one copy of the package, such as two separately built apps, also needs `'allow-duplicates'` in the list. Without it the browser refuses the policy of the second copy, and its blocks are unavailable.

## Load the engine

There is nothing to set up. The engine and its worker are ordinary parts of the package, so your bundler carries them, in development and in production, under a sub-path and from another origin. The page loads them with the first block and not before, unless the build is [one script](#turn-blocks-off). Together with the compiler and the renderer that is about 770 kB with gzip.

If your page cannot use what the bundler made, serve the files yourself. Copy them, again after each update of this package:

```sh
npx @threadplane/answer-ui assets public/runtime
```

Then name them in `loadRuntime`. It goes under `options` of the [registration](#settings-of-your-own) and of the ready-made component, and among the options of `useAnswerUi`, `useAnswerUiPart`, `injectAnswerUi` and `injectAnswerUiPart`:

```ts
const loadRuntime = (): Promise<typeof import('@threadplane/answer-ui')> =>
  import(/* @vite-ignore */ new URL('runtime/index.js', document.baseURI).href);
```

A page without a `<base>` element has no `document.baseURI` that points at its root, so give the path itself: with Vite, `new URL(import.meta.env.BASE_URL + 'runtime/index.js', location.origin)`. The command replaces the files of that name and leaves the command line and the compiler out. Keep the paths inside the directory, and serve them from your own origin over HTTPS or loopback, with a JavaScript type.

The package also exports `./worker.js`, `./engine.wasm` and `./quickjs-8m.wasm` for apps that name those files. It does not load the two WebAssembly files itself.

### When a block does not appear

Look in the console first. It names a file that did not load, once for each page, and says why a block does not compile or at which step it stopped, once for each block. The reason can quote the model's text.

| On the page | Cause | What to do |
| --- | --- | --- |
| "Part of this page did not load. Reload the page to use this interactive block." | A download was cut off, or an old page asks for files a new deployment removed. With a `loadRuntime` of your own, the files are not where it looks | Reload. If it stays, the console names the file: check that all of your build is deployed |
| "This interactive block is unavailable." in every answer | The policy forbids WebAssembly or the worker | Check `'wasm-unsafe-eval'`, `worker-src` and the name for [Trusted Types](#content-security-policy) |
| The same in one answer only | The program does not compile, or it fails and Retry is offered | The console says why it does not compile, or at which step it stopped. `npx @threadplane/answer-ui check-message <file>` also runs it up to its first frame. It names the line that does not compile, or the child of the stack at or before which the first run failed |
| "This interactive block has not run yet." under a new answer | The question and the answer arrived in one update, or the server gave the question another ID | Press Run, or send the question before the answer and keep its ID. See [which blocks run by themselves](#which-blocks-run-by-themselves) |
| The program as code | The fence is not at the start of its line, `answerUi` is `false`, your `accepts` returned false for this message, or the code that finds and hosts blocks did not load. Or, in React, a `renderMessage` of your own without an [`answerUi` object](REFERENCE.md#rows-of-your-own) | See the console for a file that did not load |
| No block at all | The model has no instructions for them | See [instructions for the model](#instructions-for-the-model) |

## Theme and accessibility

The renderer follows the same semantic colors, spacing and typography as the website. Answer UI overrides take priority over chat defaults. Standalone pages can supply the shared CSS properties directly. For example, set `--ds-surface`, `--ds-text-primary`, `--ds-accent` and `--ds-accent-contrast` on the surrounding element. Set its `color-scheme` to match. Hanken Grotesk and JetBrains Mono use system fallbacks when the host has not loaded them.

Standalone controls use Threadplane navy on light pages and amber on dark pages. Diagrams use amber marks for contrast with dark text. Inside chat, Answer UI inherits the host typography, borders and corner radius. Override `--tp-answer-ui-font-family`, `--tp-answer-ui-font-mono`, `--tp-answer-ui-border` or `--tp-answer-ui-radius` on an ancestor to adapt the renderer to your design. Fonts come from the host page. The stylesheet makes no font requests.

Set these custom properties on the block or any ancestor: `--tp-answer-ui-ink`, `--tp-answer-ui-paper`, `--tp-answer-ui-signal`, `--tp-answer-ui-on-signal` (text on the accent, such as on a primary button), `--tp-answer-ui-muted` and `--tp-answer-ui-tint`. Each defaults to the matching chat theme token of the page and then to Threadplane's colors. Those follow the page's `color-scheme`, so a page that sets `light dark` but always paints a light background has to set these properties itself. Buttons take the accent of the chat as it is. Charts, sliders and shapes take it too, darker or lighter only as far as they need to stand out from the paper. A paper that lets the page show through counts as very light when the ink is dark, and as very dark when the ink is light. An accent that is black, white, gray or a very dark color would look like text there, so drawings then use Threadplane's amber. Where the chat's text color for its accent would be hard to read, text on the accent is black or white. A color you set with `--tp-answer-ui-signal` is used everywhere as it is. Four more properties are the colors that say what a thing means: `--tp-answer-ui-good`, `--tp-answer-ui-warn`, `--tp-answer-ui-bad` and `--tp-answer-ui-info`. They default to a green, an amber, a red and a blue for a light and for a dark page, each at least 4.5:1 from the paper, and follow no chat token. Text on one of them is black or white, whichever reads there. Browsers without relative colors use the amber for all drawings. In forced colors the renderer uses the system colors. The model cannot name a style, a class or an attribute. The renderer sets a fixed list of them, some from the colors, numbers and text of the block, which it checks first.

Every control is named by its label. Elements are kept from frame to frame, so focus stays on the control the reader is using.

## Trust boundary

Model output runs only inside a QuickJS guest in a worker. The guest has two host functions and no DOM, network, timers, application handlers or render store. The language is a restricted subset of JSX, and unrestricted browser JavaScript is not supported. The host never evaluates model text as JavaScript, HTML or a framework template, and it validates every frame before rendering.

**Programs contain executable guest code.** Only install revisions produced by your own restricted compiler over a trusted channel. Neither the stream reader nor `validateFrame` authenticates the producer. Keep untrusted strings away from application interpreters and host actions. A guest has a 4 MiB heap limit, a 256 KiB stack limit, and limits on the work and the time of each operation. The work limit is the same on every device. The time limit is not: work that a slow device cannot finish in time is stopped there and not on a fast one. An arrow key on a shape to drag may try several places, each with the work of one edit and all within the time of one. These do not cap total page memory or protect pooled neighbors from an engine failure. A clock whose drawing takes the page longer than a frame waits as long again before its next tick. Bound active answers and input rates in your host. Treat model calculations as unverified.
