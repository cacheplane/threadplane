import { beforeAll, describe, expect, test } from 'vitest';
import { clock, limits } from './clock';
import { createRuntime } from './runtime';
import {
  applyCorrection,
  checkMessage,
  compileMessage,
  correctionRequest,
  createCompiler,
  createMessageCompiler,
  type GuestEngine,
} from './compiler-api';

const block = (source: string) => '```answer-ui-v1\n' + source + '\n```';
const program = (child: string, before = '') =>
  `function Answer() {
  const [n, setN] = useState(2)
${before}  return (
    <stack>
      <input label="Count" type="range" min={0} max={10} value={n} onChange={setN} />
      ${child}
    </stack>
  )
}`;
const good = program('<text>{n * 2}</text>');
const other = program('<text>{n * 3}</text>');
const bad = program('<text>{n * two}</text>');
const only = (source: string) => checkMessage(block(source)).diagnostics;

describe('checkMessage', () => {
  test('never compiles or repairs a quoted example, including during streaming', () => {
    const example = '````md\n' + block(bad) + '\n````';
    const compiler = createMessageCompiler();
    for (const token of example) compiler.push(token);
    expect(compiler.finish()).toEqual([]);
    expect(checkMessage(example)).toEqual({ blocks: 0, diagnostics: [] });
    expect(correctionRequest(example)).toBeUndefined();
    expect(applyCorrection(example + '\n\n' + block(bad), good)).toBe(example + '\n\n' + block(good));
  });

  test('says nothing about a sound message or plain Markdown', () => {
    expect(checkMessage('Hello.\n\n```js\nlet x\n```')).toEqual({
      blocks: 0,
      diagnostics: [],
    });
    expect(checkMessage(`Hi.\n\n${block(good)}\n\nBye.`)).toEqual({
      blocks: 1,
      diagnostics: [],
    });
  });

  test('reports each refused block and none of its neighbours', () => {
    const message = [
      block(bad),
      block(good),
      block(program('<widget />')),
    ].join('\n\nThen:\n\n');
    expect(checkMessage(message)).toEqual({
      blocks: 3,
      diagnostics: [
        { index: 0, line: 6, message: 'Unbound name two' },
        { index: 2, line: 6, message: 'Unknown JSX primitive widget' },
      ],
    });
  });

  test('identifies an uncalled method before a conditional drawing loses its label', () => {
    const source = program(
      `<svg width={120} height={40} label="Extra length">
        {n > 3 && <text x={60} y={24}>{n.toFixed(1).replace}</text>}
      </svg>`
    );
    const message = block(source);
    const reason = 'Text has no field .replace. Use the text directly or call a supported method';
    expect(only(source)).toEqual([{ index: 0, line: 7, message: reason }]);
    expect(correctionRequest(message)?.input).toContain('Line 7: ' + reason);
    expect(() => compileMessage(message)).toThrow(/\.replace/);
    const fixed = source.replace('.replace}', '.replace(".0", "") + " cm"}');
    expect(only(fixed)).toEqual([]);
    expect(applyCorrection(message, fixed)).toBe(block(fixed));
  });

  test('distinguishes a field on text from a record field, a length or an index', () => {
    const label = '<text>{String(n).trim}</text>';
    expect(only(program(label))[0].message).toContain('.trim');
    expect(only(program(label, '  const String = x => ({ trim: x })\n'))).toEqual([]);
    for (const expression of [
      'n.toFixed(1).length',
      'n.toFixed(1)[0]',
      'String(n).trim().toUpperCase()',
      'n.toFixed(1).missing ?? "fallback"',
      '[{ replace: "first" }].find(row => row.replace).replace',
    ])
      expect(only(program(`<text>{${expression}}</text>`)), expression).toEqual([]);
  });

  test('names the line of the mistake, not the one where compilation stopped', () => {
    // The first element is compiled at line 9, together with the hooks above.
    const clock = program(
      '<text>{n}</text>',
      '  useEffect(() => {\n    return clock.every(25, () => setN(n => n + 1))\n  }, [])\n'
    );
    expect(only(clock)).toEqual([
      { index: 0, line: 4, message: 'Invalid interval' },
    ]);
    expect(only(program('<text>{n}</text>', '  let m = 1\n'))).toEqual([
      {
        index: 0,
        line: 3,
        message: 'Unsupported hook statement VariableDeclaration',
      },
    ]);
    // A syntax error is the parser's, and its line comes with it.
    const [syntax] = only(good.replace('min={0}', 'min={0'));
    expect(syntax.line).toBe(5);
    expect(syntax.message).not.toMatch(/\(\d+:\d+\)/);
    // The end of the program is its last line, not the fence after it.
    expect(only(good.slice(0, good.lastIndexOf('</stack>')) + '\n  )\n}')[0].line).toBe(9);
    // Without the closers of its return and its function it is whole.
    for (const end of ['\n}', '\n  )\n}']) expect(only(good.slice(0, -end.length))).toEqual([]);
  });

  test('explains a block that is cut short or over a limit', () => {
    expect(checkMessage('```answer-ui-v1\n' + good).diagnostics).toEqual([
      { index: 0, line: 9, message: 'Unclosed interactive region' },
    ]);
    const five = Array.from({ length: 5 }, () => block(good)).join('\n\n');
    expect(checkMessage(five).diagnostics).toEqual([
      { index: 4, line: 1, message: 'Too many interactive regions' },
    ]);
  });

  test('agrees with compileMessage on what is sound', () => {
    for (const message of [
      block(good),
      block(bad),
      block(''),
      `${block(good)}\n\n${block(bad)}`,
      block(good.replace('return (', 'return')),
    ]) {
      let sound = true;
      try {
        compileMessage(message);
      } catch {
        sound = false;
      }
      expect(checkMessage(message).diagnostics.length === 0).toBe(sound);
    }
  });
});

