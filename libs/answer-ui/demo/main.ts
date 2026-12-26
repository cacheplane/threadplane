import { createFakeAgentSession } from '@threadplane/core/testing';
import type { InputRejection } from '../src/api';
import { startAnswerUi } from '../src/client';
import { createWorkerPool } from '../src/pool';
import type { WasmMode } from '../src/wasm';
import type { Frame, Program } from '../src/protocol';
import { readLive } from '../src/live';

declare const __RECORDINGS__: Record<
  'recipe' | 'retreat' | 'studio',
  { source: string; programs: Program[]; offsets: number[] }
>;
declare const __MODEL__: string;
const params = new URLSearchParams(location.search);
const live = import.meta.env.DEV && params.get('mode') === 'live';
const requested = params.get('example');
const example =
  requested === 'retreat' || requested === 'studio' ? requested : 'recipe';
const { source, programs: recording, offsets } = __RECORDINGS__[example];
const renderer = params.get('renderer') === 'react' ? 'react' : 'angular';
function required<T extends HTMLElement = HTMLElement>(selector: string) {
  const element = document.querySelector<T>(selector);
  if (!element) throw Error('Missing demo element ' + selector);
  return element;
}
required(`a[href="?renderer=${renderer}"]`).setAttribute(
  'aria-current',
  'page'
);
const advance = required<HTMLButtonElement>('#advance');
const status = required('#status');
const revision = required('#revision');
const inspector = required('pre');
const fallback = required('#fallback');
const form = required<HTMLFormElement>('#request');
const prompt = required<HTMLTextAreaElement>('#prompt');
const preset = required<HTMLSelectElement>('#preset');
const prompts = new Map([
  [
    'retreat',
    'Plan a three-day team retreat in USD. Use a People slider (4–24, start 8), Transport dropdown (Rail $40, Coach $24, Carpool $12) and Include lunch toggle (on). Per person, pay the fare once, rooms $90 per day and lunch $16 per day when on. Show the three-day total as a metric, a bar chart of three-day costs by category and a line chart of total cost for trips of 1 to 5 days.',
  ],
  [
    'studio',
    'Estimate poster printing in USD. Use sliders for Copies (10 to 100, start 30) and Designs (1 to 5, start 2), a Paper dropdown (Matte $2, Gloss $3 per copy), and a Rush toggle (off, adds $25 once). Each design costs $15 setup. Copies are total across all designs. Show the total as a metric, a bar chart by expense and a line chart of totals at 10, 30, 50, 70 and 100 copies.',
  ],
  [
    'pasta',
    'Scale a pasta recipe from 2 to 8 people. Start at 3. Each person needs 100 g pasta, 80 g tomatoes and 10 g cheese. Show a table of amounts and total weight.',
  ],
]);
const hold = required<HTMLInputElement>('#hold');
const generate = required<HTMLButtonElement>('#generate');
const metrics = required('#metrics');
const problem = required('#problem');
const hint = required('#hint');
const initialHint = hint.textContent;
for (const id of ['recipe', 'retreat', 'studio']) {
  const link = required<HTMLAnchorElement>('#' + id + '-link');
  link.href = '?renderer=' + renderer + '&example=' + id;
  if (!live && id === example) link.setAttribute('aria-current', 'page');
}
for (const a of document.querySelectorAll<HTMLAnchorElement>('nav a'))
  a.href += '&example=' + example + (live ? '&mode=live' : '');
if (!live && example === 'studio') {
  required('#recorded-heading').hidden = true;
  required('#studio-heading').hidden = false;
  required('#recorded-intro').textContent =
    'Continue the stream, then change Copies. The order total and bars update while the line chart keeps its fixed quantities. Change Paper to update both charts.';
  fallback.textContent =
    'For 30 matte prints and two designs, the order total is $90.';
}
if (!live && example === 'retreat') {
  required('#recorded-heading').hidden = true;
  required('#retreat-heading').hidden = false;
  required('#recorded-intro').textContent =
    'Set the group size, then continue the recorded stream. Try changing transport and lunch as the charts arrive.';
  fallback.textContent =
    'For eight people traveling by rail with lunch, a three-day trip costs $2,864.';
}
if (import.meta.env.DEV) {
  const link = required<HTMLAnchorElement>('#switch');
  link.hidden = false;
  link.href =
    '?renderer=' +
    renderer +
    '&mode=live&example=' +
    (example === 'studio' ? 'studio' : 'retreat');
  if (live) {
    link.setAttribute('aria-current', 'page');
    preset.value = example === 'recipe' ? 'pasta' : example;
    function loadPrompt() {
      prompt.value = prompts.get(preset.value) ?? '';
      for (const a of document.querySelectorAll<HTMLAnchorElement>('nav a')) {
        const target = new URL(a.href);
        target.searchParams.set('example', preset.value);
        a.href = target.href;
      }
    }
    preset.onchange = loadPrompt;
    loadPrompt();
    required('#recorded-heading').hidden = required('#recorded-intro').hidden =
      true;
    required('#live-heading').hidden = form.hidden = metrics.hidden = false;
    required('#model').textContent = __MODEL__;
  }
}
const mode: WasmMode = params.get('wasm') === 'compact' ? 'compact' : 'shared';
const pool =
  params.get('pool') === '2' ? createWorkerPool({ mode }) : undefined;
