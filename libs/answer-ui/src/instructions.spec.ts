import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { answerUiLimits } from '@threadplane/content/messages';
import {
  compileAnswerUi,
  compileMessage,
  instructions,
  messageInstructions,
} from './compiler-api';
import { viewChart } from './primitives';
import { createRuntime } from './runtime';
import {
  capabilityCatalog,
  messageInstructions as legacyInstructions,
} from '../eval/legacy';
import { messageProfile, profile } from '../server/profile';

const root = resolve(import.meta.dirname, '..');
function cli(...args: string[]) {
  return execFileSync(
    process.execPath,
    ['--import', 'tsx', 'package/cli.ts', ...args],
    { cwd: root, encoding: 'utf8' }
  );
}

test('both profiles explain what runs locally and restrict references to supplied evidence', () => {
  for (const text of [instructions(), messageInstructions()]) {
    for (const tag of [
      'lineage',
      'traces',
      'edits',
      'regions',
      'slice',
      'solid',
      'frames',
      'counterexample',
      'equation',
      'balance',
    ])
      expect(text).toContain(tag + ': {');
    expect(text).toContain('name@revision');
    expect(text).toContain('ax+by+cz=d');
    expect(text).toContain('outermost first');
    expect(text).toContain('rowKeys');
    expect(text).toContain('Local controls built in');
    expect(text).toContain('limit archived then one visible');
    expect(text).toMatch(/counterexample: .*built-in.*sample.*fit length/);
  }
});

test('the compiler entry returns exactly what the CLI prints', () => {
  expect(cli('instructions', '--message')).toBe(messageInstructions() + '\n');
  expect(cli('instructions')).toBe(instructions() + '\n');
  expect(messageInstructions()).toBe(messageProfile);
  expect(instructions()).toBe(profile);
  expect(messageInstructions()).not.toBe(instructions());
}, 30000);

test('dynamic instruction calls direct the caller to middleware', () => {
  for (const render of [instructions, messageInstructions]) {
    for (const args of [
      [['Show a cube.']],
      [undefined],
      [[], { intent: 'agent' }],
    ]) {
      expect(() => Reflect.apply(render, undefined, args)).toThrow(
        'Use createAnswerUi'
      );
    }
  }
});

test('the CLI rejects retired options before reading any conversation', () => {
  expect(cli('--help')).not.toMatch(
    /--(?:turns|catalog|previous-block|model-intent|agent-intent)/
  );
  for (const flags of [
    ['--catalog'],
    ['--turns', 'private-conversation.json', '--previous-block'],
    ['--turns', '-', '--agent-intent'],
    ['--turns', '-', '--model-intent'],
  ]) {
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'package/cli.ts', 'instructions', ...flags],
      { cwd: root, input: 'private-conversation', encoding: 'utf8' }
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Use createAnswerUi from @threadplane/middleware/answer-ui');
    expect(result.stderr).not.toContain('private-conversation');
  }
}, 60000);

test('the historical catalog and selector remain reproducible in benchmarks', () => {
  const replay = (turns: string[], ...flags: string[]) =>
    execFileSync(
      process.execPath,
      ['--import', 'tsx', 'eval/legacy/cli.ts', ...flags],
      { cwd: root, input: JSON.stringify(turns), encoding: 'utf8' }
    );
  expect(JSON.parse(replay([], '--catalog'))).toEqual(capabilityCatalog);
  expect(capabilityCatalog.semantic.subjects.code).toEqual(['execution']);
  expect(Object.keys(capabilityCatalog.followUpIntent).sort()).toEqual([
    'changed',
    'explain',
    'inspect',
    'modify',
    'previous',
    'replace',
  ]);
  const turns = ['Rotate a unit cube.', 'Let me move the plane.'];
  const selected = replay(turns, '--turns', '-');
  expect(selected).toBe(legacyInstructions(turns) + '\n');
  expect(selected).toContain('slice: {');
  expect(selected).toContain('solid: {');
  expect(selected).not.toContain('runway: {');
  const delegated = legacyInstructions(turns, { intent: 'agent' });
  expect(delegated).toContain('answer-ui-v1');
  expect(delegated).not.toContain('slice: {');
  expect(legacyInstructions(['Just the number.'], { intent: 'agent' })).toBe(
    delegated
  );
  expect(legacyInstructions(['Show a recursive call stack.'])).toContain(
    'frames: {'
  );
  const edit = ['Give me a calculator on its own.', 'Make it 16 instead.'];
  const previous = replay(edit, '--turns', '-', '--previous-block');
  expect(previous).toBe(
    legacyInstructions(edit, { previousBlock: true }) + '\n'
  );
  expect(previous).not.toBe(legacyInstructions(edit) + '\n');
}, 60000);

test('the message instructions name the shared tag and block limit and forbid quoting a block', () => {
  const { language, blocks } = answerUiLimits();
  const text = messageInstructions();
  expect(text).toContain('```' + language + '\n');
  expect(blocks).toBe(4);
  expect(text).toContain('Use at most four');
  expect(text).toMatch(/Never quote or nest an interactive block/);
  expect(text).toMatch(/column one/);
  // The single-file contract has no fence to quote.
  expect(instructions()).not.toMatch(/Never quote or nest/);
});

