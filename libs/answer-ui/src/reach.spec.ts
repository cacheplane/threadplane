import { expect, test, vi } from 'vitest';
import { capabilityCatalog } from '../server/capabilities';
import type { Answer } from '../eval/generate.mjs';
import * as matrix from '../eval/matrix.mjs';
import { compareReach } from '../eval/reach.mjs';
import { needsControls, replyInspector } from '../eval/rendered';

const catalog = (text: string) => ({
  ...capabilityCatalog,
  modes: [{ name: 'plain', pattern: '^changed$', text }, { name: 'auto', pattern: '', text: 'Same' }],
  followUp: {
    reset: '^reset',
    rules: [{ from: ['auto'], current: '^again$', to: 'plain', afterBlock: true }],
  },
});
const before = catalog('old');
const after = catalog('new');
const view = (source: string) => `~~~answer-ui-v1\nfunction Answer() { return ${source} }\n~~~`;
const block = view('<text>private</text>');
const field = `~~~answer-ui-v1
function Answer() {
  const [text, setText] = useState("Draft")
  return <input type="text" label="Title" value={text} onChange={setText} />
}
~~~`;
const run = (id: string, turns: string[], first: string): Answer => ({
  id, turns, domain: 'math', need: 'private need',
  replies: turns.map((question, i) => ({ question, text: i ? 'private reply' : first, ms: 1, marks: [] })),
});

test('a mode with alternate wording also needs evidence of a working control', async () => {
  const variant = {
    ...before,
    modes: [before.modes[0], { ...before.modes[1], renderedText: 'Read the display.' }],
  };
  expect(needsControls(variant)).toBe(true);
  const ask = ['start', 'calculate'];
  const runs = [run('control', ask, field), run('caption', ask, block)];
  expect(await compareReach(before, variant, runs)).toMatchObject({
    replayThreads: 1, direct: 1, unaffected: 3,
  });
});

test('renderer-owned controls reveal their kinds without local values or inferred edits', async () => {
  const inspect = await replyInspector(true);
  const balance = 'total={10} terms={[["Secret",1,3],["Rest",1,7]]}';
  const cases = [
    [`<balance ${balance} />`, ['number', 'choice']],
    [`<balance ${balance} solveFor="Secret" />`, ['number']],
    ['<slice offset={2} />', ['number', 'drag', 'action', 'choice']],
    ['<counterexample sample="VAV" />', ['choice', 'toggle']],
    ['<counterexample length={0} />', ['choice']],
  ] as const;
  for (const [source, controls] of cases) {
    expect(inspect(view(source)).rendered, source).toEqual({
      message: 'eval', controls, changed: false,
    });
  }
  const privateBlock = '<stack><slice /><equation original="x + 1" /></stack>';
  expect(inspect(view(privateBlock))).toEqual({ previousBlock: true });
});

test('a catalog with only a withoutControls condition still inspects the preceding answer', async () => {
  const guarded = {
    ...before,
    modes: [{ ...before.modes[0], withoutControls: '^explain$' }, before.modes[1]],
  };
  expect(needsControls(before)).toBe(false);
  expect(needsControls(guarded)).toBe(true);
  const ask = ['start', 'explain'];
  const control = run('control', ask, field);
  const caption = run('caption', ask, block);
  expect(await compareReach(before, guarded, [control, caption])).toMatchObject({
    replayThreads: 1, direct: 1, unaffected: 3,
  });
});

test('the evaluation uses controls from a working frame and never assumes an edit', async () => {
  const old = JSON.parse(JSON.stringify(capabilityCatalog));
  delete old.followUp.renderedRules;
  const ask = ['Edit a heading.', 'What did I type?'];
  const runs = [
    run('editable', ask, field),
    run('broken', ask, field.replace('useState', 'notValid')),
    run('caption', ask, block),
    run('incomplete', ask, field.slice(0, -3)),
    run('no edits', [ask[0], 'What does that give me now?'], field),
  ];
  expect(await compareReach(old, capabilityCatalog, runs)).toMatchObject({ replayThreads: 1, direct: 1 });
});

test('compares selected text at the saved history and counts each replay once', async () => {
  const changed = run('private-one', ['start', 'again', 'reset', 'changed', 'end'], block);
  const same = run('private-b', ['start', 'again'], '~~~md\n' + block + '\n~~~');
  expect(await compareReach(before, after, [changed, same])).toEqual({
    threads: 2, replayThreads: 1, turns: 7, direct: 2, downstreamOnly: 2, unaffected: 3,
  });
  expect(await compareReach(before, before, [changed])).toMatchObject({
    replayThreads: 0, direct: 0, downstreamOnly: 0, unaffected: 5,
  });
});

test('paired runs use either history for reach and require misses on both for recurrence', async () => {
  const first = run('private-one', ['start', 'again', 'end'], 'private text');
  const second = run('private-b', ['start'], block);
  const panel = [first, second].map(({ id, turns, domain }) => ({
    id, domain, turns: turns.map((say) => ({
      say, ideal: { format: say === 'start' ? 'prose' : 'prose+block' },
    })),
  })) as matrix.Thread[];
  const mock = vi.spyOn(matrix, 'loadMatrix').mockReturnValue(panel);
  try {
    const repeat = run(first.id, first.turns, block);
    const result = await compareReach(before, after, [first, second], [second, repeat]);
    expect(result).toEqual({
      threads: 2, replayThreads: 1, turns: 4, direct: 1, downstreamOnly: 1, unaffected: 2,
      recurring: {
        missing: { direct: 1, downstreamOnly: 1, unaffected: 0 },
        unwanted: { direct: 0, downstreamOnly: 0, unaffected: 1 },
      },
    });
    expect(JSON.stringify(result)).not.toContain('private');
    // An unfinished block is scored as attempted but cannot trigger afterBlock.
    const unfinished = run(first.id, first.turns, block.slice(0, -3));
    expect(await compareReach(before, after, [unfinished], [unfinished])).toMatchObject({
      replayThreads: 0, recurring: { missing: { unaffected: 2 }, unwanted: { unaffected: 1 } },
    });
    await expect(compareReach(before, after, [first, second], [second, second])).rejects.toThrow();
    await expect(compareReach(before, after, [first], [run(first.id, ['different'], block)])).rejects.toThrow();
  } finally {
    mock.mockRestore();
  }
});

test('rejects incomplete or mismatched history without printing private text', async () => {
  const saved = run('private-one', ['private question'], block);
  const reply = saved.replies[0];
  for (const replies of [[], [{ ...reply, error: 'private failure' }], [{ ...reply, question: 'private edit' }],
    [{ ...reply, text: '' }], [{ ...reply, instructionUnits: 1 }]]) {
    await expect(compareReach(before, after, [{ ...saved, replies }])).rejects.toThrow(/^Invalid saved generation$/);
  }
  await expect(compareReach({ ...before, version: 2 }, after, [saved])).rejects.toThrow();
});
