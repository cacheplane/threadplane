import { afterEach, beforeAll, expect, test } from 'vitest';
import { createCompiler } from './compiler';
import { createRuntime } from './runtime';
import type { Program } from './protocol';

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const real = performance.now;
afterEach(() => {
  performance.now = real;
});
function compile(work: string) {
  const result: Program[] = [];
  const compiler = createCompiler((program) => result.push(program));
  compiler.push(
    [
      ':::logic',
      `const [n, setN] = useState((()=>{${work}return 3})())`,
      ':::',
      '<stack>',
      '<slider label="Servings" min={1} max={12} value={n} onChange={v => setN(v)} />',
      '</stack>',
    ].join('\n')
  );
  compiler.finish();
  return result[0];
}
// Blocks the thread and uses no processor time, like a process that the
// operating system set aside on a busy machine.
function stall(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

test('a test run does not charge a guest for time its process was set aside', () => {
  // Short work, far inside the deadline, that still reaches the interrupt check.
  const program = compile('for(let i=0;i<300000;i++){}');
  let reads = 0;
  let stalled = 0;
  performance.now = function () {
    // The first read sets the deadline. Stall once, at the first check after it.
    if (reads++ === 1) {
      stall(400);
      stalled++;
    }
    return real.call(performance);
  };
  const answer = engine.open();
  try {
    expect(answer.install(program).nodes[0]).toMatchObject({ value: 3 });
  } finally {
    answer.dispose();
  }
  // The guest was checked during the stall. Otherwise this proves nothing.
  expect(stalled).toBe(1);
});

test('work that uses the processor past the deadline is still interrupted', () => {
  const answer = engine.open();
  try {
    expect(() =>
      answer.install(compile('for(let i=0;i<100000000;i++){}'))
    ).toThrow('QuickJS deadline exceeded');
  } finally {
    answer.dispose();
  }
});