const wrap = (declarations: string, body: string) =>
  ':::jsx\nfunction Answer(){\n' +
  declarations +
  '\nreturn <stack>\n' +
  body +
  '\n</stack>}\n:::';
test('the chart handler the instructions show moves a value', async () => {
  const handler = 'onChange={(i, v, all) => setList(all)}';
  for (const text of [instructions(), messageInstructions()]) {
    expect(text).toContain(handler);
    expect(text).toContain('Parts of a fixed amount need total');
  }
  const guest = (await createRuntime()).open();
  try {
    const frame = guest.install(
      compileAnswerUi(
        wrap(
          'const [list,setList]=useState([1,2])',
          '<chart kind="bar" label="Hours" labels={["A","B"]} values={list} ' + handler + ' />'
        )
      )[0]
    );
    const reply = guest.inputMessage(frame.revision, 0, viewChart(0, 1, 3));
    expect(reply).toMatchObject({ nodes: [{ items: [{ series: [["", [1, 3]]] }] }] });
  } finally {
    guest.dispose();
  }
});
test('the trace in the instructions follows repeated visits to a line in either direction', async () => {
  const player = '<player count={trace.length} step={i} onChange={setI} />';
  const listing = '<code language="js" lines={source} mark={line} notes={[[line,state]]} />';
  const setup = 'const [i,setI]=useState(0)';
  const read = 'const [line,state]=trace[i]';
  for (const text of [instructions(), messageInstructions()]) {
    for (const fragment of [setup, read, player, listing]) expect(text).toContain(fragment);
  }
  const source = ['const nums = [3, 1, 4]', 'const answer = nums.reduce((acc, n) => {',
    '  return acc * 10 + n', '}, 0)'];
  const guest = (await createRuntime()).open();
  try {
    const body = wrap([
      setup, 'const source=' + JSON.stringify(source),
      'const trace=[[4,"acc = 0"],[3,"acc = 3"],[3,"acc = 31"],[3,"acc = 314"]]', read,
    ].join('\n'), player + '\n' + listing);
    let frame = compileAnswerUi(body).map((p) => guest.install(p)).at(-1);
    if (!frame) throw Error('Missing trace');
    for (const i of [1, 2, 3, 2, 0]) {
      frame = guest.input(frame.revision, 0, viewChart(0, 0, i));
      const n = [3, 1, 4].slice(0, i).reduce((acc, digit) => acc * 10 + digit, 0);
      const line = i ? 3 : 4;
      expect(frame.nodes).toMatchObject([
        { items: [{ tag: 'player', step: i }] },
        { items: [{ tag: 'code', lines: source, mark: [line], notes: [[line, 'acc = ' + n]] }] },
      ]);
    }
  } finally {
    guest.dispose();
  }
});

test('the instructions ask for names on several markers and no colors in captions', () => {
  for (const text of [instructions(), messageInstructions()]) {
    expect(text).toContain('Write a name beside each of several markers.');
    expect(text).toContain('Keep captions outside SVG and free of color names.');
    expect(text).toContain('svg: {width:N, height:N, label:string},');
  }
  // The length with the tags for words, tables and drawings. Each new piece
  // of advice has to pay for itself here.
  expect(messageInstructions().length).toBeLessThanOrEqual(32000);
});
test('the instructions state the state seeds and text tones the compiler and guest accept', async () => {
  for (const text of [instructions(), messageInstructions()]) {
    expect(text).toContain(
      'a finite number, a boolean, a string of at most 1,024 characters, null, or a flat array of at most 256 such values'
    );
    expect(text).not.toContain('number, boolean or flat number array');
    expect(text).toContain('tone?:Paint');
    expect(text).not.toContain('tone?:"muted"');
  }
  const guest = (await createRuntime()).open();
  try {
    const [program] = compileAnswerUi(
      wrap(
        'const [name]=useState("' +
          'x'.repeat(1024) +
          '")\nconst [mixed]=useState([1,true,"a",null])\nconst [many]=useState(Array.from({length:256},(_,i)=>i))',
        ['ink', 'muted', 'signal', 'tint', 'paper']
          .map((tone) => '<text tone="' + tone + '">{name.length+mixed.length+many.length}</text>')
          .join('\n')
      )
    );
    const frame = guest.install(program);
    const node = frame.nodes[0];
    if (node.type !== 'view') throw Error('Expected JSX');
    expect(node.items.map((item) => item.tone)).toContain('ink');
  } finally {
    guest.dispose();
  }
  for (const [seed, tone] of [
    ['"' + 'x'.repeat(1025) + '"', 'ink'],
    ['[[1]]', 'ink'],
    ['Array.from({length:257},(_,i)=>i)', 'ink'],
    ['1', 'purple'],
  ]) {
    const refused = (await createRuntime()).open();
    try {
      expect(() =>
        refused.install(
          compileAnswerUi(
            wrap(
              'const [value]=useState(' + seed + ')',
              '<text tone="' + tone + '">{String(value).length}</text>'
            )
          )[0]
        )
      ).toThrow();
    } finally {
      refused.dispose();
    }
  }
});

