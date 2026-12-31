import type {
  Frame,
  Program,
  AnswerUiBindingOptions,
  AnswerUiSnapshot,
  AnswerUiSource,
} from '@threadplane/answer-ui';
import { installEmbeddedTheme } from '@threadplane-internal/embedded-theme';
import {
  roomInterpreter,
  roomWorkflow,
  type RoomState,
} from '@threadplane-internal/answer-ui-demo/room-service';

type Recording = { source: string; steps: { program: Program; end: number }[] };
function element<T extends HTMLElement = HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw Error('Missing ' + id);
  return node as T;
}

// A hold ticks every second. Only announce a change to the quote or receipt.
function announce(region: HTMLElement, message: string) {
  if (region.textContent !== message) region.textContent = message;
}

function roomPanel() {
  const panel = element('inventory');
  const availability = element('availability');
  const receipt = element('receipt');
  const countdown = element('countdown');
  const refresh = element<HTMLButtonElement>('refresh');
  const hold = element<HTMLButtonElement>('hold');
  const useEffect =
    new URLSearchParams(location.search).get('effects') === 'effect';
  element('engine').textContent =
    'Simulated inventory · ' + (useEffect ? 'Effect' : 'Lightweight');
  let workflow: ReturnType<typeof roomWorkflow> | undefined;
  let pending: Promise<void> | undefined;
  let latest: Pick<AnswerUiSnapshot, 'frame' | 'phase'> | undefined;
  function describe(quote: NonNullable<RoomState['value']>) {
    return (
      quote.rooms +
      (quote.rooms === 1 ? ' room for ' : ' rooms for ') +
      quote.people
    );
  }
  function render(state: RoomState) {
    panel.hidden = state.status === 'idle';
    const quote = state.value;
    announce(
      availability,
      quote
        ? (quote.available ? 'Available' : 'Unavailable') +
            ' · ' +
            describe(quote) +
            (quote.available ? '' : ' (4 rooms, up to 4 guests each)')
        : state.status === 'failed'
        ? 'Check failed. Refresh to retry.'
        : 'Checking availability…'
    );
    refresh.disabled = state.status === 'loading';
    hold.hidden = !state.hasCommand;
    hold.disabled = !state.canExecute;
    const held = state.receipt?.quote;
    announce(
      receipt,
      held
        ? 'Holding ' + describe(held)
        : state.command === 'pending'
        ? 'Placing hold…'
        : state.command === 'failed'
        ? 'Hold unconfirmed. Check before retrying.'
        : ''
    );
    countdown.textContent =
      state.secondsLeft === undefined ? '' : state.secondsLeft + 's remaining';
  }
  function reset() {
    latest = undefined;
    pending = undefined;
    workflow?.dispose();
    workflow = undefined;
    panel.hidden = true;
    receipt.textContent = countdown.textContent = '';
    hold.hidden = true;
    hold.onclick = refresh.onclick = null;
  }
  function update(
    frame: AnswerUiSnapshot['frame'],
    phase: AnswerUiSnapshot['phase']
  ) {
    if (phase === 'disposed' || !frame) return reset();
    latest = { frame, phase };
    if (workflow) return workflow.update(frame, phase);
    if (
      pending ||
      !frame.nodes.some(
        (n) => n.type === 'resource' && n.name === 'availability'
      )
    )
      return;
    const loading = roomInterpreter(useEffect)
      .then((engine) => {
        if (pending !== loading || !latest) return;
        workflow = roomWorkflow(engine, render);
        refresh.onclick = () => workflow?.refresh();
        hold.onclick = () => {
          // Don't submit the previous quote while the worker validates a native draft.
          const quote = workflow?.getSnapshot().value;
          const inputs =
            element('answer').querySelectorAll<HTMLInputElement>(
              'input[type=range]'
            );
          if (
            quote &&
            inputs[0]?.valueAsNumber === quote.rooms &&
            inputs[1]?.valueAsNumber === quote.people
          )
            void workflow?.execute();
        };
        workflow.update(latest.frame, latest.phase);
      })
      .catch(() => {
        if (pending !== loading) return;
        panel.hidden = false;
        availability.textContent =
          'Could not load inventory. Restart to retry.';
        refresh.disabled = hold.disabled = true;
      });
    pending = loading;
  }
  return { update, reset };
}

