import { expect, test } from 'vitest';
import { compileEvents, type ModelEvent } from '../server/stream';
import { readLive, type LiveEvent } from './live';
import { createRuntime } from './runtime';

const first =
  ':::logic\nconst [n, setN] = useState(3)\n:::\n<stack>\n<slider label="People" min={1} max={9} value={n} onChange={setN} />\n';
const rest = '<table rows={[["Cost", "€" + (n*2).toFixed(2)]]} />\n</stack>';
const delta = (text: string) => ({
  type: 'response.output_text.delta',
  delta: text,
});
const done = { type: 'response.completed' };
test('a bad JSX child stops compilation but preserves the full draft and first diagnostic', async () => {
  const sent: LiveEvent[] = [];
  const file = [
    'function Answer(){return <stack>\n<text>First</text>\n',
    '<button onPress={()=>1}/>\n',
    '<text>Last</text>\n</stack>}',
  ];
  async function* stream() {
    for (const part of file) yield delta(part);
    yield done;
  }
  await expect(
    compileEvents(stream(), (e) => sent.push(e), true)
  ).rejects.toThrow(/visible.*line 3/);
  expect(sent.filter((e) => e.type === 'program')).toHaveLength(1);
  expect(
    sent.flatMap((e) => (e.type === 'delta' ? [e.text] : [])).join('')
  ).toContain(file.join(''));
});
test('the server frames raw JSX and requires a complete response and a complete function', async () => {
  const code = 'function Answer() { return <stack>\n<text>Hello</text>\n';
  const sent: LiveEvent[] = [];
  async function* stream(tail: string, complete: boolean) {
    yield delta(code);
    expect(sent.at(-1)?.type).toBe('program');
    yield delta(tail);
    if (complete) yield done;
  }
  const run = (tail: string, complete: boolean) =>
    compileEvents(stream(tail, complete), (e) => sent.push(e), true);
  await run('</stack>}', true);
  expect(
    sent.flatMap((e) => (e.type === 'delta' ? [e.text] : [])).join('')
  ).toBe(':::jsx\n' + code + '</stack>}\n:::\n');
  expect(sent.at(-1)).toEqual({ type: 'done', revision: 1 });
  // The closers after the outer stack may be missing, and the stack may not.
  await run('</stack>', true);
  expect(sent.at(-1)).toEqual({ type: 'done', revision: 1 });
  await expect(run('<text>More</text>', true)).rejects.toThrow(/incomplete UI/);
  await expect(run('</stack>}', false)).rejects.toThrow(/disconnected/);
});
test('a hook stream ends at the first closing stack even if a second marker shares the delta', async () => {
  const source =
    ':::hooks\nconst [n, setN] = useState(0)\n:::\n<stack>\n<button label="Add" onPress={() => setN(n+1)} />\n</stack>';
  const events = await collect([
    delta(source.slice(0, -3)),
    delta('ck>:::hooks\n'),
    done,
  ]);
  expect(
    events.flatMap((e) => (e.type === 'delta' ? [e.text] : [])).join('')
  ).toBe(source);
  expect(events.at(-1)).toEqual({ type: 'done', revision: 1 });
});
async function collect(parts: ModelEvent[]) {
  const events: LiveEvent[] = [];
  await compileEvents(
    (async function* () {
      yield* parts;
    })(),
    (e) => events.push(e)
  );
  return events;
}

test('the first usable live revision arrives before the provider completes', async () => {
  const r = (await createRuntime()).open();
  const events: LiveEvent[] = [];
  async function* stream() {
    yield { type: 'response.created' };
    yield delta(first.slice(0, -4));
    expect(events.map((e) => e.type)).toEqual(['delta']);
    yield delta(first.slice(-4));
    expect(events.at(-1)?.type).toBe('program');
    r.input(1, 0, 7);
    yield delta(rest);
    yield { type: 'response.output_text.done' };
    expect(events.at(-1)?.type).toBe('program');
    yield done;
  }
  try {
    await compileEvents(stream(), (e) => {
      events.push(e);
      if (e.type === 'program') {
        const frame = r.install(e.program);
        if (frame.revision === 2)
          expect(frame.nodes[1]).toMatchObject({ rows: [['Cost', '€14.00']] });
      }
    });
    expect(events.at(-1)).toEqual({ type: 'done', revision: 2 });
  } finally {
    r.dispose();
  }
});

