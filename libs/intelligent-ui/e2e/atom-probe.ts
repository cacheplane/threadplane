import { createWorkerPool } from '../src/pool';
import { viewChange, viewPointer, viewKey } from '../src/primitives';
import type { Workload } from './local-workloads';
import type {
  Program,
  Frame,
  Checkpoint,
  Update,
  Clocks,
} from '../src/protocol';

type Reply = {
  ack: {
    clocks: Clocks;
    reply: Frame | Update | { node: Frame['nodes'][number] };
  };
  checkpoint: Checkpoint;
};
type Exercise = {
  count: number;
  programs: Program[];
  example: Workload;
  recording: boolean;
};
declare global {
  interface Window {
    probe: (config: Exercise) => Promise<{
      first: number;
      controlsReady: number;
      startup: number;
      restore: number;
      times: number[];
      keyTimes: number[];
      workers: number;
    }>;
    release: () => void;
  }
}
// These item positions come from the three checked-in OpenAI responses.
// A move and a key must perform the same edit and leave the hint untouched.
async function measureDirect(
  name: 'pad' | 'trim' | 'triangle',
  send: (code: number) => Promise<Reply[]>,
  moves: number[],
  keys: number[]
) {
  const item = name === 'pad' ? 0 : name === 'trim' ? 3 : 4;
  const x = name === 'trim' ? 80 : 160;
  const y = name === 'pad' ? 100 : name === 'trim' ? 60 : 40;
  const step = name === 'pad' ? 20 : 10;
  const vertical = name === 'triangle';
  const point = (delta: number) => ({
    x: x + (vertical ? 0 : delta),
    y: y + (vertical ? delta : 0),
  });
  let marks: Checkpoint[] = [];
  await send(viewPointer(item, 'down', x, y));
  for (const keyboard of [false, true]) {
    for (let turn = 0; turn < 45; turn++) {
      const forward = turn % 2 === 0;
      const next = point(forward ? step : 0);
      const code = keyboard
        ? viewKey(
            item,
            vertical
              ? forward
                ? 'ArrowDown'
                : 'ArrowUp'
              : forward
              ? 'ArrowRight'
              : 'ArrowLeft'
          )
        : viewPointer(item, 'move', next.x, next.y);
      const start = performance.now();
      const replies = await send(code);
      if (turn >= 5) (keyboard ? keys : moves).push(performance.now() - start);
      const expected =
        name === 'triangle'
          ? [
              [40, 280, next.x],
              [160, 160, next.y],
            ]
          : name === 'trim'
          ? [next.x, 240]
          : [next.x, next.y];
      marks = replies.map(({ ack, checkpoint }) => {
        if (
          !('indices' in ack.reply) ||
          ack.reply.indices.join(',') !== '0,1' ||
          JSON.stringify(checkpoint.state) !== JSON.stringify(expected)
        )
          throw Error('Unexpected ' + name + ' state or patch at ' + turn);
        return checkpoint;
      });
    }
    if (!keyboard) await send(viewPointer(item, 'up', x, y));
  }
  return marks;
}

