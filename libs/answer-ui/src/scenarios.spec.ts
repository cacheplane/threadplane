import { expect, test } from 'vitest';
import { isHeld, loadMatrix, questionsFor } from '../eval/matrix.mjs';
import { checkScenarios } from '../eval/scenarios.mjs';

const questions = questionsFor(loadMatrix().filter((t) => !isHeld(t.id) && t.suite === 'everyday'));
function sample(id: string, body: string) {
  const question = questions.find((q) => q.id === id);
  if (!question) throw Error('Missing open question');
  const text = '```answer-ui-v1\nfunction Answer() {\n' + body + '\n}\n```';
  return { ...question, replies: [{ question: question.turns[0], text, marks: [], ms: 0 }] };
}

const slides = `const [x,setX] = useState(-1)
  return <stack>
    <input type="number" label="Offset" min={-9} max={9} value={x} onChange={setX} />
    <facts rows={[["Python", ((x%5)+5)%5], ["JavaScript", x%5]]} />
  </stack>`;
const matching = `const [pos, setPos] = useState(false)
  const scores = pos ? [8, 9, 7] : [7, 8, 9]
  return <stack>
    <input type="checkbox" label="Use positions" checked={pos} onChange={setPos} />
    <table columns={["Index", "Score"]} rows={[30,10,20].map((k,i) => [k, scores[i]])} />
  </stack>`;
const timing = `const [ms,setMs] = useState(80)
  return <stack>
    <input type="range" label="Badge delay" min={0} max={200} step={10} value={ms} onChange={setMs} />
    <metric label="isVisible()" value={ms > 5 ? "Miss" : "Pass"} />
    <metric label="toBeVisible()" value="Pass" />
  </stack>`;
const computed = `const [mode,setMode] = useState("Push")
  return <stack>
    <choice label="Append" options={["Update","Push"]} value={mode} onChange={setMode} />
    <facts rows={[["items().length",2],["size()", mode==="Push" ? 1 : 2]]} />
  </stack>`;

test('the reader can reach both requested states and see the corresponding values', async () => {
  const results = await checkScenarios([
    sample('code-reading-08', slides),
    sample('data-shaping-06', matching),
    sample('testing-03', timing),
    sample('ui-state-05', computed),
  ]);
  expect(results.map((r) => r.review)).toEqual([[], [], [], []]);
  expect(results.every((r) => r.observed)).toBe(true);
}, 20_000);

test('a changing block can omit a case, skip a slider stop, or show the wrong answer', async () => {
  const results = await checkScenarios([
    sample('code-reading-08', slides.replace('max={9}', 'max={5}')),
    sample('data-shaping-06', matching.replace('[8, 9, 7]', '[8, 7, 9]')),
    sample('testing-03', timing.replace('step={10}', 'step={20}')),
    sample('ui-state-05', computed.replace('mode==="Push" ? 1 : 2', '1],["size()",2')),
  ]);
  expect(results.map((r) => r.review)).toEqual([
    [expect.stringMatching(/^6 .*no matching control/)],
    [expect.stringMatching(/^Position .*result unverified/)],
    [expect.stringMatching(/^150 ms .*no matching control/)],
    [expect.stringMatching(/^New array .*result unverified/)],
  ]);
}, 20_000);

test('the selected offset must change even when its output matches the initial state', async () => {
  const ignored = slides.replace('onChange={setX}', 'onChange={v => { if (v !== -6) setX(v) }}');
  const [result] = await checkScenarios([sample('code-reading-08', ignored)]);
  expect(result.review).toEqual([expect.stringMatching(/^−6 .*selection unverified/)]);
}, 20_000);

