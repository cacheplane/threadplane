import { build } from 'esbuild';
import { resolve } from 'node:path';
import { beforeAll, expect, test, vi } from 'vitest';
import { guestText, guestTraces, smallGuest } from '../package/minify-text.mjs';
import { packaged } from '../package/runtime-files.mjs';
import { compileAnswerUi } from './compiler-api';
import { guest as current } from './guest-text';
import { partTags } from './parts';
import { createRuntime } from './runtime';
import { viewChange, viewMark } from './view/codes';

// The package has a smaller copy of the guest's text. Here one engine runs an
// answer with either.
vi.mock('./guest-text', async (original) => {
  const { guest } = await original<typeof import('./guest-text')>();
  return { guest: { ...guest } };
});
const written = { ...current };
let small: typeof current;
beforeAll(async () => {
  small = (await guestText()) as typeof current;
});
type Texts = { [name: string]: string | Texts };
const lengths = (texts: Texts): number[] =>
  Object.values(texts).flatMap((text) =>
    typeof text === 'string' ? [text.length] : lengths(text)
  );

async function bundled(entry: string, small: (typeof smallGuest)[] = []) {
  const { outputFiles } = await build({
    absWorkingDir: resolve(import.meta.dirname, '..'),
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    // As in the package, where the feed loads the compiler on first use.
    external: ['./page-compiler'],
    plugins: [packaged, ...small],
    write: false,
    logLevel: 'error',
  });
  return outputFiles[0].text;
}

test.each(['src/index.ts', 'src/compiler-api.ts', 'src/page-compiler.ts', 'src/part-feed.ts'])(
  'what a page loads for itself from %s has no code of a guest',
  async (entry) => {
    const { source } = await guestTraces();
    const text = await bundled(entry);
    expect(source.filter((line) => text.includes(line))).toEqual([]);
  }
);
test('the worker has it, so the check above can find it', async () => {
  const { source } = await guestTraces();
  const text = await bundled('src/worker.ts');
  expect(source.length).toBeGreaterThan(500);
  // All but the lines that the source puts a number or a list into.
  expect(source.filter((line) => text.includes(line)).length).toBeGreaterThan(
    source.length * 0.9
  );
});