// Bundled for an empty Chromium page. Use the same pool scheduler and
// checkpoint envelope as the playground, with deterministic clock input.
window.probe = async ({ count, programs, example, recording }) => {
  const watch =
    example === 'stopwatch' || example === 'bounce' || example === 'rhythm';
  const pool = createWorkerPool({ mode: 'compact', size: 2, idleMs: 60000 });
  window.release = () => pool.dispose();
  function lease() {
    let resolve: (r: Reply) => void, reject: (e: Error) => void;
    const port = pool.acquire({
      onMode: (mode) => {
        if (mode !== 'compact') reject(Error('Wrong Wasm build'));
      },
      reply: (data) =>
        data ? resolve(data as Reply) : reject(Error('Invalid guest response')),
      fail: (code) => reject(Error(code)),
    });
    return {
      close: port.terminate,
      send: (request: object) =>
        new Promise<Reply>((ok, fail) => {
          resolve = ok;
          reject = fail;
          port.postMessage(request);
        }),
    };
  }
  const start = performance.now();
  let sessions = Array.from({ length: count }, lease);
  const all = (request: object) =>
    Promise.all(sessions.map((s) => s.send(request)));
  await all({ type: 'install', program: programs[0] });
  const first = performance.now() - start;
  const mixed = example === 'controls';
  let controlsReady = 0;
  if (example === 'quote' || mixed) {
    const edits = await all({
      type: 'input',
      revision: 1,
      index: 0,
      value: 40,
    });
    if (edits.some((r) => r.checkpoint.state[0] !== 40))
      throw Error('Early edit lost');
  }
  for (const program of programs.slice(1)) {
    const replies = await all({ type: 'install', program });
    if (mixed && program.revision <= 3) {
      const index = program.revision - 1;
      const edited = await all({
        type: 'input',
        revision: program.revision,
        index,
        value: 1,
      });
      if (
        edited.some(
          (r) => r.checkpoint.state[index] !== (index === 1 ? 'Gloss' : true)
        )
      )
        throw Error('Control edit lost');
      if (index === 2) controlsReady = performance.now() - start;
    }
    if (
      (example === 'quote' && program.revision === 3) ||
      (mixed && program.revision === 4)
    ) {
      for (const r of replies) {
        const reply = r.ack.reply;
        if (
          !('node' in reply) ||
          reply.node.type !== 'metric' ||
          reply.node.value !== (mixed ? '$178' : '$120')
        )
          throw Error('Wrong total after the handoff');
      }
    }
  }
  const startup = performance.now() - start;
  const revision = programs.length;
  const edit = {
    type: 'input',
    revision,
    index: example === 'rhythm' ? 1 : 0,
    value: example === 'bounce' || example === 'rhythm' ? 2 : 1,
  };
  const clocks = watch ? (await all(edit)).map((r) => r.ack.clocks[0].id) : [];
  const times: number[] = [];
  const keyTimes: number[] = [];
  let marks: Checkpoint[] = [];
  const expected = [40, 1, 1];
  if (example === 'pad' || example === 'trim' || example === 'triangle') {
    marks = await measureDirect(
      example,
      (value) => all({ ...edit, value }),
      times,
      keyTimes
    );
  } else
    for (let turn = 0; turn < 45; turn++) {
      // The first 20 measured moves skip both formulas, the next 20 use both.
      if (example === 'projection' && turn === 25)
        await all({ ...edit, index: 1 });
      const index = turn % 3;
      if (mixed) expected[index] = index === 0 ? turn + 1 : 1 - expected[index];
      // Press IDs are one-based indices in the compiled primitive list.
      // The curve's Level is item 1 of child 1. Span and Drop occupy
      // items 2 and 3 under box > grid in the recorded Kite controls.
      const input =
        example === 'curve'
          ? { ...edit, index: 1, value: viewChange(1, turn + 1) }
          : example === 'kite'
          ? { ...edit, value: viewChange(2 + (turn % 2), 50 + turn) }
          : example === 'stepper'
          ? { ...edit, value: turn % 2 ? 2 : 4 }
          : example === 'bars'
          ? { ...edit, value: (recording ? 2 : 3) + (turn % 5) }
          : mixed
          ? { ...edit, index, value: expected[index] }
          : example === 'projection' ||
            example === 'samples' ||
            example === 'quote'
          ? { ...edit, value: turn + 1 }
          : edit;
      const t = performance.now();
      const responses = watch
        ? await Promise.all(
            sessions.map((s, i) =>
              s.send({ type: 'tick', revision, id: clocks[i] })
            )
          )
        : await all(input);
      if (turn >= 5) times.push(performance.now() - t);
      marks = responses.map((r) => {
        const patch = r.ack.reply as Update;
        const indices = patch.indices.join(',');
        const state = r.checkpoint.state;
        const valid =
          example === 'curve'
            ? indices === '0,1,2' &&
              Array.isArray(state[0]) &&
              state[0][2] === turn + 1 &&
              state[1] === 2 &&
              state[2] === true
            : example === 'kite'
            ? indices === '0,1,2' &&
              state[0] === 50 + turn - (turn % 2) &&
              state[1] === (turn === 0 ? 100 : 50 + turn - (1 - (turn % 2))) &&
              state[2] === true
            : example === 'rhythm'
            ? indices === '2,3' &&
              state[1] === true &&
              state[2] === (turn + 1) % 8
            : example === 'stepper'
            ? indices === (recording ? '0,1' : '0,2') &&
              state[0] === (turn % 2 ? 3 : 4)
            : example === 'bars'
            ? indices === '0,1' && state[0] === turn % 5
            : example === 'bounce'
            ? indices === '1,2' && state[0] === true && state[1] === turn + 1
            : mixed
            ? indices === index + ',3,4' &&
              state[0] === expected[0] &&
              state[1] === (expected[1] ? 'Gloss' : 'Matte') &&
              state[2] === !!expected[2] &&
              patch.nodes[1].type === 'metric' &&
              patch.nodes[1].value ===
                '$' + (expected[0] * (3 + expected[1]) + 18 * expected[2])
            : example === 'quote'
            ? indices === '0,2,3' && state[0] === turn + 1 && state[1] === 0
            : example === 'projection'
            ? indices === (turn < 25 ? '0' : '0,2,3') && state[0] === turn + 1
            : example === 'score'
            ? indices === (turn === 0 ? '2,3,4,5,6' : turn < 8 ? '2,6' : '2') &&
              Array.isArray(state[0]) &&
              state[0].length === turn + 1
            : example === 'samples'
            ? indices === '0,3' && state[0] === turn + 1
            : indices === (watch ? '1' : '2,3') &&
              state[1] === (turn + 1) * (watch ? 1 : 10);
        if (!valid)
          throw Error(
            `Wrong component patch or state at turn ${turn} [${indices}] ${JSON.stringify(
              state
            ).slice(0, 100)}`
          );
        return r.checkpoint;
      });
    }
  for (const s of sessions) s.close();
  // Let close drain before timing a fresh lease on the warm worker.
  await new Promise((r) => setTimeout(r, 100));
  const t = performance.now();
  sessions = Array.from({ length: count }, lease);
  const replay = await Promise.all(
    sessions.map((s, i) =>
      s.send({ type: 'restore', checkpoint: marks[i], programs })
    )
  );
  const restore = performance.now() - t;
  for (const [i, r] of replay.entries()) {
    if (
      JSON.stringify(r.checkpoint) !== JSON.stringify(marks[i]) ||
      r.ack.clocks.length !== Number(watch) ||
      !('nodes' in r.ack.reply) ||
      r.ack.reply.nodes.length !== revision
    )
      throw Error('Replay diverged');
  }
  return {
    first,
    controlsReady,
    startup,
    restore,
    times,
    keyTimes,
    workers: pool.size,
  };
};
