import { createCompiler } from '../src/compiler';
import { mergeUpdate, rejection, update, type Frame, type Program, type Update } from '../src/protocol';
import { viewChange, viewKey, viewPointer } from '../src/primitives';
import type { createRuntime } from '../src/runtime';

type Engine = Awaited<ReturnType<typeof createRuntime>>;
type Sample = { deltas: string[]; completed: boolean; expanded: boolean };
type Probe = { name: string; index: number; code: number };
function probes(frame: Frame, boundaries: boolean) {
  const tests: Probe[] = [];
  frame.nodes.forEach((node, index) => {
    if (node.type !== 'view') return;
    let width = 0,
      height = 0;
    node.items.forEach((p, i) => {
      if (p.disabled) return;
      if (p.tag === 'svg') {
        width = p.width ?? 0;
        height = p.height ?? 0;
      }
      const add = (code: number) =>
        tests.push({ name: p.label ?? p.text ?? p.tag, index, code });
      if (p.press) add(i + 1);
      if (p.type === 'checkbox') add(viewChange(i, !p.checked));
      if (p.tag === 'select' && p.options && p.options.length > 1)
        add(viewChange(i, ((p.value ?? 0) + 1) % p.options.length));
      if (
        (p.type === 'range' || p.type === 'number') &&
        p.min !== undefined &&
        p.max !== undefined &&
        p.value !== undefined
      ) {
        const step = p.step ?? 1;
        const v = p.value + step <= p.max ? p.value + step : p.value - step;
        if (v >= p.min) add(viewChange(i, v));
        if (boundaries) {
          const last = p.max - ((p.max - p.min) % step);
          for (const edge of new Set([p.min, last]))
            if (edge !== p.value && edge !== v) add(viewChange(i, edge));
        }
      }
      if (p.keyboard) add(viewKey(i, 'ArrowRight'));
      if (p.pointer)
        add(
          viewPointer(
            i,
            'down',
            Math.floor(width * 0.7),
            Math.floor(height * 0.55)
          )
        );
    });
  });
  return tests.slice(0, boundaries ? 48 : 16);
}

function diagnostic(error: unknown, stage: string, line: number) {
  const message = error instanceof Error ? error.message : 'Invalid response';
  const hint =
    stage === 'compile'
      ? 'Use only listed syntax and props. Bind both state and setter. Use literal arrays with map if needed.'
      : 'Buttons need visible child text. Every interactive shape needs a label. Each view and each point list allow at most 128 items. Use only valid paint tokens.';
  return (
    stage +
    (stage === 'compile' ? ' detected near source line ' : ' at revision ') +
    line +
    ': ' +
    message.slice(0, 420) +
    ' ' +
    hint
  );
}

// Consume the recorded provider chunks as delivered. Never evaluate JSX on the host.
export function measure(
  engine: Engine,
  sample: Sample,
  expanded = sample.expanded,
  boundaries = false
) {
  if (!sample.completed)
    return { failure: 'provider', diagnostic: 'Incomplete stream' };
  const programs: Program[] = [];
  const guest = engine.open();
  let stage = 'compile',
    line = 0;
  const compiler = createCompiler(
    (p) => programs.push(p),
    'live',
    expanded ? 'expanded' : 'original'
  );
  let initial: Frame | undefined;
  const changes: { name: string; frame: Frame }[] = [];
  let tested = 0;
  try {
    for (const chunk of [':::jsx\n', ...sample.deltas, '\n:::\n']) {
      compiler.push(chunk);
      line += chunk.split('\n').length - 1;
    }
    compiler.finish();
    stage = 'install';
    for (const p of programs) {
      line = p.revision;
      initial = guest.install(p);
    }
    if (!initial) throw Error('No frame');
    const checkpoint = guest.checkpoint();
    const before = JSON.stringify(initial.nodes);
    stage = 'interaction';
    for (const test of probes(initial, boundaries)) {
      const instance = engine.open();
      try {
        instance.restore(checkpoint, programs);
        // The guest survives an edit it cannot draw. The answer still has one.
        const reply = instance.inputMessage(initial.revision, test.index, test.code);
        if (rejection.safeParse(reply).success)
          throw Error('The edit of ' + test.name + ' was undone');
        const frame = mergeUpdate(initial, reply as Update);
        tested++;
        if (JSON.stringify(frame.nodes) !== before)
          changes.push({ name: test.name, frame });
      } finally {
        instance.dispose();
      }
    }
    for (const clock of guest.clocks()) {
      let frame = initial;
      for (
        let t = 0;
        t < 5 && guest.clocks().some((c) => c.id === clock.id);
        t++
      ) {
        const patch = guest.tick(initial.revision, clock.id);
        frame = mergeUpdate(frame, update.parse(patch));
        tested++;
      }
      if (JSON.stringify(frame.nodes) !== before)
        changes.push({ name: 'clock', frame });
    }
    return { failure: null, initial, tested, changes };
  } catch (error) {
    return {
      failure: stage,
      interrupted:
        error instanceof Error &&
        /QuickJS (work limit|deadline) exceeded/.test(error.message),
      diagnostic: diagnostic(error, stage, line),
      initial,
      tested,
      changes,
    };
  } finally {
    guest.dispose();
  }
}