test('the limits of clocks, names and options are the real ones', async () => {
  const clock = (period: string) =>
    wrap(
      'const [on,setOn]=useState(false)\nconst [t,setT]=useState(0)\nconst ms=500\nuseEffect(()=>{ if(!on) return\nreturn clock.every(' +
        period +
        ',()=>setT(n=>n+1)) },[on])',
      '<button onPress={()=>setOn(true)}>Start</button>\n<text>{t+ms}</text>'
    );
  const select = (options: number, name: number) =>
    wrap(
      'const [value,setValue]=useState("0")',
      '<select label="' +
        'x'.repeat(name) +
        '" options={Array.from({length:' +
        options +
        '},(_,i)=>String(i))} value={value} onChange={setValue} />'
    );
  for (const text of [instructions(), messageInstructions()]) {
    expect(text).toContain("A clock's period is a literal integer, 50 to 60000 ms.");
  }
  const engine = await createRuntime();
  const install = (source: string) => {
    const guest = engine.open();
    try {
      guest.install(compileAnswerUi(source)[0]);
    } finally {
      guest.dispose();
    }
  };
  // A name past its limit is cut, and never costs the reader the answer.
  for (const source of [clock('50'), clock('60000'), select(256, 120), select(48, 121)]) install(source);
  for (const source of [
    clock('49'),
    clock('60001'),
    clock('50.5'),
    clock('ms'),
    select(257, 120),
  ])
    expect(() => install(source)).toThrow();
});

test('the instructions keep every control alive and math readable', () => {
  for (const text of [instructions(), messageInstructions()]) {
    expect(text).toContain(
      'Every control reads a useState value that its handler sets. A fixed value is text, never a control.'
    );
    expect(text).toContain('String, Number, Boolean,');
    expect(text).toContain('at most 12 dots');
    expect(text).toContain('positions within ±1e12');
    expect(text).toContain('ellipse: Fill & {cx:N,cy:N,rx:N,ry:N}');
  }
  expect(messageInstructions()).toContain('Write math as plain text, not LaTeX.');
});

test('every advertised example compiles, opens and says what its formula gives', async () => {
  const { language } = answerUiLimits();
  const samples = messageInstructions()
    .split('for their syntax and their three parts:\n')[1]
    .split('\n\nOptional pure components')[0]
    .split('\n\nAnother, for a curve:\n');
  expect(samples).toHaveLength(2);
  const runtime = await createRuntime();
  // A ladder of 4 m one metre out, and coffee of 90 °C after 12 minutes.
  const results = ['76°', 'after 10 min'];
  for (const [i, sample] of samples.entries()) {
    const regions = compileMessage(
      'Intro.\n\n```' + language + '\n' + sample + '\n```\n\nDone.'
    );
    expect(regions).toHaveLength(1);
    const guest = runtime.open();
    try {
      const frames = regions[0].map((program) => guest.install(program));
      expect(JSON.stringify(frames.at(-1))).toContain(results[i]);
    } finally {
      guest.dispose();
    }
  }
});

test('the requested deliverable determines the message before the JSX rules apply', () => {
  const [message, jsx] = messageInstructions().split('These rules apply only INSIDE each interactive block.');
  expect(message).toContain('Prose only');
  expect(message).toContain('Block only');
  expect(message).toContain('Prose and block');
  expect(message).toContain('Count words or characters');
  expect(message).not.toContain('always include a working block');
  expect(jsx).not.toContain('never at an end of the range');
  expect(jsx).not.toContain('make those the controls');
  expect(jsx).not.toContain('never one behind a switch');
  expect(jsx).toMatch(/cells: \{[^\n]*\bcolumns\?:N/);
  expect(message).toContain('every named case');
  expect(message).toContain('signed inputs');
  expect(message).toContain('teaching a result');
  expect(message).toContain('order or state');
  expect(message).toContain('visible result beyond the control');
  expect(message).toContain('Do not label sections that already have a name');
  expect(messageInstructions()).toContain('Check the first line before sending');
  expect(message).toContain('use a player to reveal summands');
  expect(jsx).toContain('step of at least 0.001');
});

test('the instructions keep words and example in agreement and follow-ups short', () => {
  const text = messageInstructions();
  expect(text).toContain('open the example at the settings of your main result');
  expect(text).toContain('let the example give the figure');
  expect(text).toContain('never repeat it');
  // The earlier example is still on screen, so a new value needs no copy of it,
  // but only where that example has the control and shows the result.
  expect(text).toContain('name the control and the value to set');
  expect(text).toContain('claim nothing about their controls');
  // "What about 260?" outranks a note that still says 190, also one message
  // later, until they move that control again.
  expect(text).toContain('The newest thing they said or did wins');
  expect(text).toContain('a value they stated since then replaces its control, unless the note says it moved later');
  // Rent at 1,250 in a budget does not give the figures of another split.
  expect(text).toContain('A total moves a chart\'s other parts too');
  // A single file has no words beside it and no conversation.
  expect(instructions()).not.toMatch(/earlier example|let the example give/);
});