// Replay the same NDJSON boundary a server would send. The framework owns
// the answer, including subscription, edits, failure recovery and teardown.
export function createPlayback() {
  installEmbeddedTheme();
  const rooms = roomPanel();
  const status = element('status');
  const feedback = element('feedback');
  const sample = element<HTMLSelectElement>('sample');
  const play = element<HTMLButtonElement>('play');
  const step = element<HTMLButtonElement>('step');
  const restart = element<HTMLButtonElement>('restart');
  const stop = element<HTMLButtonElement>('stop');
  const timing = element('timing');
  const source = element('source');
  const changes = element('changes');
  const progress = element<HTMLProgressElement>('progress');
  const target = element('answer');
  const controls = element<HTMLFieldSetElement>('controls');

  const options = {
    target,
    workers: 'visible',
    onEvent(event) {
      if (event.type === 'first-frame' && !stopped)
        timing.textContent = `First frame in ${event.elapsedMs} ms`;
      if (event.type === 'disposed' && stopped)
        timing.textContent = 'Runtime released';
    },
  } satisfies AnswerUiBindingOptions;
  const encode = new TextEncoder();
  let recordings: Recording[];
  let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
  let timer: number | undefined;
  let playing = false;
  let stopped = false;
  let sent = 0;
  let current: Recording;
  let previous: Frame | undefined;
  function buttons() {
    const complete = sent === current.steps.length;
    play.textContent = playing ? 'Pause' : 'Play';
    play.disabled = stopped || complete;
    step.disabled = stopped || complete || playing;
    restart.disabled = false;
  }
  function schedule() {
    clearTimeout(timer);
    if (playing) timer = window.setTimeout(next, 750);
  }

  function next() {
    if (!stream || stopped || sent >= current.steps.length) return;
    const program = current.steps[sent++].program;
    stream.enqueue(
      encode.encode(JSON.stringify({ type: 'program', program }) + '\n')
    );
    if (sent === current.steps.length) {
      playing = false;
      stream.enqueue(
        encode.encode(JSON.stringify({ type: 'done', revision: sent }) + '\n')
      );
      stream.close();
      stream = undefined;
    }
    buttons();
    schedule();
  }
  function connect(
    replace: (source: AnswerUiSource | null) => void,
    ready?: () => void
  ) {
    const detach = new AbortController();
    function reset(auto = false) {
      rooms.reset();
      clearTimeout(timer);
      stream = undefined;
      current = recordings[sample.selectedIndex];
      sent = 0;
      stopped = controls.disabled = false;
      stop.disabled = sample.disabled = false;
      timing.textContent = '';
      feedback.textContent = '';
      playing = auto;
      previous = undefined;
      progress.max = current.steps.length;
      progress.value = 0;
      source.textContent = '';
      changes.replaceChildren();
      status.textContent = 'Starting…';
      play.disabled = step.disabled = true;
      replace(
        (signal) =>
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                stream = controller;
                signal.addEventListener(
                  'abort',
                  () => {
                    if (stream === controller) {
                      clearTimeout(timer);
                      stream = undefined;
                    }
                  },
                  { once: true }
                );
                next();
              },
            })
          )
      );
    }
    async function load() {
      const response = await fetch(
        new URL('samples.json', document.baseURI),
        { signal: detach.signal }
      );
      if (!response.ok) throw Error('Missing recordings');
      const samples: Recording[] = await response.json();
      if (detach.signal.aborted) return;
      recordings = samples;
      play.onclick = () => {
        playing = !playing;
        buttons();
        schedule();
      };
      step.onclick = next;
      restart.onclick = () => reset();
      stop.onclick = () => {
        // Leave the received source readable. Binding teardown aborts the
        // reader and disposes the guest, even while a revision is pending.
        stopped = controls.disabled = stop.disabled = sample.disabled = true;
        playing = false;
        clearTimeout(timer);
        stream = undefined;
        rooms.reset();
        previous = undefined;
        changes.replaceChildren();
        status.textContent = 'Answer stopped';
        feedback.textContent = 'Source is still available. Restart to run a fresh copy.';
        buttons();
        replace(null);
        restart.focus();
      };
      sample.onchange = () => reset(true);
      sample.disabled = false;
      reset(true);
      ready?.();
    }
    sample.disabled = true;
    void load().catch(() => {
      if (!detach.signal.aborted) showFailure();
    });
    window.addEventListener(
      'pagehide',
      (event) => {
        if (!event.persisted) {
          rooms.reset();
          clearTimeout(timer);
          replace(null);
        }
      },
      { signal: detach.signal }
    );
    return () => {
      detach.abort();
      rooms.reset();
      clearTimeout(timer);
      stream = undefined;
      play.onclick = step.onclick = restart.onclick = stop.onclick = sample.onchange = null;
    };
  }
  function display({
    frame,
    phase,
    error,
    rejection,
  }: Pick<AnswerUiSnapshot, 'frame' | 'phase' | 'error' | 'rejection'>) {
    if (stopped) return;
    if (error) {
      // Move focus before disabling a focused control causes the browser to
      // drop it. Leave a reader in the source or example picker in place.
      const active = document.activeElement;
      if (
        controls.contains(active) ||
        active === stop ||
        active === play ||
        active === step
      )
        restart.focus();
      rooms.reset();
      clearTimeout(timer);
      playing = false;
      stopped = controls.disabled = stop.disabled = true;
      status.textContent =
        'Answer stopped (' + error.code + '). Restart to retry.';
      feedback.textContent = frame
        ? 'Showing the last response. Controls are paused.'
        : '';
      buttons();
      return;
    }
    rooms.update(frame, phase);
    if (!frame || !current) return;
    if (frame !== previous) {
      if (frame.revision === previous?.revision) feedback.textContent = '';
      if (previous?.revision !== frame.revision) {
        progress.value = frame.revision;
        status.textContent = `Revision ${frame.revision} of ${current.steps.length}`;
        source.textContent = current.source.slice(
          0,
          frame.revision === current.steps.length
            ? undefined
            : current.steps[frame.revision - 1].end
        );
        source.scrollTop = source.scrollHeight;
      }
      changes.replaceChildren();
      frame.nodes.forEach((node, i) => {
        if (previous?.nodes[i] === node) return;
        const label = document.createElement('li');
        label.textContent =
          'label' in node
            ? node.label
            : node.type === 'chart'
            ? node.title
            : node.type;
        changes.append(label);
      });
      previous = frame;
    }
    if (rejection) {
      const conflict =
        rejection.code === 'constraint' && rejection.conflictIndex !== undefined
          ? previous?.nodes[rejection.conflictIndex]
          : undefined;
      feedback.textContent =
        conflict && 'label' in conflict
          ? 'Change undone. Adjust ' + conflict.label + ' first and try again.'
          : 'The available choices changed. Please try again.';
    }
  }
  return { connect, display, options };
}
export function showFailure() {
  element('status').textContent =
    'Unable to load the example. Reload to try again.';
}
