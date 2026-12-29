import { createMessageCompiler } from '../src/page-compiler';
import {
  createAnswerUi,
  type AnswerUiHandle,
  type Frame,
  type InputValue,
} from '../src/index';
import { renderedControls } from '../src/rendered-controls';
import type { Reply } from './inspection';
import type { AnswerUiRendered } from '../src/settings';

export interface Playback {
  event: (description: string) => void;
  progress: (offset: number) => void;
  show: (frames: Frame[], controls: AnswerUiRendered) => void;
  fail: (message: string) => void;
  finish: () => void;
}

/** Feed only original Markdown to the page compiler, never a program from a recording. */
export function replay(reply: Reply, id: string, ui: Playback) {
  const workers: AnswerUiHandle[] = [];
  const frames: Frame[] = [];
  const { marks, text } = reply;
  let disposed = false;
  let paused = true;
  let changed = false;
  const pending = new Set<number>();
  let timer: number | undefined;
  let offset = 0,
    elapsed = 0,
    mark = 0,
    started = 0;
  function fail(reason: string) {
    if (disposed) return;
    dispose();
    ui.fail(reason);
  }
  const compiler = createMessageCompiler((block, program) => {
    const name = 'Block ' + (block + 1);
    const worker = (workers[block] ??= createAnswerUi({
      onPhase: (phase) => {
        if (!disposed) ui.event(name + ' · ' + phase);
      },
      onError: (error) => fail(name + ' · ' + error.code),
      onInputRejected: (reason) => {
        pending.delete(block);
        ui.event(name + ' · rejected ' + reason.code);
      },
      onFrame(frame) {
        if (disposed) return;
        if (frames[block]?.revision !== frame.revision)
          ui.event(name + ' · frame ' + frame.revision);
        if (pending.delete(block) && frames[block]?.nodes !== frame.nodes) changed = true;
        frames[block] = frame;
        const controls = new Set(frames.flatMap(renderedControls));
        ui.show([...frames], { message: id, controls: [...controls], changed });
      },
    }));
    ui.event(name + ' · compiled revision ' + program.revision);
    worker.install(program);
  });
  function dispose() {
    if (disposed) return;
    disposed = true;
    window.clearTimeout(timer);
    compiler.dispose();
    for (const worker of workers) worker.dispose();
  }
  function send(end: number) {
    if (end <= offset) return;
    compiler.push(text.slice(offset, end));
    offset = end;
    ui.progress(end);
  }
  function tick() {
    if (disposed || paused) return;
    const now = performance.now() - started + elapsed;
    try {
      let end = offset;
      while (mark < marks.length && marks[mark][0] <= now)
        end = marks[mark++][1];
      if (mark < marks.length) {
        send(end);
        timer = window.setTimeout(
          tick,
          Math.min(1000, Math.max(16, marks[mark][0] - now))
        );
        return;
      }
      send(text.length);
      compiler.finish();
      ui.event('Stream complete');
      ui.finish();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to compile this reply.');
    }
  }
  return {
    play() {
      if (!paused || disposed) return;
      paused = false;
      started = performance.now();
      tick();
    },
    pause() {
      if (disposed || paused) return;
      paused = true;
      elapsed += performance.now() - started;
      window.clearTimeout(timer);
    },
    input(block: number, index: number, value: InputValue) {
      if (disposed) return;
      pending.add(block);
      ui.event('Block ' + (block + 1) + ' · input ' + (index + 1));
      workers[block].input(index, value);
    },
    dispose,
  };
}
