import { expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { validateFrame } from './protocol';
import { createRuntime } from './runtime';

const engine = await createRuntime();
function draw(props: string) {
  const guest = engine.open();
  try {
    const [program] = compileAnswerUi(
      `:::jsx\nfunction Answer() {\nconst [n, setN] = useState(0)\nreturn <stack>\n<svg width={200} height={200} label="Dial"><sector cx={100} cy={100} r={80} ${props} fill="signal" /></svg>\n</stack>\n}\n:::`
    );
    const [node] = guest.install(program).nodes;
    if (node.type !== 'view') throw Error('Expected JSX');
    return node.items[1];
  } finally {
    guest.dispose();
  }
}
test.each([
  ['0', '90', 0, 90],
  ['-90', '90', 270, 450],
  ['90', '-90', 270, 450],
  ['345', '105', 345, 465],
  ['3600', '3630', 0, 30],
  ['0', '500', 0, 360],
  ['0', '0', 0, 0],
  // A share of nothing, where adding up went a hair too far.
  ['0.1 * 3 * 100', '30', 30, 30],
])('a sector from %s to %s is one turn or less', (from, to, low, high) => {
  expect(draw(`from={${from}} to={${to}}`)).toMatchObject({
    tag: 'sector',
    from: low,
    to: high,
  });
});
test('a sector can be pressed, and needs a name for that', () => {
  expect(
    draw('from={0} to={90} inner={40} label="Tea" onPress={() => setN(1)}')
  ).toMatchObject({ press: true, label: 'Tea', inner: 40 });
  expect(() => draw('from={0} to={90} onPress={() => setN(1)}')).toThrow(
    /needs a label/
  );
});
test('a sector is refused without angles, outside a drawing and out of bounds', () => {
  expect(() => draw('from={0}')).toThrow();
  expect(() => draw('from={0} to={1 / 0}')).toThrow();
  expect(() => draw('from={0} to={9} onDrag={x => setN(x)} label="A"')).toThrow();
  const sector = { tag: 'sector', cx: 9, cy: 9, r: 9, from: 0, to: 90, fill: 'ink' };
  const frame = (depth: number, change = {}) => ({
    revision: 1,
    nodes: [
      {
        type: 'view',
        items: [
          { tag: depth === 2 ? 'svg' : 'stack', depth: 0, ...(depth === 2 ? { width: 9, height: 9, label: 'S' } : {}) },
          { ...sector, depth: 1, ...change },
        ],
      },
    ],
  });
  expect(() => validateFrame(frame(2))).not.toThrow();
  expect(() => validateFrame(frame(1))).toThrow();
  for (const change of [{ to: 361 }, { from: -1 }, { from: 90, to: 0 }, { from: 361, to: 370 }])
    expect(() => validateFrame(frame(2, change))).toThrow();
});
