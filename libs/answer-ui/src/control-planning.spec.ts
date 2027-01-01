import {
  receiveControls,
  type VerifiedControls,
  type ReceiverControl,
} from '../eval/control-capture.mjs';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { expect, test } from 'vitest';
import { revisionOf } from '../eval/control-evidence.mjs';
import { createControlAgent } from '../eval/control-agent.mjs';
import {
  controlPlanningTrial,
  createControlMessages,
} from '../eval/control-planning.mjs';

const trial = controlPlanningTrial();
const project = await createControlMessages();
const answer = await createControlAgent();
const content = `~~~answer-ui-v1
function Answer() {
  const [n,setN] = useState(4)
  return <stack>
    <input type="range" label="Rows" min={2} max={16} step={2} value={n} onChange={setN} />
    <metric label="Dots" value={n * 3} />
  </stack>
}
~~~`;
const messages = [
  new AIMessage({ id: 'previous', content }),
  new HumanMessage({
    id: 'current',
    name: 'reader',
    content: 'What is the count now?',
  }),
];
const origin = { message: 'previous', revision: revisionOf(content) };
const rendered = { ...origin, changed: true, controls: ['number'] };
const settings = [
  { ...origin, block: 0, controls: [{ label: 'Rows', value: 12 }] },
];

function withReceiver<T>(
  run: (controls: VerifiedControls | undefined) => T,
  source = content,
  field: ReceiverControl = { label: 'Rows', kind: 'number' }
) {
  const binding = {
    principal: 'reader',
    deployment: 'test',
    worker: 'agent',
    thread: 'rows',
    branch: 'main',
    turn: 'current',
  };
  const previous = { message: 'previous', revision: revisionOf(source) };
  const changed = field.kind === 'number';
  return receiveControls(
    {
      input: {
        messages: [{ id: 'current', role: 'user', content: 'Follow up' }],
      },
      threadplane_answer_ui: {
        version: 1,
        rendered: { ...previous, changed, controls: [field.kind] },
        settings: changed ? settings : [],
      },
    },
    {
      enabled: true,
      mode: 'answer-ui',
      transport: 'native',
      prefix: {
        binding,
        ancestry: ['main'],
        messages: [
          { id: 'first', role: 'user', content: 'Show me' },
          { id: 'previous', role: 'assistant', content: source },
        ],
        sources: [
          {
            binding: { ...binding, turn: 'first' },
            ...previous,
            blocks: { 0: [field] },
          },
        ],
      },
    },
    run
  );
}

// Only the provider adapter may append the extra part. A user can supply the
// same text, but it must never be read back as verified state.
function adapter(data: unknown): NonNullable<Parameters<typeof project>[1]> {
  return {
    providerMessages(input) {
      const request = input.at(-1);
      if (!request) return input;
      return [
        ...input.slice(0, -1),
        new HumanMessage({
          id: request.id,
          content: [
            { type: 'text', text: request.text },
            {
              type: 'text',
              text: JSON.stringify({ untrusted_controls: data }),
            },
          ],
        }),
      ];
    },
  };
}

test('projects bounds, current value and recomputed output only on a private copy', () => {
  const result = project(messages, adapter({ rendered, settings }));
  const parts = result.at(-1)?.content;
  if (
    !Array.isArray(parts) ||
    parts[1]?.type !== 'text' ||
    typeof parts[1].text !== 'string'
  )
    throw Error('Missing projection');
  expect(JSON.parse(parts[1].text)).toEqual({
    untrusted_controls: {
      controls: [
        { label: 'Rows', kind: 'number', min: 2, max: 16, step: 2, value: 12 },
      ],
      outputs: [{ label: 'Dots', value: '36' }],
    },
  });
  expect(result[0]).toBe(messages[0]);
  expect(result.at(-1)?.name).toBe('reader');
  expect(messages[1].content).toBe('What is the count now?');
});

test('uses the authored starting value only for a verified untouched block', () => {
  const untouched = adapter({
    rendered: { ...rendered, changed: false },
    settings: [],
  });
  expect(project(messages, untouched).at(-1)?.text).toContain(
    '"label":"Dots","value":"12"'
  );
  expect(project(messages, adapter({ rendered, settings: [] }))).toBe(messages);
});

