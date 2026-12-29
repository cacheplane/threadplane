import { expect, test } from 'vitest';
import { brokenText, reviewText } from '../eval/text-review';
import { compileAnswerUi } from './compiler-api';
import { createRuntime } from './runtime';
import { viewChange } from './view/codes';

const engine = await createRuntime();

// Sample the opening frame and one edit that can turn a denominator into zero.
function check(body: string) {
  const source = `function Answer() {
const [x, setX] = useState(1)
return <stack>
<input type="range" label="Number" min={0} max={1} step={1} value={x} onChange={setX} />
${body}
</stack>
}`;
  return reviewText(source, (program, observe) => {
    const guest = engine.open();
    try {
      const programs = compileAnswerUi(':::jsx\n' + program + '\n:::');
      const first = programs.map((p) => guest.install(p)).at(-1);
      if (!first) throw Error('Missing opening frame');
      let broken: string | undefined;
      for (const frame of [first, guest.input(first.revision, 0, viewChange(0, 0))]) {
        observe?.(frame.nodes);
        const words = frame.nodes.flatMap((n) =>
          n.type === 'view'
            ? n.items.flatMap((p) => [p.text, ...(p.rows?.flat() ?? [])])
            : []
        );
        broken ??= brokenText(program, words);
      }
      return { steps: 1, refused: 0, broken };
    } finally {
      guest.dispose();
    }
  });
}

test.each([
  ['<text>{x ? "OK" : "NaN"}</text>', 'NaN'],
  ['<text>Infinity</text>', 'Infinity'],
  ['<table columns={["Result"]} rows={[["undefined"]]} />', 'undefined'],
  ['<text>{`Example ${x} NaN`}</text>', 'Example 1 NaN'],
])('retains the original warning and attributes the literal in %s', (body, broken) => {
  expect(check(body)).toEqual({ steps: 1, refused: 0, broken, literalOnly: true });
});

test.each([
  ['<text>{String(0 / x)}</text>', 'NaN'],
  ['<text>{String(1 / x)}</text>', 'Infinity'],
  ['<text>{String([][x])}</text>', 'undefined'],
  ['<text>{x ? "NaN" : String(0 / x)}</text>', 'NaN'],
  ['<text>{"NaN"}</text><text>{"NaN".slice(0, 1)}</text>', 'NaN'],
])('keeps computed values and unexpected changes unresolved in %s', (body, broken) => {
  expect(check(body)).toEqual({ steps: 1, refused: 0, broken });
});

test('a failed replay cannot erase or reclassify the original warning', () => {
  const source = '<text>NaN</text>';
  const original = { steps: 1, refused: 0, broken: 'NaN' };
  const result = reviewText(source, (program, observe) => {
    if (program !== source) throw Error('replay refused');
    observe?.(['NaN']);
    return original;
  });
  expect(result).toBe(original);
});
