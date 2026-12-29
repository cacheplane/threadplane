import { createMessageCompiler } from '../src/page-compiler';
import {
  createAnswerUi,
  type Frame,
  type InputValue,
} from '../src/index';
import { createSettingsReporter } from '../src/view/settings-report';
import type { Reply } from './inspection';
import { createAnswerUiSettings, type AnswerUiRendered } from '../src/settings';

export interface Playback {
  event: (description: string) => void;
  progress: (offset: number) => void;
  show: (frames: (Frame | undefined)[]) => void;
  snapshot: (controls: AnswerUiRendered) => void;
  fail: (message: string) => void;
  finish: () => void;
}

/** Feed only original Markdown to the page compiler, never a program from a recording. */
export function replay(reply: Reply, id: string, ui: Playback) {
  const settings = createAnswerUiSettings();
  const turn = { messages: [{ role: 'assistant', id }] };
  const blocks: ReturnType<typeof startBlock>[] = [];
  const frames: (Frame | undefined)[] = [];
  const { marks, text } = reply;
  let disposed = false;
  let paused = true;
  let ready = false;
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
  function snapshot() {
    if (disposed || !ready || !blocks.length) return;
    ui.snapshot(settings.rendered?.(turn) ?? { message: id, controls: [], changed: false });
  }
  function startBlock(block: number) {
    const name = 'Block ' + (block + 1);
    const reporter = createSettingsReporter(() => settings, () => ({ message: id, block }));
    const worker = createAnswerUi({
      onPhase: (phase) => {
        if (!disposed) ui.event(name + ' · ' + phase);
      },
      onError: (error) => fail(name + ' · ' + error.code),
      onInputRejected: (reason) => {
        if (disposed) return;
        reporter.frame(frames[block] ?? null, true, reason);
        ui.event(name + ' · rejected ' + reason.code);
      },
      onFrame(frame) {
        if (disposed) return;
        if (frames[block]?.revision !== frame.revision) {
          ui.event(name + ' · frame ' + frame.revision);
          // Streaming revisions can change the display independently of an edit.
          reporter.frame(frame, false);
        }
        reporter.frame(frame);
        frames[block] = frame;
        // A later block may paint first. Preserve its index for subsequent input.
        ui.show(frames.slice());
        // Delivery can reject the edit immediately after the restoring frame.
        if (ready) queueMicrotask(snapshot);
      },
    });
    return { name, worker, reporter };
  }
  const compiler = createMessageCompiler((block, program) => {
    const current = (blocks[block] ??= startBlock(block));
    ui.event(current.name + ' · compiled revision ' + program.revision);
    current.worker.install(program);
  });
  function dispose() {
    if (disposed) return;
    disposed = true;
    window.clearTimeout(timer);
    compiler.dispose();
    blocks.forEach(({ worker, reporter }) => {
      reporter.release();
      worker.dispose();
    });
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
      const programs = compiler.finish();
      ui.event('Stream complete');
      ui.finish();
      // A preview may paint before the complete Markdown has been validated.
      // Only the final delivered revision of every block can inform a follow-up.
      if (blocks.length) {
        const final = programs.map((revisions, index) => {
          const revision = revisions.at(-1);
          if (!revision || !blocks[index]) throw Error('Missing final block revision.');
          return blocks[index].worker.whenFrame(revision.revision);
        });
        void Promise.all(final).then(() => {
          if (disposed) return;
          ready = true;
          snapshot();
        }, () => fail('Unable to deliver a final frame.'));
      }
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
      const current = blocks[block];
      if (disposed || !current) return;
      current.reporter.used();
      ui.event('Block ' + (block + 1) + ' · input ' + (index + 1));
      current.worker.input(index, value);
    },
    dispose,
  };
}