const target = required('.recipe');
const answerOptions = {
  target,
  mode,
  pool,
  onInputRejected(reason: InputRejection) {
    const conflict =
      reason.code === 'constraint' && reason.conflictIndex !== undefined
        ? current?.nodes[reason.conflictIndex]
        : undefined;
    updates.textContent =
      conflict && 'label' in conflict
        ? 'Change undone. Adjust ' + conflict.label + ' first and try again.'
        : reason.code === 'constraint'
        ? 'That setting does not work with the others, so it was undone.'
        : reason.code === 'clock-stopped'
        ? 'This stopped because its next step cannot be shown.'
        : 'The available choices changed. Please try again.';
    updates.hidden = false;
  },
  onMode(actual: WasmMode) {
    target.dataset.wasm = actual;
  },
};
if (mode === 'compact' || pool) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    'nav a, #modes a[href]'
  )) {
    const destination = new URL(link.href);
    if (mode === 'compact') destination.searchParams.set('wasm', mode);
    if (pool) destination.searchParams.set('pool', '2');
    link.href = destination.href;
  }
}
const buttons = [
  ...document.querySelectorAll<HTMLButtonElement>('.tabs button'),
];
let selected = 0;
let current: Frame | undefined;
let answer: ReturnType<typeof startAnswerUi>;
let release: () => void;
let resumeTimer: ReturnType<typeof setTimeout>;
let liveSource = '';
let programs: Program[] = [];

const picker = required('#programs');
const part = required<HTMLSelectElement>('#part');
const bytes = required('#bytes');
const encoder = new TextEncoder();
let installedBytes = 0;
part.onchange = inspect;

function inspect() {
  if (!current) updates.hidden = true;
  const shown = current?.revision ?? 0;
  const available = live ? programs : recording;
  if (!shown && part.options.length > 1) {
    part.options.length = 1;
    installedBytes = 0;
  }
  while (part.options.length <= shown) {
    const p = available[part.options.length - 1];
    const length = encoder.encode(p.source).length;
    installedBytes += length;
    part.add(
      new Option(
        p.revision + ' · ' + p.kind + ' · ' + length + ' B',
        String(p.revision)
      )
    );
    bytes.textContent = installedBytes.toLocaleString('en-US') + ' B total JS';
  }
  picker.hidden = selected !== 1 || !shown;
  let text = '';
  switch (selected) {
    case 0:
      if (live) text = liveSource || 'Waiting for source…';
      else if (shown) {
        text =
          shown === recording.length
            ? source
            : source.slice(0, offsets[shown - 1]);
      }
      break;
    case 1:
      text =
        available[(Number(part.value) || shown) - 1]?.source ??
        'Waiting for a compiled revision…';
      break;
    case 2:
      text = current
        ? JSON.stringify(current, null, 2)
        : 'Waiting for a frame…';
  }
  if (inspector.textContent !== text) inspector.textContent = text;
}
buttons.forEach(
  (button, index) =>
    (button.onclick = () => {
      selected = index;
      buttons.forEach((b, i) =>
        b.setAttribute('aria-pressed', String(i === selected))
      );
      inspect();
    })
);

const render = await (renderer === 'react'
  ? import('./react')
  : import('./angular')
).then((m) => m.mount((index, value) => answer.input(index, value)));
const updates = required('#updates');
function display(frame: Frame) {
  const before = current;
  if (before && before.revision === frame.revision) {
    const edited = frame.nodes.filter((node, i) => node !== before.nodes[i]);
    const labels = edited.map((node) =>
      'label' in node
        ? node.label
        : node.type === 'chart'
        ? node.title
        : node.type
    );
    updates.textContent =
      edited.length +
      ' of ' +
      frame.nodes.length +
      ' updated' +
      (labels.length ? ' · ' + labels.join(', ') : '');
    updates.hidden = false;
  } else updates.hidden = true;
  current = frame;
  render(frame);
}
function reset() {
  release?.();
  current = undefined;
  inspect();
  render({ revision: 0, nodes: [] });
  const fake = createFakeAgentSession({ commands: ['onCustomEvent'] });
  const stream = fake.stream({
    id: example,
    text:
      example === 'recipe'
        ? 'Scale the original three-roll recipe.'
        : prompts.get(example) ?? '',
  });
  const unsubscribe = fake.session.onCustomEvent?.((event) => {
    if (event.name === 'answer.program') answer.install(event.data);
  });
  if (!unsubscribe) throw Error('Custom events unavailable');
  release = () => {
    clearTimeout(resumeTimer);
    unsubscribe();
    answer?.dispose();
    void fake.session.dispose();
  };
  advance.disabled = true;
  advance.textContent = 'Continue stream';
  status.textContent = 'Starting';
  revision.textContent = '';
  fallback.hidden = true;
  function fail() {
    updates.hidden = true;
    release();
    status.textContent = 'Unavailable';
    fallback.hidden = false;
    render({ revision: 0, nodes: [] });
    advance.textContent = 'Restart';
    advance.disabled = false;
    advance.onclick = reset;
  }
  function publish(index: number) {
    fake.emitCustomEvent('answer.program', recording[index]);
  }
  try {
    answer = startAnswerUi(
      (frame) => {
        const changed = frame.revision !== current?.revision;
        display(frame);
        inspect();
        if (!changed) return;
        revision.textContent = `Revision ${frame.revision} / ${recording.length}`;
        if (frame.revision === recording.length) {
          stream.complete();
          status.textContent = 'Complete';
          advance.disabled = false;
          advance.textContent = 'Restart';
          advance.onclick = reset;
        } else if (frame.revision === 1) {
          status.textContent = 'Paused';
          advance.disabled = false;
          advance.onclick = () => {
            advance.disabled = true;
            status.textContent = 'Streaming';
            publish(1);
          };
        } else {
          resumeTimer = setTimeout(() => publish(frame.revision), 650);
        }
      },
      fail,
      answerOptions
    );
    publish(0);
  } catch {
    fail();
  }
}
function prepareLive() {
  generate.disabled = false;
  advance.hidden = true;
  status.textContent = 'Ready';
  revision.textContent = '';
  generate.textContent = 'Generate';
  form.onsubmit = (event) => {
    event.preventDefault();
    if (prompt.value.trim()) void runLive(prompt.value.trim());
  };
}

