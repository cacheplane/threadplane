import assert from 'node:assert/strict';
import { createRuntime } from '../src/runtime';
import { compile, scenario, stats, workloads, type Mode } from './workloads';

const engine = await createRuntime();

function measure(mode: Mode, count: number) {
  const source = scenario(count);
  const session = engine.open();
  try {
    const start = performance.now();
    const programs = compile(source, mode);
    const compiled = performance.now();
    for (const p of programs) session.install(p);
    const installed = performance.now();
    const timings: number[] = [];
    let bytes = 0,
      nodeCount = 0;
    for (let i = -19; i <= 100; i++) {
      const value = i > 0 ? i : 100 + i;
      const before = performance.now();
      const message = session.inputMessage(32, 0, value);
      if ('type' in message) throw Error('Unexpected rejection');
      const elapsed = performance.now() - before;
      if (i <= 0) continue;
      timings.push(elapsed);
      bytes += Buffer.byteLength(JSON.stringify(message));
      const indices =
        'indices' in message ? message.indices : message.nodes.map((_, j) => j);
      nodeCount = message.nodes.length;
      assert.equal(nodeCount, mode === 'live' ? 1 + count : 32);
      assert.equal(indices.length, nodeCount);
      // Verify the emitted values outside the timed section.
      for (const [j, node] of message.nodes.entries()) {
        const index = indices[j] - 4;
        if (index < 0) continue;
        assert.equal(node.type, 'chart');
        assert.equal(node.points.length, 24);
        const total = (index < count ? value : 10) * 5 + 2;
        for (const [k, point] of node.points.entries())
          assert.equal(point[1], total * (k + 1) + index);
      }
    }
    return {
      mode,
      count,
      nodeCount,
      replyBytes: Math.round(bytes / timings.length),
      guestBytes: session.memoryUsage(),
      programBytes: programs.reduce(
        (sum, p) => sum + Buffer.byteLength(p.source),
        0
      ),
      compileMs: +(compiled - start).toFixed(1),
      installMs: +(installed - compiled).toFixed(1),
      timings,
    };
  } finally {
    session.dispose();
  }
}

console.log('Wasm buffer bytes', engine.wasmBytes());
const results: ReturnType<typeof measure>[] = [];
for (const count of workloads) {
  for (let i = 0; i < 4; i++) {
    const order: Mode[] =
      i % 2 === 0 ? ['live-all', 'live'] : ['live', 'live-all'];
    for (const mode of order) results.push(measure(mode, count));
  }
}
const rows = workloads.flatMap((count) =>
  ['live-all', 'live'].map((mode) => {
    const runs = results.filter((r) => r.count === count && r.mode === mode);
    const { nodeCount, replyBytes, guestBytes, programBytes } = runs[0];
    return {
      mode,
      count,
      nodeCount,
      replyBytes,
      guestBytes,
      programBytes,
      ...stats(runs.flatMap((r) => r.timings)),
    };
  })
);
console.table(rows);
const full = measure('live-full', 28);
const dense = results.find((r) => r.mode === 'live' && r.count === 28);
assert.ok(dense && dense.programBytes < full.programBytes / 5);
console.table(
  [full, dense].map(({ mode, programBytes, compileMs, installMs }) => ({
    mode,
    programBytes,
    compileMs,
    installMs,
  }))
);
