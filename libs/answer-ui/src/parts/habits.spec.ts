import { expect, test } from 'vitest';
import type { ViewItem } from '../api';
import { compileAnswerUi } from '../compiler-api';
import { createRuntime } from '../runtime';
import { guestCut, guestHabits } from './habits';

const { cut, cuts } = new Function(`${guestCut}return {cut,cuts}`)() as {
  cut: (text: string, most: number) => string;
  cuts: (all: string[], most: number) => string[];
};
const placeOf = new Function('read', 'rest', `${guestHabits}return placeOf`)((v: unknown) => v, {}) as (
  names: string[],
  v: unknown,
  named?: boolean
) => number;

const engine = await createRuntime();
/** The first item that a program with this body draws, in the engine of the guest. */
function drawn(body: string): ViewItem {
  const guest = engine.open();
  try {
    const frame = compileAnswerUi(':::jsx\nfunction Answer(){\nreturn (<stack>\n' + body + '\n</stack>)\n}\n:::')
      .map((p) => guest.install(p))
      .at(-1);
    return (frame?.nodes as { items: ViewItem[] }[])[0].items[0];
  } finally {
    guest.dispose();
  }
}

test('words past their place end in an ellipsis, and fill it', () => {
  expect(cut('abcdef', 6)).toBe('abcdef');
  expect(cut('abcdefg', 6)).toBe('abcde\u2026');
  expect(cut('', 6)).toBe('');
});

test('a cut never goes through what a reader sees as one character', () => {
  const family = '\u{1f469}\u200d\u{1f469}\u200d\u{1f467}';
  for (const [name, one] of Object.entries({
    plane: '\u{1f6eb}',
    family,
    'skin tone': '\u{1f44b}\u{1f3fd}',
    heart: '\u2764\ufe0f',
    accent: 'e\u0301',
    keycap: '1\ufe0f\u20e3',
    flag: '\u{1f1e8}\u{1f1ed}',
    'flag of a region': '\u{1f3f4}\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}',
  }))
    // Wherever the cut falls, what is left is a run of whole ones.
    for (let most = 2; most < 4 * one.length; most++) {
      const text = cut(one.repeat(8), most);
      expect(text.length, name).toBeLessThanOrEqual(most);
      expect(text, name + ' at ' + most).toBe(one.repeat(Math.floor((most - 1) / one.length)) + '\u2026');
    }
  // A flag after a letter begins at an odd place.
  expect(cut('a' + '\u{1f1e8}\u{1f1ed}'.repeat(3), 9)).toBe('a\u{1f1e8}\u{1f1ed}\u2026');
});

test('long names that begin alike keep their ends, so they can be told apart', () => {
  const long = 'Transmission control protocol host ';
  expect(cuts([long + 'number one', long + 'number two', 'DNS'], 40)).toEqual([
    'Transmission contro\u2026ocol host number one',
    'Transmission contro\u2026ocol host number two',
    'DNS',
  ]);
  // One that is the same name twice stays the same twice, and one alone is cut at its end.
  expect(new Set(cuts([long.repeat(2), long.repeat(2)], 40)).size).toBe(1);
  expect(cuts([long.repeat(2)], 40)[0]).toBe('Transmission control protocol host Tran\u2026');
  const [a, b] = cuts(['\u{1f6eb}'.repeat(30) + 'a', '\u{1f6eb}'.repeat(30) + 'b'], 40);
  for (const text of [a, b]) {
    expect(text.length).toBeLessThanOrEqual(40);
    expect(text).not.toMatch(/\p{Cs}/u);
  }
  expect(a).not.toBe(b);
  // Where the ends are alike too, they keep what is different between them.
  const between = (word: string) => long.repeat(3) + word + ' in the network of the company'.repeat(3);
  const three = cuts(['east', 'west', 'the middle'].map(between), 40);
  expect(new Set(three).size).toBe(3);
  ['east', 'west', 'the'].forEach((word, i) => expect(three[i]).toMatch(new RegExp(`^Transmission .*\u2026.* ${word} .*\u2026$`)));
  for (const text of three) expect(text.length).toBeLessThanOrEqual(40);
});

test('spans, parts and actors that differ only in their middles stay different', () => {
  const [a, b] = ['east', 'west'].map((word) => 'The service that keeps sessions '.repeat(5) + word + ' of the people who are signed in'.repeat(5));
  for (const [body, names] of [
    [`<timeline spans={[["${a}",1,2],["${b}",2,3]]} />`, (item: ViewItem) => (item.spans as unknown as [string][]).map(([name]) => name)],
    [`<meter parts={[["${a}",1],["${b}",2]]} />`, (item: ViewItem) => (item.parts as unknown as [string][]).map(([name]) => name)],
    [`<sequence messages={[["${a}","${b}","x"]]} />`, (item: ViewItem) => item.actors as string[]],
    [`<graph nodes={["${a}","${b}"]} />`, (item: ViewItem) => (item.nodes as unknown as [string][]).map(([name]) => name)],
    [`<plot lines={[["${a}",[[0,1],[1,2]]],["${b}",[[0,3],[1,4]]]]} />`, (item: ViewItem) => (item.lines as unknown as [string][]).map(([name]) => name)],
    [`<plot lines={[["${a}",[[0,1],[1,2]]]]} rules={[["${b}","y",3]]} />`, (item: ViewItem) => [...(item.lines as unknown as [string][]), ...(item.rules as unknown as [string][])].map(([name]) => name)],
    [`<map unit="NM" places={[["${a}",10,20],["${b}",20,30]]} />`, (item: ViewItem) => (item.places as unknown as [string][]).map(([name]) => name)],
    [`<vectors arrows={[["${a}",10,20],["${b}",20,30]]} />`, (item: ViewItem) => (item.arrows as unknown as [string][]).map(([name]) => name)],
  ] as [string, (item: ViewItem) => string[]][]) {
    const [first, second] = names(drawn(body));
    expect(first, body).toContain('east');
    expect(second, body).toContain('west');
  }
});