test('edits to two sliders survive later live revisions independently', async () => {
  const events = await collect([
    delta(
      first.replace(
        ':::\n<stack>',
        'const [days, setDays] = useState(2)\n:::\n<stack>'
      )
    ),
    delta(
      '<slider label="Days" min={1} max={7} value={days} onChange={setDays} />\n'
    ),
    delta('<text value={n * days + " meals"} />\n</stack>'),
    done,
  ]);
  const r = (await createRuntime()).open();
  try {
    const frames = events.flatMap((event) => {
      if (event.type !== 'program') return [];
      const frame = r.install(event.program);
      if (frame.revision === 1) r.input(1, 0, 7);
      if (frame.revision === 2) r.input(2, 1, 4);
      return [frame];
    });
    expect(frames.at(-1)?.nodes).toMatchObject([
      { value: 7 },
      { value: 4 },
      { value: '28 meals' },
    ]);
  } finally {
    r.dispose();
  }
});

test.each([
  'response.incomplete',
  'response.failed',
  'error',
  'response.refusal.delta',
  'response.output_text.done',
])('rejects a stream ending in %s', async (type) => {
  await expect(collect([delta(first + rest), { type }])).rejects.toThrow();
});
test('requires a complete UI even on provider success', async () => {
  await expect(collect([delta(first), done])).rejects.toThrow();
});

test.each([
  'unknown(n)',
  'n.toString()',
  '(()=>42)()',
  'setN(2)',
  'n[0]',
  'new Date()',
  'undefined',
])(
  'rejects unsupported live expressions before publishing %s',
  async (expr) => {
    await expect(
      collect([delta(first + '<text value={' + expr + '} />\n</stack>'), done])
    ).rejects.toThrow();
  }
);
test('a change handler must be the setter paired with its value', async () => {
  await expect(
    collect([
      delta(first.replace('onChange={setN}', 'onChange={n}') + rest),
      done,
    ])
  ).rejects.toThrow();
});
test('decodes fragmented UTF-8 and requires explicit final delivery', async () => {
  const events = await collect([delta(first), delta(rest), done]);
  const bytes = new TextEncoder().encode(
    events.map((e) => JSON.stringify(e) + '\n').join('')
  );
  const result: LiveEvent[] = [];
  const make = (data: Uint8Array) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const b of data) controller.enqueue(Uint8Array.of(b));
        controller.close();
      },
    });
  await readLive(make(bytes), (e) => result.push(e));
  expect(result).toEqual(events);
  await expect(
    readLive(make(bytes.slice(0, -4)), () => undefined)
  ).rejects.toThrow();
});

test.each(
  [
    [{ kind: 'append', revision: 1, source: 'uninitialized' }],
    [{ kind: 'full', revision: 1, source: 'recording' }],
    [
      { kind: 'init', selective: true, revision: 1, source: 'init' },
      { kind: 'init', revision: 2, source: 'restart' },
    ],
    [
      { kind: 'init', selective: true, revision: 1, source: 'init' },
      { kind: 'append', revision: 3, source: 'skipped' },
    ],
    [
      { kind: 'init', selective: true, revision: 1, source: 'a'.repeat(50000) },
      { kind: 'append', revision: 2, source: 'b'.repeat(50000) },
    ],
  ].map((programs) => ({ programs }))
)(
  'rejects invalid live delivery %# before the last program reaches the worker',
  async ({ programs }) => {
    const events = [
      ...programs.map((program) => ({ type: 'program', program })),
      { type: 'done', revision: programs.length },
    ];
    const body = new Response(
      events.map((e) => JSON.stringify(e) + '\n').join('')
    ).body;
    if (!body) throw Error('Missing body');
    const received: LiveEvent[] = [];
    await expect(readLive(body, (e) => received.push(e))).rejects.toThrow();
    expect(received).toHaveLength(programs.length - 1);
  }
);
