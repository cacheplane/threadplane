import { parse } from '@babel/parser';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createBlockLines } from './block-lines';
import { clock } from './clock';
import { compileAnswerUi, createCompiler, type Program } from './compiler-api';
import { recordedBlocks, recordedTurns } from './testing/recorded-turns';

vi.mock('@babel/parser', async (original) => {
  const parser = await original<typeof import('@babel/parser')>();
  return { ...parser, parse: vi.fn(parser.parse) };
});
beforeEach(() => {
  vi.mocked(parse).mockClear();
});
const frozen = clock.now;
afterEach(() => {
  clock.now = frozen;
});
/** The characters given to the parser since the test began. */
const read = () =>
  vi.mocked(parse).mock.calls.reduce((sum, [source]) => sum + source.length, 0);

const answer = (helpers: number, tags: number) => {
  const inner = Array.from(
    { length: helpers },
    (_, i) => `  const a${i} = (x) => x + ${i}\n`
  ).join('');
  return `:::jsx
function Big({ n }) {
${inner}  return <text>{a0(n)}</text>
}
function Answer() {
  const [n, setN] = useState(1)
  return (
    <stack>
      <Big n={n} />
      <row>
${'        <text>a</text>\n'.repeat(tags)}      </row>
      <text>last</text>
    </stack>
  )
}
:::
`;
};
function stream(source: string) {
  const programs: Program[] = [];
  const compiler = createCompiler((program) => programs.push(program));
  const end = source.indexOf('    </stack>');
  compiler.push(source.slice(0, end));
  const early = programs.length;
  compiler.push(source.slice(end));
  compiler.finish();
  return { programs, early };
}

test('a block near the size limit is not read again for every line of it', () => {
  const source = answer(1_700, 125);
  expect(source.length).toBeGreaterThan(55_000);
  const { programs, early } = stream(source);
  // What came before the reading stopped was early, and the end brings the rest.
  expect(early).toBe(1);
  expect(programs).toHaveLength(3);
  expect(read()).toBeLessThan(1_000_000 + 2 * source.length);
  // One parse for the whole source at once would give the same programs.
  expect(programs).toEqual(compileAnswerUi(source));
});

test('every part of a long block of ordinary size is still ready when its own line is', () => {
  const source = answer(200, 60);
  expect(source.length).toBeGreaterThan(7_000);
  expect(stream(source).early).toBe(3);
});

/** Every look at the clock is so much later than the last. */
function passing(ms: number) {
  let now = 0;
  clock.now = () => (now += ms);
}
test('slow attempts stop the reading ahead, however short the source is', () => {
  const source = answer(200, 60);
  const expected = compileAnswerUi(source);
  vi.mocked(parse).mockClear();
  passing(70);
  const { programs, early } = stream(source);
  // Three attempts of 70 ms, and the one parse that decides.
  expect(parse).toHaveBeenCalledTimes(4);
  expect(early).toBeLessThan(3);
  expect(programs).toEqual(expected);
});

test('a source that overflows the stack at every line is given up and refused', () => {
  // Real attempts at this take milliseconds each, and there are 120 lines.
  const lines = 'function Answer() {\nreturn (<stack>\n<text>{' + '('.repeat(3_000) + '\n';
  passing(4);
  const compiler = createCompiler(() => undefined);
  compiler.push(':::jsx\n' + lines + '<row>\n'.repeat(120));
  expect(vi.mocked(parse).mock.calls.length).toBeLessThan(60);
  expect(() => compiler.push(':::\n')).toThrow();
});

test('a line of nothing but slips is read a fixed number of times', () => {
  const source =
    ':::jsx\nfunction Answer() {\nreturn (<stack>\n' +
    '.map x => '.repeat(6_500) +
    '\n:::\n';
  const before = process.cpuUsage();
  expect(() => compileAnswerUi(source)).toThrow();
  // Work and not elapsed time. It took 700 to 900 ms when each slip read the
  // rest of the line, and takes 1 to 10.
  expect(process.cpuUsage(before).user / 1000).toBeLessThan(350);
});

test('many empty blocks do not copy the names around them', () => {
  const names = Array.from({ length: 300 }, (_, i) => `const n${i} = 0;`).join('');
  const source = `:::jsx\nfunction A() {${names}${'{}'.repeat(500)}return <text>x</text>}\nfunction Answer() {return <stack>\n<A/>\n</stack>}\n:::\n`;
  // A copy of a Map sets each entry. There were 150,000 of them.
  const set = vi.spyOn(Map.prototype, 'set');
  try {
    expect(compileAnswerUi(source)).toHaveLength(1);
    expect(set.mock.calls.length).toBeLessThan(5_000);
  } finally {
    set.mockRestore();
  }
});

/** Hand over a block as it arrives, or as a restored message holds it. */
function region(source: string, whole: boolean) {
  const programs: Program[] = [];
  const lines = createBlockLines(createCompiler((program) => programs.push(program)));
  vi.mocked(parse).mockClear();
  if (!whole)
    for (let at = source.indexOf('\n'); at !== -1; at = source.indexOf('\n', at + 1))
      lines.update(source.slice(0, at + 1), false);
  lines.update(source, true);
  return { programs, parses: vi.mocked(parse).mock.calls.length };
}
const slips = `function Answer() {
  const [list, setList] = useState([1, 2])
  return (
    <stack>
      <row>{list.map x => <text>{x}</text>}</row>
      {list.length > 1 && <text>Two</text>}
      <button onPress={() => setList(list.concat([list.length]))}>More</button>
    </stack>
  }`;
test('a block that is there from the start is parsed once and gives the same programs', () => {
  const sources = recordedTurns
    .flatMap((turn) => recordedBlocks(turn).blocks)
    .filter((part) => part.phase === 'complete')
    .map((part) => part.source);
  expect(sources.length).toBeGreaterThan(2);
  sources.push(answer(200, 60).slice(7, -5));
  for (const source of sources) {
    const whole = region(source, true);
    const arriving = region(source, false);
    expect(whole.programs.length).toBeGreaterThan(0);
    expect(whole.programs).toEqual(arriving.programs);
    expect(whole.parses).toBe(1);
    // Reading ahead is what the way in lines still does.
    if (whole.programs.length > 1) expect(arriving.parses).toBeGreaterThan(1);
  }
  // Forgiven slips are put right the same way. The last one costs a parse.
  const whole = region(slips, true);
  expect(whole.programs).toHaveLength(3);
  expect(whole.programs).toEqual(region(slips, false).programs);
  expect(whole.parses).toBe(2);
});
