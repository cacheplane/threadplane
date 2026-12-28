import { beforeAll, expect, test } from 'vitest';
import { deferredTextResults } from '../eval/deferred-text';
import { compileAnswerUi } from './compiler-api';
import { createRuntime } from './runtime';
import type { Frame } from './api';

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});

function check(output: string, action = 'setSaved(draft)', disabled = '') {
  const programs = compileAnswerUi(`:::jsx
function Answer() {
  const [draft, setDraft] = useState("seed")
  const [saved, setSaved] = useState("seed")
  return <stack>
    <input type="text" label="Draft" value={draft} onChange={setDraft} />
    <button ${disabled} onPress={() => ${action}}>Apply</button>
    ${output}
  </stack>
}
:::`);
  const open = () => {
    const guest = engine.open();
    const frame = programs.map(p => guest.install(p)).at(-1) as Frame;
    return { guest, frame };
  };
  const { guest, frame } = open();
  guest.dispose();
  return deferredTextResults(frame, new Set(['0/0/Draft']), changes => {
    const run = open();
    try {
      for (const [node, code] of changes)
        run.frame = run.guest.input(run.frame.revision, node, code) as Frame;
      return run.frame;
    } finally {
      run.guest.dispose();
    }
  });
}

test('a saved draft is visible in a metric or text after pressing', () => {
  expect(check('<metric label="Profile" value={saved} />')).toBe(1);
  expect(check('<text>Saved: {saved}</text>')).toBe(1);
});

test('the field, button or a constant response alone cannot confirm a result', () => {
  expect(check('')).toBe(0);
  expect(check('<text>{draft}</text>')).toBe(0);
  expect(check('<button onPress={() => setDraft("")}>{saved}</button>')).toBe(0);
  expect(check('<text>{saved}</text>', 'setSaved("Done")')).toBe(0);
  expect(check('<text>{saved}</text>', 'setSaved(draft)', 'disabled')).toBe(0);
});

test('an absent control, a refused edit or only one successful press is inconclusive', () => {
  const idle = new Set(['0/0/Draft']);
  const first: Frame = { revision: 1, nodes: [{ type: 'view', items: [
    { tag: 'input', type: 'text', change: true, depth: 0, label: 'Draft', text: '' },
    { tag: 'button', press: true, depth: 0, text: 'Save' },
  ] }] };
  const unexpected = () => { throw Error('unexpected replay'); };
  expect(deferredTextResults(first, new Set(['0/0/Other']), unexpected)).toBe(0);
  expect(deferredTextResults(first, idle, () => undefined)).toBe(0);
  let presses = 0;
  expect(deferredTextResults(first, idle, changes => {
    const edit = changes[0][1];
    const node = first.nodes[0];
    if (typeof edit === 'number' || node.type !== 'view') return;
    const items = [{ ...node.items[0], text: edit.text }, node.items[1]];
    if (changes.length === 2) {
      if (++presses > 1) return;
      items.push({ tag: 'text', depth: 0, text: edit.text });
    }
    return { revision: 1, nodes: [{ type: 'view', items }] };
  })).toBe(0);
  expect(presses).toBe(2);
});
