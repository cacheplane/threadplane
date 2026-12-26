import { beforeAll, expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { mergeUpdate, type Frame, type Update } from './protocol';
import { createRuntime } from './runtime';

// Ordinary React and JavaScript that must not cost the person the answer.
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const seeds = `const [note, setNote] = useState("")
const [list, setList] = useState([])
const [n, setN] = useState(9)`;
function open(body: string) {
  const guest = engine.open();
  const programs = compileAnswerUi(
    `:::jsx\nfunction Answer() {\n${seeds}\nreturn <stack>\n<button onPress={() => { setNote("Too short"); setList([7]); setN(12) }}>Go</button>\n${body}\n</stack>\n}\n:::`
  );
  const first = programs.map((p) => guest.install(p)).at(-1) as Frame;
  const drawn = () =>
    shown.nodes.slice(1).map((node) => {
      if (node.type !== 'view') throw Error('Expected JSX');
      // A condition at the top is a stack of its own.
      return node.items.map((item) => item.text ?? item.tag).filter((name) => name !== 'stack');
    });
  let shown = first;
  return {
    drawn,
    press() {
      const reply = guest.inputMessage(shown.revision, 0, 1);
      if ('type' in reply) throw Error('Refused');
      shown = mergeUpdate(shown, reply as Update);
    },
    dispose: () => guest.dispose(),
  };
}

test.each([
  ['an empty message', '{note && <text>{note}</text>}', [], ['Too short']],
  ['a count of none', '{list.length && <text>{"Some"}</text>}', [], ['Some']],
  ['the same deeper down', '<box>{note && <text>{note}</text>}{list.length && <text>Some</text>}</box>', ['box'], ['box', 'Too short', 'Some']],
  ['words on their own', '<box>{note || "Nothing yet"}</box>', ['box', 'Nothing yet'], ['box', 'Too short']],
  ['a condition inside a sentence', '<text>{"Now "}{n > 10}{n > 10 && "late"}</text>', ['Now '], ['Now late']],
])('%s draws what React draws, without the zero', (_, body, before, after) => {
  const answer = open(body);
  expect(answer.drawn().flat()).toEqual(before);
  answer.press();
  expect(answer.drawn().flat()).toEqual(after);
  answer.dispose();
});

test('digits kept as text are formatted, and words are left alone', () => {
  const two = '{minimumIntegerDigits: 2}';
  const answer = open(
    `<text>{"6:" + String(n).toLocaleString("en-US", ${two})}</text>
<text>{"6:" + String(n).padStart(2, "0")}</text>
<text>{"nine".toLocaleString("en-US", ${two}) + "0042".toLocaleString("en-US")}</text>`
  );
  expect(answer.drawn().flat()).toEqual(['6:09', '6:09', 'nine0042']);
  answer.press();
  expect(answer.drawn().flat()).toEqual(['6:12', '6:12', 'nine0042']);
  answer.dispose();
});

test('what cannot be drawn is still refused', () => {
  expect(() => open('{[{ a: 1 }]}')).toThrow();
  expect(() => open('<text>{[list]}</text>')).toThrow();
});
