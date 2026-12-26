import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { compileAnswerUi, type Program } from './compiler-api';
import { validateFrame, type Frame } from './protocol';
import { createRuntime } from './runtime';
import { viewChange } from './view/codes';

// A guest gets the code of a tag with a file of its own when its program first
// draws that tag, and of no other. The code of all of them takes longer to
// parse than everything else at a start.
const asked = vi.hoisted(() => [] as string[]);
vi.mock('./guest-text', async (original) => {
  const { guest } = await original<typeof import('./guest-text')>();
  const parts = new Proxy(guest.parts, {
    get(all, tag, self) {
      asked.push(String(tag));
      return Reflect.get(all, tag, self) as unknown;
    },
  });
  return { guest: { ...guest, parts } };
});
const loaded = () => asked.splice(0);
beforeEach(loaded);

const engine = await createRuntime();
const open: ReturnType<typeof engine.open>[] = [];
function guest() {
  open.push(engine.open());
  return open[open.length - 1];
}
afterEach(() => open.splice(0).forEach((one) => one.dispose()));

const meter = '<meter label="Load" value={n} max={10} />';
const steps = '<steps items={["One", "Two " + n]} />';
const code = '<code lines={["n = " + n]} />';
const slider =
  '<input label="N" type="range" min={0} max={10} value={n} onChange={setN} />';
const answer = (...children: string[]) =>
  compileAnswerUi(
    ':::jsx\nfunction Answer() {\nconst [n, setN] = useState(2)\nreturn (<stack>\n' +
      children.join('\n') +
      '\n</stack>)\n}\n:::'
  );
const install = (one: ReturnType<typeof guest>, programs: Program[]) =>
  programs.map((program) => one.install(program)).at(-1) as Frame;
const tags = ({ nodes }: Frame) =>
  nodes.flatMap((node) =>
    node.type === 'view' ? node.items.map(({ tag }) => tag) : []
  );

test('an answer without such a tag gets no code of any', () => {
  const frame = install(guest(), answer(slider, '<text>{n}</text>'));
  expect(tags(frame)).toEqual(['input', 'text']);
  expect(loaded()).toEqual([]);
});

test('each tag comes once, with the revision that first draws it', () => {
  const one = guest();
  const [first, second, third, fourth] = answer(slider, meter, steps, meter);
  one.install(first);
  expect(loaded()).toEqual([]);
  one.install(second);
  expect(loaded()).toEqual(['meter']);
  one.install(third);
  expect(loaded()).toEqual(['steps']);
  const frame = one.install(fourth);
  validateFrame(frame);
  expect(tags(frame)).toEqual(['input', 'meter', 'steps', 'meter']);
  one.input(4, 0, viewChange(0, 7));
  expect(loaded()).toEqual([]);
});

test('a tag that only an edit shows comes with that edit', () => {
  const one = guest();
  install(one, answer(slider, `{n > 5 && ${meter}}`, '<text>end</text>'));
  expect(loaded()).toEqual([]);
  const frame = one.input(3, 0, viewChange(0, 7));
  expect(tags(frame)).toContain('meter');
  expect(loaded()).toEqual(['meter']);
});

test('an edit that is undone starts a guest with what the answer shows', () => {
  const one = guest();
  const programs = answer(
    slider,
    steps,
    // Six is no answer: the guest is replaced by one at the last state.
    `<text>{n === 6 ? [1].find((x) => x > 1).size : n}</text>`,
    `{n > 5 && ${code}}`,
    `{n === 9 && ${meter}}`
  );
  const before = install(one, programs);
  expect(loaded()).toEqual(['steps']);
  expect(one.inputMessage(before.revision, 0, viewChange(0, 6))).toMatchObject({
    type: 'rejected',
  });
  // The code was for the edit that failed, and the steps for the new guest.
  expect(loaded()).toEqual(['code', 'steps']);
  // The guest in its place still gets what a later edit draws.
  const after = one.input(before.revision, 0, viewChange(0, 9));
  expect(tags(after)).toEqual(expect.arrayContaining(['code', 'meter']));
  expect(loaded()).toEqual(['code', 'meter']);
});

test('a guest restored from a checkpoint, as after the loss of a worker, gets the same', () => {
  const programs = answer(slider, steps, `{n > 5 && ${meter}}`, code);
  const lost = guest();
  install(lost, programs.slice(0, 3));
  const shown = lost.input(3, 0, viewChange(0, 7));
  const mark = lost.checkpoint();
  loaded();
  const one = guest();
  expect(one.restore(mark, programs.slice(0, 3))).toEqual(shown);
  expect(loaded()).toEqual(['steps', 'meter']);
  // The rest of the answer arrives after the restart.
  expect(tags(one.install(programs[3]))).toContain('code');
  expect(loaded()).toEqual(['code']);
});

test('the code of a tag also fits at the end of the deepest nesting', () => {
  const nested = (inner: string) =>
    '<box>'.repeat(7) +
    `{${'['.repeat(20)}${inner}${']'.repeat(20)}}` +
    '</box>'.repeat(7);
  const frame = install(guest(), answer(nested(meter)));
  expect(tags(frame)).toContain('meter');
});
