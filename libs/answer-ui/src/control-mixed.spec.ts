import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { expect, test } from 'vitest';
import { revisionOf } from '../eval/control-evidence.mjs';
import { createControlAgent } from '../eval/control-agent.mjs';
import {
  createControlCapture,
  receiveCapture,
} from '../eval/control-capture.mjs';

const capture = await createControlCapture();
const answer = await createControlAgent();
const first = {
  id: 'first',
  role: 'user',
  content: 'Show me how many prints fit.',
} as const;
const reply = {
  id: 'sheet',
  role: 'assistant',
  content: `~~~answer-ui-v1
function Answer() {
  const [rows,setRows] = useState(1)
  const [cols,setCols] = useState(2)
  const [size,setSize] = useState("Small")
  const [proof,setProof] = useState(true)
  const copies = rows * cols * (size === "Small" ? 2 : 1)
  return <stack>
    <input type="range" label="Rows" min={1} max={6} value={rows} onChange={setRows}/>
    <input type="range" label="Columns" min={1} max={5} value={cols} onChange={setCols}/>
    <select label="Size" options={["Small","Large"]} value={size} onChange={setSize}/>
    <input type="checkbox" label="Proof" checked={proof} onChange={setProof}/>
    <metric label="Prints" value={copies + (proof ? 1 : 0)}/>
  </stack>
}
~~~`,
} as const;
const edits = [
  { label: 'Proof', value: false },
  { label: 'Columns', value: 4 },
  { label: 'Size', value: 'Large' },
  { label: 'Rows', value: 3 },
];
const binding = {
  principal: 'reader',
  deployment: 'test',
  worker: 'agent',
  thread: 'prints',
  branch: 'main',
  turn: 'next',
};
const prefix = {
  binding,
  ancestry: ['main'],
  messages: [first, reply],
  sources: [
    {
      binding: { ...binding, turn: 'first' },
      message: reply.id,
      revision: revisionOf(reply.content),
      blocks: {
        0: [
          { label: 'Rows', kind: 'number' },
          { label: 'Columns', kind: 'number' },
          { label: 'Size', kind: 'choice', options: ['Small', 'Large'] },
          { label: 'Proof', kind: 'toggle' },
        ],
      },
    },
  ],
} as const;

test.each([
  [
    'native',
    'Could I fit up to eight rows on the larger sheet?',
    'raise the row limit',
  ],
  [
    'agui',
    'The printer has a Medium size too. How would that work?',
    'add a size',
  ],
] as const)(
  '%s carries edited siblings into an extension without a reminder to keep them',
  async (transport, question, change) => {
    const data = capture(reply, edits);
    expect(data.rendered.controls).toEqual(['number', 'choice', 'toggle']);
    expect(data.settings[0].controls).toHaveLength(4);
    const next = {
      id: 'next',
      role: 'user' as const,
      content: question,
    };
    const messages = [
      new HumanMessage(first),
      new AIMessage(reply),
      new HumanMessage(next),
    ];
    const before = JSON.stringify(messages);
    const calls: string[] = [];
    const packet = await receiveCapture(
      transport,
      prefix,
      next,
      data,
      async (controls) => {
        expect(controls).toBeDefined();
        await answer({
          messages,
          controls,
          async plan(input, schema) {
            calls.push('plan');
            expect(input.at(-1)?.text).toContain(
              '"label":"Prints","value":"12"'
            );
            expect(JSON.stringify(schema)).toContain('options');
            return {
              subject: 'layout',
              benefit: {
                action: 'extend',
                change,
                observe: 'print count',
              },
              answerUi: null,
            };
          },
          async write(input) {
            calls.push('write');
            const instructions = input[0].text;
            expect(instructions).toContain(
              'useState by label from current readings'
            );
            expect(instructions).toContain('Default only new fields');
            expect(instructions).toContain('all old and requested values');
            expect(instructions).not.toContain(change);
            const parts = input.at(-1)?.content;
            if (!Array.isArray(parts) || typeof parts[1]?.text !== 'string')
              throw Error('Missing readings');
            expect(JSON.parse(parts[1].text).untrusted_controls).toEqual({
              controls: [
                {
                  kind: 'number',
                  label: 'Rows',
                  value: 3,
                  min: 1,
                  max: 6,
                  step: 1,
                },
                {
                  kind: 'number',
                  label: 'Columns',
                  value: 4,
                  min: 1,
                  max: 5,
                  step: 1,
                },
                {
                  kind: 'choice',
                  label: 'Size',
                  value: 'Large',
                  options: ['Small', 'Large'],
                },
                { kind: 'toggle', label: 'Proof', value: false },
              ],
              outputs: [{ label: 'Prints', value: '12' }],
            });
          },
        });
      }
    );
    expect(calls).toEqual(['plan', 'write']);
    expect(JSON.stringify(messages)).toBe(before);
    expect(JSON.stringify(packet)).not.toContain('threadplane_answer_ui');
  }
);

test('using one field captures untouched siblings and validates choice labels', () => {
  const data = capture(reply, [edits[2]]);
  expect(data.settings[0].controls).toEqual([
    { label: 'Rows', value: 1 },
    { label: 'Columns', value: 2 },
    { label: 'Size', value: 'Large', saidSince: 0 },
    { label: 'Proof', value: true },
  ]);
  expect(() => capture(reply, [{ label: 'Size', value: 'missing' }])).toThrow(
    'Unknown option'
  );
});

test.each([
  { label: 'Proof', value: 0 },
  { label: 'Size', value: 1 },
  { label: 'Rows', value: true },
  { label: 'Columns', value: 3.00001 },
])('rejects a fixture edit that would coerce $label', (edit) => {
  expect(() => capture(reply, [edit])).toThrow('Invalid control edit');
});