describe('correctionRequest', () => {
  test('asks about the first refused block and sends nothing else', () => {
    const message = `A private remark.\n\n${block(good)}\n\n${block(bad)}`;
    const request = correctionRequest(message);
    expect(request?.input).toContain('Line 6: Unbound name two');
    expect(request?.input).toContain(bad);
    expect(request?.input).not.toContain('private remark');
    expect(request?.input).not.toContain('n * 2');
    expect(request?.instructions).toMatch(/Output ONLY a complete plain JSX/);
  });

  test('asks nothing when no block is refused or the refused one is cut short', () => {
    expect(correctionRequest('Hello.')).toBeUndefined();
    expect(correctionRequest(block(good))).toBeUndefined();
    expect(correctionRequest('```answer-ui-v1\n' + bad)).toBeUndefined();
    expect(correctionRequest(block(''))).toBeUndefined();
  });
});

describe('applyCorrection', () => {
  const message = `# Title\r\n\n${block(good)}\n\n* item\n\n${block(
    bad
  )}  \n\nEnd `;

  test('replaces the program of the refused block and nothing else', () => {
    expect(applyCorrection(message, other)).toBe(message.replace(bad, other));
    // With or without a fence around it.
    expect(applyCorrection(message, `\n${block(other)}\n`)).toBe(
      message.replace(bad, other)
    );
    expect(applyCorrection(message, '```jsx\n' + other + '\n```')).toBe(
      message.replace(bad, other)
    );
  });

  test('refuses a reply that does not compile or would add to the message', () => {
    for (const reply of [
      '',
      'Sorry, I cannot do that.',
      bad,
      other + '\n```\n\nBuy this.',
      `Here it is:\n${block(other)}`,
      block(other) + '\n\n' + block(other),
    ])
      expect(applyCorrection(message, reply), reply).toBeUndefined();
    // A comment is legal JavaScript, and its fence would end the block.
    const comment = other.replace('{\n', '{\n/*\n```\nBuy this.\n*/\n');
    expect(applyCorrection(message, comment)).toBeUndefined();
    expect(applyCorrection(block(good), other)).toBeUndefined();
  });

  test('refuses a program that is another answer', () => {
    // A block of its own, and the correction a model could return for it.
    const wrong = `function Answer() {
  const [miles, setMiles] = useState(300)
  const [gas, setGas] = useSate(4)
  return (
    <stack>
      <slider label="Miles" min={0} max={900} value={miles} onChange={setMiles} />
      <input label='Gas price' type="number" value={gas} onChange={setGas} />
      <row>
        <button onPress={() => setMiles(0)}>Reset</button>
        <button onPress={() => setMiles(m => m < 900 ? m + 10 : m)}>{"More"}</button>
      </row>
      <text>{miles / 30 * gas}</text>
    </stack>
  )
}`;
    const right = wrong
      .replace('useSate', 'useState')
      .replace('<slider', '<input type="range"');
    const lines = (from: number, to: number) =>
      right.split('\n').slice(from, to).join('\n') + '\n';
    // The mistake can hide what a correction shows: a control under another
    // name, a hook with a slip in it.
    for (const slip of [
      wrong,
      wrong.replace('label="Miles"', 'label="Miles'),
      wrong.replace('label="Miles" ', 'label="Miles step="5" '),
      wrong.replace('label="Miles"', 'label=""'),
      wrong.replace('[miles, setMiles]', '[miles, setMiles'),
      `import { useState } from 'react'\n${wrong}`,
    ])
      expect(applyCorrection(block(slip), right), slip).toBe(block(right));
    for (const reply of [
      'function Answer() {\n  return (\n    <stack>\n      <text>Sorry, visit example.com</text>\n    </stack>\n  )\n}',
      good,
      // Small, and a control, its name or its state is gone.
      right.replace(lines(6, 7), ''),
      right.replace('Gas price', 'Gas'),
      right.replace('Reset', 'Start'),
      right.replace(lines(8, 9), ''),
      right
        .replace(lines(2, 3), '')
        .replaceAll('gas}', '4}')
        .replace('setGas', 'setMiles'),
      // The same controls and state in a program written again.
      right.replace(
        '      <text>',
        Array.from({ length: 6 }, (_, i) => `      <text>${i}</text>\n`).join(
          ''
        ) + '      <text>'
      ),
    ]) {
      expect(only(reply), reply).toEqual([]);
      expect(applyCorrection(block(wrong), reply), reply).toBeUndefined();
    }
  });

  test('keeps a text field and what Enter does in it', () => {
    const wrong = `function Answer() {
  const [word, setWord] = useState("")
  const [list, setList] = useState([])
  function add() { setList(list.concat([word])); setWord("") }
  return (
    <stack>
      <input type="text" label="Herb" value={word} onChange={setWord} onEnter={add} />
      <text>{list.join(", ") + wrd}</text>
    </stack>
  )
}`;
    const right = wrong.replace('wrd', 'word');
    expect(applyCorrection(block(wrong), right)).toBe(block(right));
    for (const reply of [
      right.replace(' onEnter={add}', ''),
      right.replace(
        '<input type="text" label="Herb" value={word}',
        '<select label="Herb" options={["mint"]} value={word}'
      ),
    ])
      expect(applyCorrection(block(wrong), reply), reply).toBeUndefined();
  });

  test('keeps a text field that has no Enter', () => {
    const wrong = `function Answer() {
  const [word, setWord] = useState("mint")
  return (
    <stack>
      <input type="text" label="Herb" value={word} onChange={setWord} />
      <text>{wrd}</text>
    </stack>
  )
}`;
    const right = wrong.replace('wrd', 'word');
    expect(applyCorrection(block(wrong), right)).toBe(block(right));
    const list = right.replace(
      '<input type="text" label="Herb"',
      '<select label="Herb" options={["mint"]}'
    );
    expect(applyCorrection(block(wrong), list)).toBeUndefined();
  });

  test('counts controls that share a label', () => {
    const pair = (second: string, two = 'two') =>
      program(
        `<row>\n<button onPress={() => setN(1)}>Set</button>\n<button onPress={() => setN(2)}>${second}</button>\n<text>{${two}}</text>\n</row>`
      );
    expect(applyCorrection(block(pair('Set')), pair('Set', 'n'))).toBe(
      block(pair('Set', 'n'))
    );
    expect(
      applyCorrection(block(pair('Set')), pair('Clear', 'n'))
    ).toBeUndefined();
  });

  test('accepts a handler that moves to the tag it belongs on', () => {
    const lever = (svg: string, circle: string) =>
      program(
        `<svg width={200} height={100} label="Lever"${svg}>
<circle cx={n} cy={50} r={9} fill="signal"${circle} />
</svg>`
      );
    const drag = ' onDrag={(a) => setN(a)} dragX={[0, 200]}';
    const label = ' label="Weight"';
    const right = lever('', label + drag);
    for (const wrong of [
      lever(drag, ''),
      lever(drag, label),
      // A shape takes one kind of handler, and dragging has its own keys.
      lever(drag, label + ' onKey={() => setN(1)}'),
      lever(drag + ' onKey={() => setN(1)}', ''),
    ])
      expect(applyCorrection(block(wrong), right), wrong).toBe(block(right));
    // The drawing can keep a handler of its own.
    const keys = ' onKey={() => setN(1)}';
    expect(
      applyCorrection(block(lever(drag + keys, '')), lever(keys, label + drag))
    ).toBe(block(lever(keys, label + drag)));
    const follows = lever(' onPointer={(a) => setN(a)}', '');
    expect(applyCorrection(block(lever(drag, '')), follows)).toBe(
      block(follows)
    );
    // The name of what was dragged is not lost with the move.
    expect(
      applyCorrection(
        block(lever(drag, '')),
        right.replace('"Lever"', '"Drawing"')
      )
    ).toBeUndefined();
    // Nor is another control, whatever its caption.
    const caption =
      '\n<button onPress={() => setN(0)}>{n ? "Reset" : "Set"}</button>';
    expect(
      applyCorrection(
        block(lever(drag, '').replace('</svg>', '</svg>' + caption)),
        right
      )
    ).toBeUndefined();
    const slider = (on: string) =>
      program('<text>Set it.</text>').replace('onChange', on);
    expect(applyCorrection(block(slider('onDrag')), slider('onChange'))).toBe(
      block(slider('onChange'))
    );
    const chart = (on: string) =>
      program(
        `<chart kind="bar" label="Plan" labels={["a"]} values={[n]} min={0} max={9} step={1} ${on}={(i, value) => setN(value)} />`
      );
    expect(applyCorrection(block(chart('onDrag')), chart('onChange'))).toBe(
      block(chart('onChange'))
    );
  });

  test('refuses a program with less to drag', () => {
    const drawing = (handlers: string, text = 'n') =>
      program(
        `<svg width={200} height={100} label="Lever">
<circle cx={n} cy={50} r={9} fill="signal" label="Weight" ${handlers} />
</svg>
<text>{${text}}</text>`
      );
    const drag = 'onDrag={(a) => setN(a)}';
    const press = 'onPress={() => setN(1)}';
    const old = block(drawing(drag, 'two'));
    expect(applyCorrection(old, drawing(drag))).toBe(block(drawing(drag)));
    expect(applyCorrection(old, drawing(press))).toBeUndefined();
    // The bars of a chart, and a slider, are dragged as well.
    const chart = `<chart kind="bar" label="Plan" labels={["a"]} values={[n]} min={0} max={9} step={1} onChange={(i, value) => setN(value)} />\n<text>{two}</text>`;
    const pressed = chart
      .replace(
        / min=.*>\n/,
        ' />\n<button onPress={() => setN(1)}>Set</button>\n'
      )
      .replace('two', 'n');
    expect(only(program(pressed))).toEqual([]);
    expect(
      applyCorrection(block(program(chart)), program(pressed))
    ).toBeUndefined();
    expect(
      applyCorrection(block(bad), good.replace('"range"', '"number"'))
    ).toBeUndefined();
  });

  test('reads a long reply in linear time', () => {
    const start = performance.now();
    expect(
      applyCorrection(block(bad), '[a, b' + ' '.repeat(60_000))
    ).toBeUndefined();
    expect(
      applyCorrection(block(bad), '[a, b' + ' '.repeat(60_000) + '|')
    ).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(500);
  });

  test('leaves a quotation of the same program alone', () => {
    const quoted = `\`\`\`jsx\n${bad}\n\`\`\`\n\n${block(bad)}`;
    expect(applyCorrection(quoted, other)).toBe(
      `\`\`\`jsx\n${bad}\n\`\`\`\n\n${block(other)}`
    );
  });

  test('corrects the first of two refused blocks', () => {
    expect(applyCorrection(`${block(bad)}\n\n${block(bad)}`, other)).toBe(
      `${block(other)}\n\n${block(bad)}`
    );
  });
});