test('a name is found as it was written, whatever its case and the breaks in it', () => {
  const names = ['Load balancer', 'Queue\n  of jobs', '3'];
  expect(['Load balancer', ' load  BALANCER ', 'Queue of jobs', 'queue\nof jobs', '3', 3, 2, 'Load'].map((v) => placeOf(names, v))).toEqual([
    0, 0, 1, 1, 2, -1, 2, -1,
  ]);
});

const label = 'Everything that '.repeat(10);
test.each([
  '<sequence messages={[["a","b","x"]]}',
  '<tokens parts={[["a","b"]]}',
  '<graph nodes={["a"]}',
  '<cells items={[1]}',
  '<player count={3} onChange={(i) => i}',
  '<meter value={3}',
  '<timeline spans={[["a",1,2]]}',
  '<runway length={5000}',
  '<steps items={["a"]}',
  '<formula value="x"',
  '<code value="x"',
  '<plot dots={[["a",1,1]]}',
  '<vectors arrows={[["a",1,1]]}',
])('a long label of %s ends in an ellipsis at 120 characters, as those of all tags do', (tag) => {
  expect(drawn(`${tag} label="${label}" />`).label).toBe(label.slice(0, 119) + '\u2026');
  const family = '\u{1f469}\u200d\u{1f469}\u200d\u{1f467}';
  expect(drawn(`${tag} label="${'x'.repeat(116) + family}" />`).label).toBe('x'.repeat(116) + '\u2026');
});

test.each([
  ['the name of a line', (text: string) => `<plot lines={[["${text}",[[0,1],[1,2]]]]} />`, 120],
  ['a dot', (text: string) => `<plot dots={[["${text}",1,1]]} />`, 120],
  ['a tick', (text: string) => `<plot dots={[["a",1,1]]} xTicks={[[1,"${text}"]]} />`, 24],
  ['the name of an axis', (text: string) => `<plot x="${text}" dots={[["a",1,1]]} />`, 120],
  ['an arrow', (text: string) => `<vectors arrows={[["${text}",10,20]]} />`, 80],
  ['a sum', (text: string) => `<vectors arrows={[["a",10,20]]} sum="${text}" />`, 80],
])('%s too long for its place is cut before a whole character and says so', (_, body, most) => {
  const start = 'x'.repeat(most - 2);
  expect(JSON.stringify(drawn(body(start + '\u{1f469}\u200d\u{1f467}')))).toMatch(new RegExp(`"${start}\u2026[" ]`));
});

const name = 'The service that keeps the sessions of the people who are signed in';
test.each([
  ['sequence', `<sequence actors={["${name}","DB"]} messages={[["${name}","DB","read"]]} />`, { messages: [[0, 1, 'read', '']] }],
  ['graph', `<graph nodes={["${name.repeat(2)}","DB"]} edges={[["${name.repeat(2)}","DB"]]} mark="${name.repeat(2)}" />`, { edges: [[0, 1, '']], marked: [0] }],
  [
    'cells',
    `<cells rows={[["${name}",[1,2]],["DB",[3]]]} mark={[[1,"${name}"]]} dim={["${name}"]} pointers={[[0,"i",null,"${name}"]]} spans={[[0,1,"w",null,"${name}"]]} />`,
    { mark: [1], dim: [0, 1], pointers: [[0, 0, 'i']], spans: [[0, 0, 1, 'w']] },
  ],
  [
    'plot',
    `<plot lines={[["${name.repeat(2)} east",[[0,1],[1,2]]],["${name.repeat(2)} west",[[0,3],[1,4]]]]} mark={1} gap={["${name.repeat(2)} east","${name.repeat(2)} west"]} />`,
    { gap: [0, 1, ''] },
  ],
  ['tokens', `<tokens parts={[["-",""],["${name.repeat(10)}","long"]]} mark="${name.repeat(10)}" />`, { mark: 1 }],
])('a %s finds a name that is cut only where it is drawn', (_, body, fields) => {
  const item = drawn(body);
  expect(item).toMatchObject(fields);
  expect(JSON.stringify(item)).toContain('\u2026');
  expect(JSON.stringify(item)).not.toContain(name + '"');
});

test('eight drawings with as many names as they take stay within the work of one answer', () => {
  const of = (count: number, text: string) => `Array.from({length:${count}},(_,i)=>${text})`;
  // Each end is written in another case than its node, and the long names are alike but in their middles.
  const graph = `<graph nodes={${of(40, '"Service number "+i')}} edges={${of(80, '["service number "+i%40,"SERVICE number "+i*7%40,"calls"]')}} />`;
  const alike = (count: number, more: string) => of(count, `["x".repeat(150)+i+"y".repeat(150),${more}]`);
  for (const [body, tag] of [
    [graph, 'graph'],
    [`<graph nodes={${of(40, '"x".repeat(150)+i+"y".repeat(150)')}} />`, 'graph'],
    [`<timeline spans={${alike(24, 'i,i+3')}} />`, 'timeline'],
    [`<plot dots={${alike(12, 'i,i')}} rules={${alike(8, '"y",i')}} lines={${alike(6, '[[0,1],[1,i]]')}} />`, 'plot'],
  ])
    expect(drawn(`<box>${body.repeat(8)}<text>${tag}</text></box>`)).toMatchObject({ tag: 'box' });
});