test('an alignment drawing reports the pairs under the DataFrame score heading', async () => {
  const pairs = (values: string) => values &&
    `{[30,10,20].map((k,i) => <text x={240} y={44+i*28}>{k+" → "+${values}[i]}</text>)}`;
  const review = async (source: string, output: string, heading = 'df: index → score', sibling = '') => {
    const panel = `const [pos, setPos] = useState(false)
    const scores = pos ? [8, 9, 7] : [7, 8, 9]
    return <stack>
      <input type="checkbox" label="Use positions" checked={pos} onChange={setPos} />
      <stack>
        <svg width={320} height={120} label="Assignment">
          <text x={80} y={16}>s: index → value</text>
          <g x={-160}>${pairs(source)}</g>
          <text x={240} y={16}>{${JSON.stringify(heading)}}</text>
          ${pairs(output)}
        </svg>
        ${sibling}
      </stack>
    </stack>`;
    return (await checkScenarios([sample('data-shaping-06', panel)]))[0].review;
  };
  expect(await review('[7,8,9]', 'scores')).toEqual([]);
  expect(await review('[7,8,9]', 'scores', 'DataFrame index -> score')).toEqual([]);
  expect(await review('[7,8,9]', 'scores', 'Score')).toEqual([]);
  expect(await review('scores', '[7,8,9]')).toEqual([expect.stringMatching(/^Position .*result unverified/)]);
  const unverified = [
    expect.stringMatching(/^Label alignment .*initial result unverified/),
    expect.stringMatching(/^Position .*result unverified/),
  ];
  expect(await review('scores', '')).toEqual(unverified);
  expect(await review('scores', 'scores', 'Series: index → score')).toEqual(unverified);
  const direct = `{[30,10,20].map((k,i) => <text>{k+" → "+scores[i]}</text>)}`;
  expect(await review('[7,8,9]', '', 'df: index → score', direct)).toEqual([]);
}, 20_000);

test('an inert button, a reference column and fractional counts cannot satisfy the scenarios', async () => {
  const buttons = slides.replace(/<input[^\n]+/, `<button onPress={() => setX(-1)}>−6</button>
    <button pressed={x===6} onPress={() => setX(6)}>6</button>`);
  const reference = matching.replace('"Score"', '"Score","Reference"').replace('[k, scores[i]]', '[k, 0, scores[i]]');
  const fractional = computed.replace('length",2', 'length",mode==="Push" ? 2.5 : 2').replace('1 : 2]', '1 : 2.5]');
  const results = await checkScenarios([
    sample('code-reading-08', buttons),
    sample('data-shaping-06', reference),
    sample('ui-state-05', fractional),
  ]);
  const unknown = expect.stringMatching(/result unverified/);
  expect(results.map((r) => r.review)).toEqual([
    [expect.stringMatching(/^−6 .*selection unverified/)], [unknown, unknown], [unknown, unknown],
  ]);
}, 20_000);

test('both assertion modes follow badge appearance while the first check stays fixed', async () => {
  const panel = `const [mode, setMode] = useState("Retrying")
    const [badge, setBadge] = useState(80)
    const [check, setCheck] = useState(90)
    const result = badge <= check ? "Passes" : mode === "One-shot" ? "Fails" : "Waits and retries"
    return <stack>
      <input type="range" label="First check" min={0} max={200} value={check} onChange={setCheck} />
      <choice label="Assertion" options={["Retrying", "One-shot"]} value={mode} onChange={setMode} />
      <input type="range" label="Badge appears" min={0} max={200} value={badge} onChange={setBadge} />
      <metric label="Result" value={result} />
    </stack>`;
  const review = async (body: string) => (await checkScenarios([sample('testing-03', body)]))[0].review;
  expect(await review(panel)).toEqual([]);
  const trace = panel.replaceAll('One-shot', 'One check')
    .replace('return <stack>', 'const [at,setAt]=useState(0)\nreturn <stack>')
    .replace('<metric label="Result" value={result} />', `<player label="Step" count={2} step={at} onChange={setAt} />
      <code lines={["click()", "assert()"]} mark={at+1} notes={[[at+1, at ? result : "Start"]]} />`);
  expect(await review(trace)).toEqual([]);
  expect(await review(trace.replace('onChange={setAt}', 'onChange={() => setAt(0)}'))).not.toEqual([]);
  expect(await review(panel.replace('Waits and retries', 'Fails'))).toEqual([expect.stringMatching(/^150 ms .*unverified/)]);
  expect(await review(panel.replace('Badge appears', 'First check'))).toEqual([
    expect.stringMatching(/^0 ms .*no matching control/), expect.stringMatching(/^150 ms .*no matching control/),
  ]);
}, 20_000);

test('a player can show a computed value only after the final read', async () => {
  const body = computed.replace('return <stack>', `const [at,setAt]=useState(0)
    return <stack><player label="Read" count={2} step={at} onChange={setAt} />`)
    .replace('mode===', 'at===0 ? "pending" : mode===');
  const [report] = await checkScenarios([sample('ui-state-05', body)]);
  expect(report.review).toEqual([]);
});

test('reject mixed runs before touching any replies', async () => {
  const open = sample('code-reading-08', slides);
  const held = { ...open, id: 'synthetic-scenario-0', get replies(): never { throw Error('read a reply'); } };
  expect(isHeld(held.id)).toBe(true);
  await expect(checkScenarios([open, held])).rejects.toThrow('open run only');
});