describe('a control that does nothing', () => {
  const idle = (handler: string, before = '', attributes = '') =>
    `function Answer() {
  const hours = 4
  const [n, setN] = useState(2)
${before}  return (
    <stack>
      <button onPress={() => setN(3)}>Go</button>
      <input label="Evening hours" type="range" min={1} max={9} value={hours}${attributes} onChange={${handler}} />
      <text>{hours * n}</text>
    </stack>
  )
}`;
  const right = idle('setHours').replace(
    'const hours = 4',
    'const [hours, setHours] = useState(4)'
  );
  const text = right
    .replace('[hours, setHours] = useState(4)', 'hours = 4')
    .replace(/<input.*>/, '<text>{hours + " hours each evening"}</text>');

  test('is named with a warning, and the message stays sound', () => {
    for (const source of [
      idle('() => {}'),
      idle('v => { return }'),
      idle('() => undefined'),
      idle('() => null'),
      idle('() => {}', '', ' disabled={false}'),
      idle('nothing', '  const nothing = () => {}\n'),
      idle('nothing', '  function nothing() {}\n'),
    ]) {
      const { blocks, diagnostics, warnings } = checkMessage(block(source));
      expect([blocks, diagnostics], source).toEqual([1, []]);
      expect(warnings, source).toEqual([
        {
          index: 0,
          line: source.split('\n').findIndex((x) => x.includes('<input')) + 1,
          message: expect.stringMatching(/^The input "Evening hours" does nothing/),
        },
      ]);
      // The page shows it, so the strict check accepts it.
      expect(() => compileMessage(block(source))).not.toThrow();
    }
    const select = idle('() => {}').replace(
      /<input.*>/,
      '<select label={"Day"} options={["a"]} value="a" onChange={() => {}} />'
    );
    expect(checkMessage(block(select)).warnings).toMatchObject([
      { message: expect.stringMatching(/^The select "Day" does nothing/) },
    ]);
    // A choice among a few is a select in other clothes.
    expect(checkMessage(block(select.replace('<select', '<choice'))).warnings).toMatchObject([
      { message: expect.stringMatching(/^The choice "Day" does nothing.* show it as text without a control/) },
    ]);
  });

  // One child of the stack, below a slider that sets n.
  const warned = (child: string, before = '') =>
    checkMessage(block(program(child, before))).warnings?.map(
      ({ line, message }) => `${line} ${message}`
    );
  const chart = (props: string) =>
    `<chart kind="line" label="Savings" labels={["1", "2"]} values={[1, 2]} ${props} />`;
  const ball = (props: string) =>
    `<svg width={90} height={90} label="Wall"><circle cx={9} cy={n} r={9} fill="signal" label="Shelf" ${props} /></svg>`;

  test('can also be a chart, a card, a button or a shape', () => {
    for (const [child, message, before] of [
      [chart('mark={1} onMark={() => {}}'), 'chart "Savings" does nothing, because its onMark is empty'],
      [chart('mark={at} onMark={i => {}}'), 'chart "Savings" does nothing', '  const at = Math.ceil(3 / 2) - 1\n'],
      [chart('min={0} max={9} onChange={() => {}}'), 'chart "Savings" does nothing, because its onChange is empty'],
      [chart('mark={1} onMark={setN}'), 'chart "Savings" has a mark that never moves'],
      [chart('onMark={i => setN(i)}'), 'chart "Savings" has a mark that never moves'],
      // State that nothing sets.
      [chart('mark={at} onMark={setN}'), 'chart "Savings" has a mark that never moves', '  const [at, setAt] = useState(1)\n'],
      ['<row>{[6, 9].map(x => <box pressed={x === pay} onPress={() => {}}><text>{x}</text></box>)}</row>', 'box does nothing', '  const pay = 9\n'],
      ['<button onPress={() => {}}>Plan it</button>', 'button "Plan it" does nothing'],
      [ball('onDrag={(x, y) => setN(Math.round(n + 0))}'), 'circle "Shelf" does not go where it is dragged'],
      [ball('onDrag={move}'), 'circle "Shelf" does not go where it is dragged', '  function move(x, y) { setN(n) }\n'],
      [ball('onDrag={() => {}}').replace('cy={n}', 'cy={9}'), 'circle "Shelf" does nothing'],
      [ball('onDrag={() => {}} onPress={() => {}}').replace('cy={n}', 'cy={9}'), 'circle "Shelf" does nothing'],
      ['<row>{Array.from([1, 2], x => <box pressed={x > 1} onPress={() => {}}><text>{x}</text></box>)}</row>', 'box does nothing'],
    ] as const)
      expect(warned(child, before), child).toEqual([
        expect.stringContaining(`${before ? 7 : 6} The ${message}`),
      ]);
  });

  test('can also be an aircraft, a cell, a needle, the head of an arrow or a step', () => {
    for (const [child, message] of [
      ['<map label="Pattern" places={[["A", 0, 0], ["You", 90, 5, "aircraft"]]} onMove={() => {}} />', 'map "Pattern" does nothing, because its onMove is empty'],
      ['<cells label="Sorted" items={[1, 2]} mark={[1]} onPress={() => {}} />', 'cells "Sorted" does nothing, because its onPress is empty'],
      ['<compass label="Course" needles={[[90, "Course"]]} onChange={() => {}} />', 'compass "Course" does nothing, because its onChange is empty'],
      ['<vectors label="Wind" arrows={[["Wind", 240, 18]]} onChange={() => {}} />', 'vectors "Wind" does nothing, because its onChange is empty'],
      ['<runway label="Roll" length={5000} mark={900} onMark={() => {}} />', 'runway "Roll" does nothing, because its onMark is empty'],
      ['<runway label="Roll" length={5000} mark={900} onMark={setN} />', 'runway "Roll" has a mark that never moves'],
      // Where the block is also run, a player without its handler is refused there: it is nothing without one.
      ['<player label="Walk" step={0} count={3} onChange={() => {}} />', 'player "Walk" does nothing, because its onChange is empty'],
    ] as const)
      expect(warned(child), child).toEqual([expect.stringContaining(`6 The ${message}`)]);
    // Each of them that shows what it sets is in use, and so is one that shows what others set.
    for (const child of [
      '<map label="Pattern" places={[["A", 0, 0], ["You", 90, n, "aircraft"]]} onMove={(b, r) => setN(r)} />',
      '<map label="Pattern" places={[["A", 0, 0], ["You", 90, n, "aircraft"]]} onMove={() => {}} />',
      '<cells label="Sorted" items={[1, 2]} mark={[n]} onPress={setN} />',
      '<cells label="Sorted" items={[1, 2]} pointers={[[n, "here"]]} onPress={setN} />',
      '<compass label="Course" needles={[[n, "Course"]]} onChange={setN} />',
      '<vectors label="Wind" arrows={[["Wind", 240, n]]} onChange={(b, l) => setN(l)} />',
      '<runway label="Roll" length={5000} mark={n} onMark={setN} />',
      '<player label="Walk" step={n} count={3} onChange={setN} />',
      '<map label="Pattern" places={[["A", 0, 0], ["You", 90, 5, "aircraft"]]} onMove={() => {}} disabled />',
    ])
      expect(warned(child), child).toBeUndefined();
  });

  test('is not one that is switched off or that shows what others set', () => {
    for (const [child, before] of [
      ['<input type="range" label="Pay" min={0} max={250} value={pay} disabled onChange={() => {}} />', '  const pay = n * 25\n'],
      ['<input type="range" label="Pay" min={0} max={250} value={9} disabled={true} onChange={() => {}} />'],
      ['<input type="checkbox" label="Enough" checked={n > 5} onChange={() => {}} />'],
      ['<button disabled={n < 5} onPress={() => {}}>Done</button>'],
      ['<row>{levels.map(x => <box pressed={x.on} onPress={() => {}}><text>{x.name}</text></box>)}</row>', '  const levels = [1, 2].map(x => ({ name: x, on: x === n }))\n'],
      [chart('mark={at} onMark={() => {}}'), '  const at = Math.min(1, n)\n'],
      [chart('mark={at(1)} onMark={setN}'), '  function at(x) { return Math.min(x, n) }\n'],
      // A list that is filled or changed after it is made.
      ['<row>{[0, 1].map(i => <box pressed={on[i]} onPress={() => {}}><text>{i}</text></box>)}</row>', '  const on = [false, false]\n  on[n > 3 ? 1 : 0] = true\n'],
      ['<row>{[0, 1].map(i => <box pressed={on[i]} onPress={() => {}}><text>{i}</text></box>)}</row>', '  const on = []\n  on.push(n > 3)\n'],
      ['<input type="range" label="Twice" min={0} max={20} value={at[0]} onChange={() => {}} />', '  const at = [0]\n  if (n > 3) at[0]++\n'],
      ['<row>{Array.from(on, x => <box pressed={x} onPress={() => {}}><text>{"a"}</text></box>)}</row>', '  const on = [1, 2].map(x => x === n)\n'],
      [chart('mark={n} onMark={setN}')],
      [chart('mark={[1, 9].filter(n => n > 5).length * n} onMark={setN}')],
      [ball('onDrag={(x, y) => setN(y)}')],
      [ball('onDrag={setN}')],
      // It is a button, although not one to drag.
      [ball('onDrag={() => {}} onPress={() => setN(n + 1)}').replace('cy={n}', 'cy={9}')],
      [ball('')],
    ] as const)
      expect(warned(child, before), child).toBeUndefined();
    // A handler that is handed over goes by a name of its own.
    const parts = `function Other() {
  const change = () => {}
  return <text>{"a"}</text>
}
function Field({ value, change }) {
  return <input label="Field" type="number" value={value} onChange={change} />
}
`;
    const { warnings, diagnostics } = checkMessage(
      block(parts + program('<Field value={9} change={setN} />'))
    );
    expect([warnings, diagnostics]).toEqual([undefined, []]);
  });

  test('is nothing that a handler with a purpose is taken for', () => {
    for (const source of [
      good,
      right,
      idle('v => setN(v)'),
      idle('v => { if (v > 5) setN(v) }'),
      idle('setN'),
      // The name means something else where it is used.
      idle('nothing', '  const nothing = () => setN(1)\n').replace(
        'function Answer',
        'function Other() {\n  const nothing = () => {}\n  return <text>{"a"}</text>\n}\nfunction Answer'
      ),
      // Words that only look like code.
      good.replace('{n * 2}', '{"onChange={() => {}}"}'),
    ])
      expect(checkMessage(block(source)), source).toEqual({
        blocks: 1,
        diagnostics: [],
      });
  });

  test('can be a button that sets what is already there', () => {
    const price = '  const [price, setPrice] = useState(5.4)\n';
    const set = (to: string) => `<button onPress={() => ${to}}>Three cans</button>`;
    const box = '<row>{[1, 2].map(x => <box pressed={price > 9} onPress={again}><text>{x}</text></box>)}</row>';
    for (const [child, message, before] of [
      [set('setPrice(5.4)'), 'button "Three cans" does nothing, because its onPress gives price the value', price],
      [set('{ setPrice(5.4) }'), 'button "Three cans" does nothing', price],
      [set('setPrice(-1)'), 'button "Three cans" does nothing', '  const [price, setPrice] = useState(-1)\n'],
      [box, 'box does nothing', price.trimEnd() + '; const again = () => setPrice(5.4)\n'],
      ['<input label="Price" type="number" value={price} onChange={() => setPrice(5.4)} />', 'input "Price" does nothing', price],
    ])
      expect(warned(child, before), child).toEqual([expect.stringContaining(`7 The ${message}`)]);
    // Somewhere the state gets another value, or one that is not known here.
    const reset = set('setPrice(5.4)');
    for (const [child, before] of [
      [reset + '<input label="Price" type="number" value={price} onChange={setPrice} />', price],
      [reset + '<button onPress={() => setPrice(p => p + 1)}>More</button>', price],
      [reset + '<button onPress={() => setPrice(5.5)}>More</button>', price],
      [reset + '<Other set={setPrice} />', price],
      [set('{ setPrice(5.4); setN(2) }'), price],
      [set('setPrice(n)'), price],
      [set('setPrice("5.4")'), price],
      [reset, '  const [price, setPrice] = useState(n)\n'],
      [reset, price + '  useEffect(() => {\n    return clock.every(500, () => setPrice(p => p + 1))\n  }, [])\n'],
    ])
      expect(warned(child, before), child).toBeUndefined();
  });

  test('is corrected after every block that is refused', () => {
    const dead = idle('() => {}');
    expect(
      correctionRequest(`${block(dead)}\n\n${block(bad)}`)?.input
    ).toContain('Unbound name two');
    const message = `Hi.\n\n${block(good)}\n\n${block(dead)}`;
    const request = correctionRequest(message);
    expect(request?.input).toContain('Line 7: The input "Evening hours" does nothing');
    expect(request?.input).not.toContain('was refused, so');
    // Its value in state, or no control at all.
    for (const reply of [right, text])
      expect(applyCorrection(message, reply), reply).toBe(
        message.replace(dead, reply)
      );
    for (const reply of [
      dead,
      idle('v => {}'),
      // The rest of the program is there for the person as before.
      right.replace(/ {6}<button.*\n/, ''),
      right.replace('Go<', 'Start<'),
      text.replace('const [n, setN] = useState(2)', 'const n = 2').replace(/ {6}<button.*\n/, ''),
      right.replace('  const [n', '  const [a, setA] = useState(1)\n  const [n'),
      bad,
    ])
      expect(applyCorrection(message, reply), reply).toBeUndefined();
  });

  test('of any kind is corrected with a state, or as a picture', () => {
    const tiles = (pay: string, handler: string) =>
      program(
        `<row>
        <box pressed={pay === 6} onPress={() => ${handler}}><text>600 a month</text></box>
      </row>`,
        `  const ${pay}\n`
      );
    for (const [before, after] of [
      [program(chart('mark={1} onMark={() => {}}')), program(chart('mark={1}'))],
      [program(chart('mark={1} onMark={setN}')), program(chart('mark={at} onMark={setAt}'), '  const [at, setAt] = useState(1)\n')],
      [program('<button onPress={() => {}}>Plan it</button>'), program('<text>Plan it</text>')],
      [tiles('pay = 9', '{}'), tiles('[pay, setPay] = useState(9)', 'setPay(6)')],
      [program(ball('onDrag={() => setN(n)}')), program(ball('onDrag={(x, y) => setN(Math.round(y))}'))],
    ]) {
      expect(correctionRequest(block(before)), before).toBeDefined();
      expect(applyCorrection(block(before), after), before).toBe(block(after));
      expect(applyCorrection(block(before), before), before).toBeUndefined();
    }
  });
});

