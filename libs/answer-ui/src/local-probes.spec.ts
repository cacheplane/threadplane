import { expect, test } from 'vitest';
import { describeAnswers } from '../eval/describe.mjs';
import { localReader } from '../eval/local-probes';

test('a comparison probes only the selected renderer, even after a display-only reading', () => {
  const item = { tag: 'slice', depth: 0, offset: 1.5 } as const;
  expect(() => localReader({})(item, true)).toThrow('No renderer for slice');
  const read = localReader();
  expect(read(item)?.probe).toBeUndefined();
  expect(read(item, true)?.probe?.outputChanged).toBe(true);
  expect(read({ ...item, disabled: true }, true)?.probe).toBeUndefined();
});

test('a named deletion can accompany a tuple replacement', async () => {
  const [block] = await check(
    'return <edits original="old draft!" changes={[["old","new"],{find:" draft",replacement:""}]} />'
  );
  expect(block.outline.join(' ')).toContain('new!');
});

test('named changes still enforce the tuple limits and reject unknown fields', async () => {
  const invalid = [
    '{find:"",replacement:"two"}',
    '{find:"one",replacement:4}',
    '{find:"one",replacement:"two",occurrence:0}',
    '{find:"one",replacement:"two",occurrence:8193}',
    '{find:"one",replacement:"two",occurrence:1.5}',
    '{find:"one",replacement:"two",unknown:"extra"}',
  ];
  const reports = await render(...invalid.map(fields =>
    'return <edits original="one" changes={[' + fields + ']} />'
  ));
  for (const report of reports) expect(report.blocks[0].failure).toBeTruthy();
});

test('a named edit to a repeated word replays through the real renderer', async () => {
  const [block] = await check(
    'return <edits original="one one" changes={[{find:"one",replacement:"two",occurrence:2}]} />'
  );
  expect(block.outline.join(' ')).toContain('one two');
  expect(block.probes[0].outputChanged).toBe(true);
  expect(block.probes[0].now.join(' ')).toContain('one one');
});

test('a one-letter Unicode sample is probed with a different byte count', async () => {
  const [block] = await check('return <unicode original="B" />');
  expect(block.probes[0].outputChanged).toBe(true);
});

test('balance probes edit a known amount even when the last term is solved', () => {
  const read = localReader();
  const probe = read({
    tag: 'balance',
    depth: 0,
    total: 100,
    solveFor: 'Pauses',
    terms: [['Sessions', 5, 16], ['Pauses', 4, 7]],
  }, true)?.probe;
  expect(probe?.outputChanged).toBe(true);
  expect(probe?.did).toContain('Sessions each');
});

function render(...sources: string[]) {
  return describeAnswers([
    {
      id: 'local',
      domain: 'programming',
      need: 'Verify the result',
      turns: sources,
      replies: sources.map((source) => ({
        question: source,
        text: '```answer-ui-v1\nfunction Answer() {\n' + source + '\n}\n```',
        marks: [],
        ms: 0,
      })),
    },
  ]);
}

async function check(...sources: string[]) {
  const reports = await render(...sources);
  return reports.map((report) => {
    expect(report.blocks).toHaveLength(1);
    const block = report.blocks[0];
    expect(block.failure).toBeUndefined();
    return block;
  });
}

test('reads the trusted views and probes controls against rendered results', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const [block] = await check(`return <stack>
    <lineage />
    <equation original="2x=6" attempt="x=6"/>
    <traces before={[["find",1,"count",2],["load",1,"page",1]]} after={[["find",1,"count",3],["load",1,"page",1]]}/>
    <edits original="Send now" changes={[["Send","Ship"]]}/>
    <regions before="newsletter@1" after="newsletter@2" boxes={[["Headline",8,8,84,20],["Read more",50,72,40,12]]}/>
    <slice offset={1.5}/>
    <unicode original="abc" />
    <motion mode="velocity" points={[[0,6],[4,-2]]} />
    <counterexample limit={2} length={3}/>
    <balance total={90} unit="min" terms={[["Talks",6,12],["Breaks",5,3],["Questions",1,3]]}/>
  </stack>`);
  const start = block.outline.join(' ');
  for (const word of [
    'A contributes 12 twice',
    'First changed field',
    'Ship now',
    'Headline',
    'Regular hexagon',
    '3 of 15',
    '12 min each',
  ])
    expect(start).toContain(word);
  expect(block.controls).toBeGreaterThanOrEqual(8);
  for (const [tag, text] of [
    ['lineage', /record row/i],
    ['equation', /equivalent/i],
    ['traces', /load.*page/],
    ['edits', /Send now/],
    ['regions', /Read more/],
    ['slice', /triangle/i],
    ['unicode', /UTF-8/i],
    ['motion', /distance/i],
    ['counterexample', /31 lists/],
    ['balance', /min each/],
  ] as const) {
    const changed = block.probes.filter(
      (probe) => probe.did.startsWith(tag) && probe.outputChanged
    );
    expect(changed.flatMap((probe) => probe.now).join(' '), tag).toMatch(text);
  }
  expect(Object.getOwnPropertyDescriptor(globalThis, 'document')).toEqual(
    previous
  );
});

test('an overlay must change the image clip and a missing grant cannot provide an interaction', async () => {
  const [overlay, missing] = await check(
    'return <regions before="newsletter@1" after="newsletter@2" boxes={[["Headline",8,8,84,20]]}/>',
    `return <stack>
      <regions before="newsletter@9" boxes={[["Headline",8,8,84,20],["Read more",50,72,40,12]]}/>
      <traces before="missing@1" after="missing@2"/>
      <edits source="missing@1" changes={[["a","b"]]}/>
    </stack>`
  );
  expect(
    overlay.probes.some(
      (probe) =>
        probe.outputChanged && probe.now.some((line) => line.includes('inset('))
    )
  ).toBe(true);
  expect(
    missing.outline.filter((line) => /unavailable/i.test(line))
  ).toHaveLength(3);
  expect(missing.controls).toBe(0);
  expect(missing.probes).toEqual([]);
});

test('a checkbox alone earns no credit and normal guest controls still run', async () => {
  const [block] = await check(`const [n, setN] = useState(0)
    return <stack>
      <input type="range" label="Number" min={0} max={3} value={n} onChange={setN} />
      <metric label="Twice" value={n*2}/>
      <edits original="keep" changes={[["keep","keep"]]}/>
    </stack>`);
  expect(block.controls).toBe(2);
  expect(
    block.probes.find((p) => p.did.startsWith('edits'))?.outputChanged
  ).toBe(false);
  expect(block.probes.find((p) => p.did === 'Number → 3')).toMatchObject({
    outputChanged: true,
  });
});

test('a change between two missing sources earns no guest output credit', async () => {
  const [block] = await check(`const [n, setN] = useState(0)
    return <stack>
      <choice label="Draft" options={["One","Two"]} value={n} onChange={setN}/>
      <edits source={n===0 ? "note@1" : "note@2"} changes={[["A","B"]]}/>
    </stack>`);
  expect(block.controls).toBe(1);
  expect(block.probes.map((probe) => probe.outputChanged)).toEqual([false]);
});