function clearLive(message: string | null) {
  current = undefined;
  programs = [];
  liveSource = '';
  inspect();
  render({ revision: 0, nodes: [] });
  problem.hidden = true;
  hint.hidden = false;
  hint.textContent = message;
  metrics.textContent = revision.textContent = '';
}

async function runLive(input: string) {
  release?.();
  clearLive('Waiting for the first control…');
  const controller = new AbortController();
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  let deltas = 0,
    submitted = 0,
    firstFrame: number | undefined,
    completed: number | undefined;
  let paused = hold.checked;
  preset.disabled = hold.disabled = prompt.disabled = true;
  generate.textContent = 'Stop';
  status.textContent = 'Connecting';
  release = () => {
    controller.abort();
    answer?.dispose();
    preset.disabled = prompt.disabled = hold.disabled = false;
  };
  function stop(message?: string) {
    if (controller.signal.aborted) return;
    updates.hidden = true;
    release();
    prepareLive();
    status.textContent = message ? 'Failed' : 'Stopped';
    hint.hidden = true;
    problem.hidden = !message;
    problem.textContent = message ?? '';
    render({ revision: 0, nodes: [] });
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    stop();
  };
  function update() {
    const shown = current?.revision ?? 0;
    const waiting = paused && shown === 1 && programs.length > 1;
    const finished = completed !== undefined && shown === programs.length;
    if (finished) {
      prepareLive();
      preset.disabled = prompt.disabled = hold.disabled = false;
    }
    status.textContent = finished
      ? 'Complete'
      : waiting
      ? 'Rendering paused'
      : completed !== undefined
      ? 'Rendering'
      : 'Streaming';
    advance.hidden = !waiting;
    advance.disabled = !waiting;
    advance.textContent = 'Resume rendering';
    revision.textContent = 'Revision ' + shown + ' / ' + programs.length;
    metrics.textContent = [
      deltas + ' deltas',
      firstFrame !== undefined ? 'First frame ' + firstFrame + ' ms' : '',
      completed !== undefined ? 'Stream ended ' + completed + ' ms' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    inspect();
  }
  function flush() {
    while (
      submitted < programs.length &&
      (!paused || submitted === 0) &&
      !controller.signal.aborted
    ) {
      answer.install(programs[submitted++]);
    }
  }
  advance.onclick = () => {
    paused = false;
    flush();
    update();
  };
  try {
    answer = startAnswerUi(
      (frame) => {
        if (controller.signal.aborted) return;
        firstFrame ??= elapsed();
        hint.hidden = true;
        display(frame);
        update();
      },
      () =>
        stop(
          'The worker could not render this program. Inspect the source or try a simpler calculation.'
        ),
      answerOptions
    );
    const response = await fetch('/api/answer-ui', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: input }),
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      stop(
        response.status === 429
          ? 'Another request is active. Try again when it finishes.'
          : 'The local server rejected the request. Check the prompt and dev server.'
      );
      return;
    }
    await readLive(response.body, (event) => {
      if (controller.signal.aborted) return;
      switch (event.type) {
        case 'delta':
          liveSource += event.text;
          deltas++;
          break;
        case 'program':
          programs.push(event.program);
          flush();
          break;
        case 'done':
          completed = elapsed();
          break;
        case 'error':
          stop(event.message);
          return;
      }
      update();
    });
  } catch {
    stop('The stream was interrupted. Check the local server and try again.');
  }
}

function start() {
  if (live) {
    clearLive(initialHint);
    prepareLive();
  } else reset();
}
start();
window.addEventListener('pagehide', (event) => {
  release?.();
  if (!event.persisted) pool?.dispose();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) start();
});