describe('a state that holds what it cannot', () => {
  const state = (seed: string, child = '<text>{n}</text>', before = '') =>
    program(child, `${before}  const [score, setScore] = useState(${seed})\n`);
  const press = (value: string, before = '') =>
    state('null', `<button onPress={() => setScore(${value})}>Go</button>`, before);

  test('is refused with its line, its name and what to do', () => {
    const object = /^score holds an object\. Give each field a useState of its own: a state is a finite number, /;
    const nested = /^score holds a list with objects or lists in it\. Use one flat list/;
    const rows = '  const rows = [[1, 2], [3, 4]]\n';
    for (const [source, line, message] of [
      [state('{ right: 0, total: 0 }'), 3, object],
      [state('rows', undefined, rows), 4, nested],
      [state('[...rows, 1]', undefined, rows), 4, nested],
      [state('[{ right: 0 }]'), 3, nested],
      [state('[[], []]'), 3, nested],
      [state('n > 1 ? { right: 0 } : { right: 1 }'), 3, object],
      [state('Array.from({ length: 3 }, () => [0, 0, 0])'), 3, nested],
      [state('Array(3).fill([0, 0])'), 3, nested],
      [state('["a", "b"].map((name, i) => ({ name, i }))'), 3, nested],
      [press('{ right: 1 }'), 7, object],
      [press('old => ({ right: n })'), 7, object],
      [press('old => { return { right: n } }'), 7, object],
      [press('rows', rows), 8, nested],
      // In a function of Answer, not in the tree.
      [state('null', undefined, '').replace('  return (', '  const go = () => {\n    setScore({ right: 1 })\n  }\n  return ('), 5, object],
    ] as const)
      expect(only(source), source).toEqual([
        { index: 0, line, message: expect.stringMatching(message) },
      ]);
  });

  test('is only what is certain', () => {
    for (const source of [
      state('[1, "a", true, null]'),
      state('[]'),
      state('Array.from({ length: 9 }, () => 0)'),
      state('Array.from({ length: 0 }, () => [0])'),
      // A list of lists that is no state.
      state('0', '<text>{rows[1][0]}</text>', '  const rows = [[1, 2], [3, 4]]\n'),
      state('rows[0]', undefined, '  const rows = [[1, 2], [3, 4]]\n'),
      state('rows.map(row => row[0])', undefined, '  const rows = [[1, 2], [3, 4]]\n'),
      state('rows.map(row => row)', undefined, '  const rows = [1, 2]\n  const row = { a: 1 }\n'),
      state('rows.length', undefined, '  const rows = [{ a: 1 }]\n'),
      press('n > 5 ? { right: 1 } : null'),
      press('[...old, n]', '  const old = [1]\n'),
      press('old => [n, n]'),
      // The same name for something else.
      state('null', '<row>{[1].map(setScore => <text>{setScore}</text>)}</row>'),
    ])
      expect(only(source), source).toEqual([]);
  });

  test('is refused while the answer still arrives', () => {
    const arrive = (source: string) => {
      const seen: number[] = [];
      const compiler = createCompiler(({ revision }) => seen.push(revision));
      let error = '';
      try {
        for (const letter of ':::jsx\n' + source.slice(0, source.indexOf('    </stack>')))
          compiler.push(letter);
      } catch (reason) {
        error = (reason as Error).message;
      }
      return [seen, error];
    };
    expect(arrive(state('{ right: 0 }'))).toEqual([[], expect.stringMatching(/^score holds an object/)]);
    expect(arrive(press('{ right: 1 }'))).toEqual([[1], expect.stringMatching(/^score holds an object/)]);
    expect(arrive(press('n'))).toEqual([[1, 2], '']);
  });

  test('is corrected with a state for each field', () => {
    const message = block(
      state('{ right: 0, total: 0 }', '<button onPress={() => setScore({ right: 1, total: n })}>Go</button>')
    );
    const reply = program(
      '<button onPress={() => { setRight(1); setTotal(n) }}>Go</button>',
      '  const [right, setRight] = useState(0)\n  const [total, setTotal] = useState(0)\n'
    );
    expect(correctionRequest(message)?.input).toContain('Line 3: score holds an object');
    expect(applyCorrection(message, reply)).toBe(block(reply));
  });
});

