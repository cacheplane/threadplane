import { test, expect } from 'vitest';
import { compileAnswerUi, createCompiler, type Program } from './compiler-api';
import { createRuntime } from './runtime';
import { viewPointer, viewKey } from './primitives';
import { acceptsInput, validateFrame, type Frame } from './protocol';
import { createFrameDelivery } from './delivery';

const source = `:::jsx
function Answer() {
 const [x,setX]=useState(0)
 const [y,setY]=useState(0)
 const [phase,setPhase]=useState("idle")
 function move(a,b,p){setX(a);setY(b);setPhase(p)}
 return <stack>
   <svg width={4096} height={4096} label="Canvas">
     <circle label="Handle" cx={x} cy={y} r={10} onPointer={move} onKey={k=>setX(k==="ArrowLeft"?x-1:0)} />
   </svg>
   <text>{phase}</text>
   <text>Fixed</text>
 </stack>
}
:::`;
test('pointer and keyboard callbacks work before stream completion and after checkpoint replay', async () => {
  const revisions: Program[] = [];
  const compiler = createCompiler((p) => revisions.push(p));
  const split = source.indexOf('   <text>');
  compiler.push(source.slice(0, split));
  expect(revisions).toHaveLength(1);
  const engine = await createRuntime(),
    a = engine.open(),
    b = engine.open();
  try {
    const first = a.install(revisions[0]);
    expect(acceptsInput(first.nodes[0], 2)).toBe(false);
    expect(acceptsInput(first.nodes[0], viewPointer(0, 'down', 2, 3))).toBe(
      false
    );
    a.input(1, 0, viewPointer(1, 'down', 0, 0));
    for (const phase of ['move', 'up', 'cancel'] as const) {
      a.input(1, 0, viewPointer(1, phase, 4096, 4096));
      expect(a.checkpoint().state).toEqual([4096, 4096, phase]);
    }
    b.restore(a.checkpoint(), revisions);
    compiler.push(source.slice(split));
    compiler.finish();
    b.install(revisions[1]);
    b.install(revisions[2]);
    expect(b.inputMessage(3, 0, viewKey(1, 'ArrowLeft'))).toMatchObject({
      indices: [0],
    });
    expect(b.checkpoint().state).toEqual([4095, 4096, 'cancel']);
    expect(b.inputMessage(3, 0, viewPointer(1, 'down', 31, 29))).toMatchObject({
      indices: [0, 1],
    });
    expect(b.trace()?.evaluated).toEqual([0, 1]);
  } finally {
    a.dispose();
    b.dispose();
  }
});
function frame(label = 'Pad'): Frame {
  return validateFrame({
    revision: 1,
    nodes: [
      {
        type: 'view',
        items: [
          {
            tag: 'svg',
            depth: 0,
            width: 320,
            height: 200,
            label,
            pointer: true,
            keyboard: true,
          },
        ],
      },
    ],
  });
}
test('coalesce adjacent moves only, preserve event boundaries and reject stale targets', () => {
  const d = createFrameDelivery(() => undefined);
  d.publish(frame());
  const move = (x: number) => viewPointer(0, 'move', x, 19);
  const key = viewKey(0, 'ArrowUp');
  const down = viewPointer(0, 'down', 0, 0),
    up = viewPointer(0, 'up', 80, 50);
  for (const code of [down, move(1), move(2), key, move(3), move(4), up])
    expect(d.enqueue(0, code)).toBe(true);
  expect(Array.from({ length: 5 }, () => d.take()?.[1])).toEqual([
    down,
    move(2),
    key,
    move(4),
    up,
  ]);
  d.enqueue(0, move(6));
  d.retry([0, move(5)]);
  expect(d.take()).toEqual([0, move(6)]);
  d.enqueue(0, down);
  d.reconcile(frame('Other'), true);
  expect(d.take()).toBeUndefined();
});
test('reject unbounded coordinates, unrelated keys and unsupported targets', () => {
  const view = frame().nodes[0];
  for (const code of [
    0,
    1,
    Number.MAX_SAFE_INTEGER,
    viewPointer(0, 'move', 321, 10),
    viewPointer(0, 'down', 2, 201),
    viewKey(3, 'Home'),
  ])
    expect(acceptsInput(view, code)).toBe(false);
  for (const x of [NaN, 0.5, -1, 4097])
    expect(() => viewPointer(0, 'move', x, 0)).toThrow();
  for (const key of ['q', 'Tab', 'Control', 'F1'])
    expect(() => viewKey(0, key)).toThrow();
  expect(() =>
    compileAnswerUi(source.replace('<text>Fixed', '<text onPointer={move}>Fixed'))
  ).toThrow();
  expect(() =>
    validateFrame({
      revision: 1,
      nodes: [
        {
          type: 'view',
          items: [{ tag: 'text', depth: 0, text: 'Hi', pointer: true }],
        },
      ],
    })
  ).toThrow();
});