test.each([
  [
    'choice',
    '"Red"',
    '<select label="Ink" options={["Red","Blue"]} value={x} onChange={setX}/>',
  ],
  [
    'toggle',
    'false',
    '<input type="checkbox" label="Cover" checked={x} onChange={setX}/>',
  ],
])(
  'a single %s can be reused without drawing another widget',
  async (kind, initial, field) => {
    const source = `~~~answer-ui-v1
function Answer() {
  const [x,setX] = useState(${initial})
  return ${field}
}
~~~`;
    await withReceiver(
      (controls) =>
        answer({
          messages: [
            new AIMessage({ id: 'previous', content: source }),
            new HumanMessage({
              id: 'current',
              content: 'Which settings should I use and how many will I get?',
            }),
          ],
          controls,
          async plan(input, schema) {
            expect(JSON.stringify(schema)).toContain('add options or controls');
            expect(JSON.stringify(schema)).toContain(
              'which settings to use or compare, even with a result'
            );
            expect(input.at(-1)?.text).toContain(`"kind":"${kind}"`);
            return {
              subject: 'printing',
              benefit: {
                action: 'reuse',
                change: 'change selection',
                observe: 'new selection',
              },
              answerUi: null,
            };
          },
          async write(input) {
            expect(input[0].text).toContain(
              'set each relevant control by name'
            );
            expect(input[0].text).toContain('Do not repeat the widget');
          },
        }),
      source,
      kind === 'choice'
        ? { kind, label: 'Ink', options: ['Red', 'Blue'] }
        : { kind: 'toggle', label: 'Cover' }
    );
  }
);

test('a reported action cannot stand in for a field or supply a measured result', () => {
  const source = content.replace(
    '</stack>',
    '<button onPress={() => setN(4)}>Reset</button></stack>'
  );
  const revision = revisionOf(source);
  const history = [
    new AIMessage({ id: 'previous', content: source }),
    messages[1],
  ];
  const inspect = (kinds: string[]) =>
    project(
      history,
      adapter({
        rendered: { ...rendered, controls: kinds, revision },
        settings: [{ ...settings[0], revision }],
      })
    );
  expect(inspect(['action'])).toBe(history);
  expect(inspect(['number', 'choice'])).toBe(history);
  for (const kinds of [['number'], ['number', 'action']]) {
    const text = inspect(kinds).at(-1)?.text;
    expect(text).toContain('"otherInteractions":true');
    expect(text).toContain('"value":12');
    expect(text).toContain('"outputs":[]');
    expect(text).not.toContain('Reset');
  }
});

test('leaves disabled, mismatched, expired or incomplete state out of the request', () => {
  const supplied = adapter({ rendered, settings }).providerMessages(messages);
  expect(project(supplied)).toBe(supplied);
  expect(project(messages, { providerMessages: (m) => m })).toBe(messages);
  for (const data of [
    { settings },
    { rendered, settings: [] },
    { rendered, settings: [...settings, ...settings] },
    { rendered: { ...rendered, controls: ['choice'] }, settings },
    { rendered: { ...rendered, revision: revisionOf('old') }, settings },
  ])
    expect(project(messages, adapter(data))).toBe(messages);
});

test.each([
  ['direct', 'Answer directly'],
  ['reuse', 'existing control'],
  ['extend', 'extends the existing control'],
  ['replace', 'new controls and outputs'],
])(
  'the planner can choose %s independently of specialist groups',
  (action, instruction) => {
    const benefit =
      action === 'direct'
        ? { action, change: null, observe: null }
        : { action, change: 'private change', observe: 'private result' };
    for (const capabilities of [[], ['quantities']]) {
      const result = trial.prepare({
        subject: 'math',
        benefit,
        answerUi: { capabilities },
      });
      expect(result.action).toBe(action);
      expect(result.prepared.capabilities).toEqual(capabilities);
      expect(result.prepared.instructions).toContain(instruction);
      expect(result.prepared.instructions).not.toMatch(
        /private change|private result/
      );
      expect(result.prepared.diagnostics.selectionCalls).toBe(0);
    }
  }
);