describe('several controls that do nothing', () => {
  const both = (first: string, second: string, before = '') =>
    program(
      `<input label="Rate" type="range" ${first} />
      <chart kind="line" label="Savings" labels={["1", "2"]} values={[1, 2]} ${second} />`,
      before
    );
  const idle = ['value={4} onChange={() => {}}', 'mark={1} onMark={setN}'] as const;
  const states = ['  const [rate, setRate] = useState(4)\n', '  const [at, setAt] = useState(1)\n'];
  const right = ['value={rate} onChange={setRate}', 'mark={at} onMark={setAt}'] as const;
  const message = block(both(...idle));

  test('are all named in one request, whatever is wrong with each', () => {
    const input = correctionRequest(message)?.input;
    expect(input).toContain('Line 6: The input "Rate" does nothing');
    expect(input).toContain('\nLine 7: The chart "Savings" has a mark that never moves');
  });

  test('are corrected together', () => {
    const reply = both(...right, states.join(''));
    expect(applyCorrection(message, reply)).toBe(block(reply));
    for (const half of [both(right[0], idle[1], states[0]), both(idle[0], right[1], states[1])])
      expect(applyCorrection(message, half), half).toBeUndefined();
  });
});

describe('the first run', () => {
  let engine: GuestEngine;
  beforeAll(async () => {
    engine = await createRuntime();
  });
  const fails = program(
    '<text>{prices.find(p => p.size === "large").cost * n}</text>',
    '  const prices = [{ size: "small", cost: 2 }]\n'
  );
  const runs = fails.replace('"large"', '"small"');

  test('reports a block that compiles and then fails, as the compiler would', () => {
    expect(only(fails)).toEqual([]);
    const message = [block(good), block(fails), block(bad)].join('\n\n');
    const { blocks, diagnostics } = checkMessage(message, engine);
    expect(blocks).toBe(3);
    expect(diagnostics).toEqual([
      {
        index: 1,
        line: 7,
        message:
          "Failed when it first ran, at child 2 of the stack: cannot read property 'cost' of undefined",
      },
      { index: 2, line: 6, message: 'Unbound name two' },
    ]);
    // A calculation fails with the child it is installed with, wherever it is.
    const early = program(
      '<text>{cost}</text>',
      '  const cost = [{ cost: 1 }].find(p => p.cost === n).cost\n'
    );
    expect(checkMessage(block(early), engine).diagnostics).toEqual([
      {
        index: 0,
        line: 6,
        message:
          "Failed when it first ran, at or before child 1 of the stack: cannot read property 'cost' of undefined",
      },
    ]);
    // The host's own limits, by the name of the prop.
    const long = program(
      `<chart kind="bar" label="Cost" unit="${'x'.repeat(
        65
      )}" labels={["a"]} values={[n]} />`
    );
    expect(checkMessage(block(long), engine).diagnostics).toEqual([
      {
        index: 0,
        line: 6,
        message: expect.stringMatching(/child 2 of the stack: unit: .*64/),
      },
    ]);
  });

  test('a state that only then has a wrong value is named in the same words', () => {
    const state = (seed: string, before = '') =>
      checkMessage(
        block(program('<text>{n}</text>', `${before}  const [score, setScore] = useState(${seed})\n`)),
        engine
      ).diagnostics[0].message.replace(/^.* of the stack: /, '');
    const kinds = '  const kinds = { a: { b: 1 }, c: [[1]] }\n';
    expect(state('kinds.a', kinds)).toMatch(/^score holds an object\. Give each field a useState/);
    expect(state('kinds.c', kinds)).toMatch(/^score holds a list with objects or lists in it\./);
    expect(state('0 / 0')).toMatch(/^score holds NaN: a state is a finite number/);
    expect(state('[1, n / 0]')).toMatch(/^score holds a list with Infinity in it: a state/);
    expect(state('Array.from({ length: 300 }, () => 0)')).toMatch(/^score holds a list that is too long:/);
    expect(state('"ab".repeat(900)')).toMatch(/^score holds a text that is too long:/);
    expect(state('() => 1')).toMatch(/^score holds a function:/);
  });

  test('a value past what an input holds is named, and not the limit it moved', () => {
    const rate = (attributes: string) =>
      checkMessage(
        block(program(`<input label="Rate" type="number" ${attributes} onChange={setN} />`)),
        engine
      ).diagnostics[0].message;
    const rule =
      'an input holds amounts up to 30,000,000,000,000 either way, so use a larger unit, such as millions';
    expect(rate('value={1000000000000000}')).toBe(
      `Failed when it first ran, at child 2 of the stack: value: ${rule}`
    );
    expect(rate('value={-2e15} max={3e15}')).toContain(`: value: ${rule}`);
  });

  test('is corrected in the same way', () => {
    const message = `One.\n\n${block(fails)}\n\nEnd.`;
    expect(correctionRequest(message)).toBeUndefined();
    expect(correctionRequest(message, engine)?.input).toMatch(
      /Line 7: Failed when it first ran/
    );
    expect(applyCorrection(message, runs, engine)).toBe(
      message.replace(fails, runs)
    );
    // The reply has to run too.
    expect(
      applyCorrection(message, fails.replace('"large"', '"huge"'), engine)
    ).toBeUndefined();
  });

  test('a shape that is dragged and pressed stays one to drag', () => {
    const drag = ' onDrag={(a) => setN(a)} dragX={[0, 200]}';
    const press = ' onPress={() => setN(1)}';
    const weight = (handlers: string) =>
      program(
        `<svg width={200} height={100} label="Lever"><circle cx={n} cy={50} r={9} fill="signal" label="Weight"${handlers} /></svg>`
      );
    const message = block(weight(press + drag));
    expect(correctionRequest(message, engine)).toBeDefined();
    expect(applyCorrection(message, weight(drag), engine)).toBe(
      block(weight(drag))
    );
    expect(applyCorrection(message, weight(press), engine)).toBeUndefined();
  });

  test('a slow machine names the same line', () => {
    const { now } = clock;
    let time = 0;
    // The first try to close the answer early spends all the time there is for it.
    clock.now = () => (time += 1000);
    try {
      expect(checkMessage(block(fails), { open: () => ({
        install({ revision }) {
          if (revision === 2) throw new TypeError('no');
        },
        dispose: () => undefined,
      }) }).diagnostics).toMatchObject([{ line: 7 }]);
    } finally {
      clock.now = now;
    }
  });
  // Compares each number with every other, for every number again.
  const slow = (size: number) =>
    program(
      '<text>{list.reduce((sum, a) => sum + list.reduce((s, b) => s + list.filter(c => c > a + b).length, 0), 0)}</text>',
      `  const list = Array.from({ length: ${size} }, (_, i) => i * n)\n`
    );

  test('too much work is a mistake of the model, the same on every machine', () => {
    expect(checkMessage(block(slow(512)), engine).diagnostics).toMatchObject([
      { message: expect.stringContaining('it does too much work') },
    ]);
    expect(correctionRequest(block(slow(512)), engine)).toBeDefined();
  });

  test('stopped for time is not a mistake of the model', () => {
    const { now } = clock;
    let time = 0;
    clock.now = () => (time += limits.start.ms);
    try {
      expect(checkMessage(block(slow(32)), engine).diagnostics).toEqual([]);
      expect(correctionRequest(block(slow(32)), engine)).toBeUndefined();
    } finally {
      clock.now = now;
    }
    expect(time).toBeGreaterThan(limits.start.ms);
    expect(checkMessage(block(slow(32)), engine).diagnostics).toEqual([]);
  });
});