const drawn: Record<string, string> = {
  lineage: '<lineage records={[["A",12],["B",8]]} matches={[["A","red"],["A","blue"],["B","red"]]} />',
  equation: '<equation original="2(x+3)=10" attempt="2x+3=10" />',
  traces: '<traces before="a@1" after="b@1" />',
  edits: '<edits original="Hello world" changes={[["Hello","Hi"]]} />',
  regions: '<regions before="old@1" after="new@1" boxes={[["Save",10,20,30,40]]} />',
  slice: '<slice offset={1.5} />',
  solid: '<solid vertices={[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]} plane={[0,0,1,n/10]} />',
  frames: '<frames calls={[["main",1,[["n",n]]]]} mark={0} onMark={setN} />',
  unicode: '<unicode original="café" limit={8} />',
  motion: '<motion mode="velocity" points={[[0,6],[4,-2]]} />',
  counterexample: '<counterexample limit={2} length={3} />',
  balance: '<balance total={90} terms={[["Talks",6,12],["Breaks",5,3],["Questions",1,3]]} />',
  code: '<code language="js" lines={["const a = " + n, "go(a) // now", "done()"]} mark={2} />',
  tokens: '<tokens parts={[["https", "Scheme", "info"], ["://", ""], ["a.b", "Host " + n]]} mark={2} onMark={setN} />',
  plot: '<plot label="Lift" x="Speed (kt)" y="Lift (N)" lines={[["A", Array.from({ length: 12 }, (_, i) => [i, i * i * n]), "signal"]]} dots={[["Here", 10, 100 * n]]} rules={[["Limit", "y", 500, "bad"]]} mark={n} step={1} onMark={setN} />',
  graph: '<graph label="Parts" nodes={["A", "B", ["C", "good"]]} edges={[["A", "B", "x" + n], ["B", "C"]]} directed mark={["A", "B", "C"][n % 3]} onPress={setN} />',
  sequence: '<sequence label="Login" actors={["User", "App"]} messages={[["User", "App", "open " + n], ["App", "User", "token", "reply"]]} mark={1} onMark={setN} />',
  meter: '<meter label="Load" unit="kg" value={n * 100} max={600} zones={[[200, "good"], [600, "bad"]]} marks={[[300, "Usual"]]} />',
  timeline: '<timeline label="Day" format="clock" spans={[["Fly", 60, 120, "signal"], ["Rest", 120, 180 + n]]} mark={60 + n} step={1} onMark={(v) => setN(v - 60)} />',
  formula: '<formula lines={["L = \\\\frac{1}{2} v^" + n, "x^2 = 4"]} mark={1} />',
  steps: '<steps items={["One", ["Two", "more " + n], "Three"]} mark={n % 3} onMark={setN} />',
  map: '<map label="Hold" unit="NM" places={[["ABC", [0, 0], "vor"], ["Me", [225, 5 + n], "aircraft", 45]]} tracks={[["Route", ["Me", "ABC"], "solid", "signal"]]} rings={[["ABC", 5, "5 NM"]]} />',
  cells: '<cells items={[1, 0, [0, "mark"], n]} index pointers={[[n % 4, "i"]]} onPress={(at) => setN(at)} />',
  compass: '<compass label="Wind" needles={[[n * 10, "Heading"], [90, "Track", "muted", "dash"]]} winds={[[270, 15, 20]]} strips={[[240, "24"]]} step={10} onChange={(d) => setN(Math.round(d / 10))} />',
  vectors: '<vectors label="Wind" unit="kt" arrows={[["Air", 60, 80 + n, "signal"], ["Wind", 270, 20, "muted", "from"]]} sum="Ground" angle />',
  runway: '<runway label="Landing" name="24" length={6000} unit="ft" spans={[[1000, 3000 + n * 100, "Roll", "signal"]]} marks={[[1000, "Aim"]]} remaining displaced={300} />',
  player: '<player label="Steps" step={n % 3} count={3} captions={["a", "b", "c"]} play={400} onChange={setN} />',
  numberline: '<numberline min={-2} max={12} ticks={[[0,"Zero"]]} mark={n} step={1} onMark={setN} />',
  strip: '<strip fractions={[["Now", n, 6],["Half",1,2]]} />',
  distribution: '<distribution label="Scores" values={[0, n, 2, 3, 4]} width={2} />',
  drawing: '<svg label="Shapes" viewBox="0 0 100 60"><g transform="translate(5 5) rotate(10)"><rect x={n / 3} y={1} width={10} height={5} fill="red" stroke="#ABC" strokeDasharray="3 2" /></g><path d="M0,0L10 10h5" markerEnd="url(#a)" /><arc cx={20} cy={20} r={8} from={0} to={n * 30} cap="round" /><text x={5} y={9} fontSize={9} textAnchor="end">{n}</text></svg>',
  words: '<table columns={["Day", "Cost"]} rows={[[addDays("2026-02-27", n), [(n * 1234.5).toLocaleString("en-US", { style: "currency", currency: "USD" }), "success"]], ["Sum", n.toFixed(2)]]} mark={0} />',
  chart: '<chart kind="bar" label="Share" labels={["a", "b", "c"]} values={[n, 5, 15 - n]} total={20} onChange={(at, value) => setN(at === 0 ? value : n)} />',
};
const engine = await createRuntime();
/** What an answer draws, first, after edits, after one that is undone, and in a guest restored from it. */
function played(text: typeof current, body: string) {
  Object.assign(current, text);
  const programs = compileAnswerUi(
    ':::jsx\nfunction Answer() {\nconst [n, setN] = useState(2)\nreturn (<stack>\n' +
      '<input label="N" type="range" min={0} max={10} value={n} onChange={setN} />\n' +
      body +
      '\n<text>{n === 6 ? [1].find((x) => x > 1).size : n}</text>\n</stack>)\n}\n:::'
  );
  const one = engine.open();
  const other = engine.open();
  try {
    const frames: unknown[] = programs.map((program) => one.install(program));
    for (const n of [5, 6, 1])
      frames.push(one.inputMessage(programs.length, 0, viewChange(0, n)));
    if (body.includes('onMark={setN}'))
      frames.push(one.inputMessage(programs.length, 1, viewMark(0, 0)));
    frames.push(other.restore(one.checkpoint(), programs));
    return frames;
  } finally {
    one.dispose();
    other.dispose();
    Object.assign(current, written);
  }
}
test('the smaller text is less than two thirds as long and has every part', () => {
  const sum = (texts: Texts) => lengths(texts).reduce((all, n) => all + n, 0);
  expect(sum(small)).toBeLessThan((sum(written) * 2) / 3);
  expect(Object.keys(small.parts)).toEqual([...partTags]);
  expect(Object.keys(drawn)).toEqual(expect.arrayContaining([...partTags]));
});
test.each(Object.entries(drawn))(
  'an answer with %s is the same with the smaller text',
  (_, body) => expect(played(small, body)).toEqual(played(written, body))
);
test('an error of the guest reads the same with the smaller text', () => {
  const said = (text: typeof current) => {
    try {
      played(text, '<plot label="x" lines={[["A", "no points"]]} />');
    } catch (error) {
      return (error as Error).message;
    }
    return undefined;
  };
  expect(said(small)).toMatch(/plot/);
  expect(said(small)).toBe(said(written));
});
test('the worker of the package has the smaller text, and no copy of the other', async () => {
  const { source, packed } = await guestTraces();
  const text = await bundled('src/worker.ts', [smallGuest]);
  expect(source.filter((line) => text.includes(line))).toEqual([]);
  expect(packed.filter((line) => text.includes(line)).length).toBeGreaterThan(
    packed.length * 0.9
  );
});
