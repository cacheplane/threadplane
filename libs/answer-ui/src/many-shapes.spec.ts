import { afterEach, expect, test } from 'vitest';
import { limits } from './clock';
import { compileAnswerUi } from './compiler-api';
import { createRuntime } from './runtime';
import { viewChange } from './view/codes';

const usual = limits.event.steps;
afterEach(() => {
  limits.event.steps = usual;
});

// A control that moves redraws all shapes of a drawing, many times a second.
// Work is counted, not timed, so this says the same on every machine: about
// 200 steps for a shape, with the loop that makes it. It was 280 when each
// shape was searched for every prop that a shape can have.
test('a shape with no more than a place, a size and a color is cheap to redraw', async () => {
  const guest = (await createRuntime()).open();
  try {
    const programs = compileAnswerUi(`:::jsx
function Answer() {
  const [n, setN] = useState(2)
  return (
    <stack>
      <input label="N" type="range" min={0} max={10} value={n} onChange={setN} />
      <svg label="Shapes" width={400} height={400}>
        {Array.from({ length: 500 }, (_, i) => (
          <rect x={(i % 20) * 20 + n / 3} y={Math.floor(i / 20) * 15} width={18} height={12} fill="signal" />
        ))}
      </svg>
    </stack>
  )
}
:::`);
    for (const program of programs) guest.install(program);
    limits.event.steps = 120_000;
    const { nodes } = guest.input(programs.length, 0, viewChange(0, 4));
    expect(nodes[1]).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({ x: 1.333, y: 0, width: 18, fill: 'signal' }),
      ]),
    });
  } finally {
    limits.event.steps = usual;
    guest.dispose();
  }
});