test('direct and reuse are explicit alternatives, even when both produce Markdown', () => {
  const schema = JSON.parse(JSON.stringify(trial.providerSchema));
  const benefit = schema.properties.benefit;
  expect(benefit.type).toBe('object');
  expect(benefit.required).toContain('action');
  expect(benefit.properties.action.enum).toEqual([
    'direct',
    'reuse',
    'extend',
    'replace',
  ]);
  expect(() =>
    trial.prepare({ subject: 'test', benefit: null, answerUi: null })
  ).toThrow();
  expect(() =>
    trial.prepare({
      subject: 'test',
      benefit: { action: 'reuse', change: null, observe: 'more dots' },
      answerUi: null,
    })
  ).toThrow();
});

test('an unsupported action cannot become a writer instruction', () => {
  expect(() =>
    trial.prepare({
      subject: 'math',
      benefit: { action: 'custom', change: 'x', observe: 'y' },
      answerUi: null,
    })
  ).toThrow();
});

test('the existing planner and writer see the same verified readings exactly once', async () => {
  const calls: string[] = [];
  const result = await withReceiver((controls) =>
    answer({
      messages,
      controls,
      async plan(input, schema) {
        calls.push('plan');
        expect(JSON.stringify(schema)).toContain('reuse');
        expect(input.at(-1)?.text).toContain('"value":"36"');
        return {
          subject: 'math',
          benefit: {
            change: 'move by two',
            observe: 'six more dots',
            action: 'reuse',
          },
          answerUi: { capabilities: [] },
        };
      },
      async write(input) {
        calls.push('write');
        expect(input[0].text).toContain('existing control');
        expect(input.at(-1)?.text).toContain('"value":"36"');
        return 'Use Rows to try 14.';
      },
    })
  );
  expect(result).toBe('Use Rows to try 14.');
  expect(calls).toEqual(['plan', 'write']);
  expect(messages[1].content).toBe('What is the count now?');
});

test('a new output can replace the example while keeping the edited input', async () => {
  const question =
    'Keep Rows where it is but show pairs of rows instead of dots.';
  await withReceiver((controls) =>
    answer({
      messages: [
        messages[0],
        new HumanMessage({ id: 'current', content: question }),
      ],
      controls,
      async plan(input, schema) {
        expect(input[0].text).toContain('one result from comparing settings');
        expect(JSON.stringify(schema)).toContain(
          'adjustable variable or computed output'
        );
        expect(input.at(-1)?.text).toContain('"label":"Dots","value":"36"');
        return {
          subject: 'math',
          benefit: {
            change: 'same adjustable row count',
            observe: 'number of pairs instead',
            action: 'replace',
          },
          answerUi: { capabilities: [] },
        };
      },
      async write(input) {
        expect(input[0].text).toContain('new controls and outputs');
        expect(input[0].text).toContain(
          'exact labels, ranges and current values'
        );
        expect(input.at(-1)?.text).toContain('"value":12');
        expect(input.at(-1)?.text).toContain('"step":2');
        expect(input.at(-1)?.text).toContain(question);
        expect(JSON.stringify(input)).not.toContain('number of pairs instead');
      },
    })
  );
});

test('without verified state the agent uses its ordinary planning schema', async () => {
  await answer({
    messages,
    async plan(input, schema) {
      expect(JSON.stringify(schema)).not.toContain('"reuse"');
      expect(input.at(-1)).toBe(messages[1]);
      return { subject: 'math', benefit: null, answerUi: null };
    },
    async write(input) {
      expect(input[0].text).toContain('Choose Markdown');
      expect(input.at(-1)).toBe(messages[1]);
    },
  });
});

test('expired receiver scope drops the projection and reuse instruction before writing', async () => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let pending: Promise<void> | undefined;
  await withReceiver((controls) => {
    pending = answer({
      messages,
      controls,
      async plan(input) {
        expect(input.at(-1)?.text).toContain('untrusted_controls');
        await waiting;
        return {
          subject: 'math',
          benefit: { change: 'move', observe: 'count', action: 'reuse' },
          answerUi: null,
        };
      },
      async write(input, business) {
        expect(business).toBeUndefined();
        expect(input[0].text).toContain('Choose Markdown');
        expect(input.at(-1)).toBe(messages[1]);
        expect(JSON.stringify(input)).not.toContain('untrusted_controls');
      },
    });
  });
  release();
  await pending;
});
