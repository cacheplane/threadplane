import { expect, test, vi } from 'vitest';
import * as z from 'zod';
import type { SequenceItem } from '../view/sequence.js';
import { checkSequence, sequenceAttributes, sequenceFields, sequenceGuest } from './sequence.js';
import { guest, record } from './try-guest.js';

const shape = guest(sequenceGuest);
const item = (props: Record<string, unknown>) => shape(props).rest;
// The item as the host takes it: the fields of a sequence and the ones a chart has.
const whole = z.strictObject({
  label: z.string().max(120).optional(),
  mark: z.number().int().min(0).max(127).optional(),
  scrub: z.literal(true).optional(),
  ...sequenceFields,
});
const fields = Object.keys(whole.shape);
const actors = ['Client', 'Server'];

test('actors and messages by position become the fields of the item', () => {
  expect(item({ label: 'Handshake', actors, messages: [[0, 1, 'ClientHello'], [1, 0, 'ServerHello', 'reply']] })).toEqual({
    label: 'Handshake',
    actors: ['Client', 'Server'],
    messages: [[0, 1, 'ClientHello', ''], [1, 0, 'ServerHello', 'reply']],
  });
});

test('a message names its actors by position, by name, or by a position written as text', () => {
  expect(item({ actors, messages: [['Client', 'Server', 'a'], ['server', ' CLIENT ', 'b'], ['0', '1', 'c'], [0.2, 0.9, 'd'], [1, 1, 'e']] }).messages).toEqual([
    [0, 1, 'a', ''],
    [1, 0, 'b', ''],
    [0, 1, 'c', ''],
    [0, 1, 'd', ''],
    [1, 1, 'e', ''],
  ]);
});

test('a message may be a record', () => {
  expect(
    item({
      actors,
      messages: [
        record({ from: 'Client', to: 'Server', text: 'GET /', kind: 'call' }),
        record({ source: 1, target: 0, label: '200', type: 'response' }),
        record({ from: 0, to: 0, message: 'Parse' }),
      ],
    }).messages
  ).toEqual([[0, 1, 'GET /', ''], [1, 0, '200', 'reply'], [0, 0, 'Parse', '']]);
});

test('a message finds an actor whose name is cut where it is drawn, and draws nobody twice', () => {
  const long = 'Transmission control protocol client host ';
  // The two differ only past what is drawn of one name, so they keep their ends.
  const made = item({ actors: [long + 'A', long + 'B', 'DNS'], messages: [[long + 'A', long + 'B', 'SYN'], [(long + 'b').toUpperCase(), 0, 'ACK'], [2, 'dns', 'self']] });
  expect(made).toEqual({
    actors: ['Transmission contro\u2026otocol client host A', 'Transmission contro\u2026otocol client host B', 'DNS'],
    messages: [[0, 1, 'SYN', ''], [1, 0, 'ACK', ''], [2, 2, 'self', '']],
  });
  // Without a list, and for someone the list left out.
  expect(item({ messages: [[long + 'A', 'B', 'x'], [long + 'A', 'B', 'y']] }).actors).toHaveLength(2);
  expect(item({ actors: ['B'], messages: [[long + 'A', 'B', 'x'], [long + 'A', 'B', 'y']] }).actors).toHaveLength(2);
});

test('a message names an actor by the id of its record too', () => {
  expect(item({ actors: [record({ id: 'c', name: 'Client' }), record({ id: 's', name: 'Server' })], messages: [['c', 's', 'a'], ['Server', 'Client', 'b']] })).toEqual({
    actors: ['Client', 'Server'],
    messages: [[0, 1, 'a', ''], [1, 0, 'b', '']],
  });
  // Ids that are numbers count as they are written, and not as places.
  const numbered = ['Client', 'Server', 'DB'].map((name, i) => record({ id: i + 1, name }));
  expect(item({ actors: numbered, messages: [[1, 2, 'a'], [2, 3, 'b']] }).messages).toEqual([[0, 1, 'a', ''], [1, 2, 'b', '']]);
  // One that is no id says that they are places, all of them.
  expect(item({ actors: numbered, messages: [[0, 1, 'a'], [1, 2, 'b']] }).messages).toEqual([[0, 1, 'a', ''], [1, 2, 'b', '']]);
  // The case of an id counts no more than that of a name, and a name as it is written comes first.
  const named = [record({ id: 'Client', name: 'Browser' }), record({ id: 'API', name: 'Backend' })];
  expect(item({ actors: named, messages: [['client', ' api ', 'a'], ['BACKEND', 'Client', 'b']] })).toEqual({
    actors: ['Browser', 'Backend'],
    messages: [[0, 1, 'a', ''], [1, 0, 'b', '']],
  });
  expect(item({ actors: [record({ id: 'API', name: 'Gateway' }), record({ id: 'x', name: 'api' })], messages: [['api', 'API', 'a']] }).messages).toEqual([[1, 0, 'a', '']]);
});

test('without actors, they are whoever speaks, in the order they first do', () => {
  expect(item({ messages: [['Pilot', 'Tower', 'Inbound'], ['Tower', 'Pilot', 'Cleared', 'reply'], ['Tower', 'Ground', 'Handoff'], [' Pilot ', 'Ground', 'Taxi']] })).toEqual({
    actors: ['Pilot', 'Tower', 'Ground'],
    messages: [[0, 1, 'Inbound', ''], [1, 0, 'Cleared', 'reply'], [1, 2, 'Handoff', ''], [0, 2, 'Taxi', '']],
  });
  expect(() => item({ messages: [[0, 1, 'x']] })).toThrow('sequence actors: expected a list of 1 to 6 names, like actors={["Client","Server"]}');
});

test('a kind is a reply, a note or a call, by the words people use', () => {
  const kind = (value: unknown) => (item({ actors, messages: [[0, 1, 'x', value]] }).messages as unknown[][])[0][3];
  expect(['reply', 'return', 'response', 'dashed', 'Reply', 'RETURN'].map(kind)).toEqual(Array(6).fill('reply'));
  expect(['note', 'comment', 'Note'].map(kind)).toEqual(['note', 'note', 'note']);
  expect(['call', 'sync', 'async', 'request', '', undefined, null, 3, true, {}, ['reply']].map(kind)).toEqual(Array(11).fill(''));
});

test('a note is over one actor, or from one to another', () => {
  expect(item({ actors: ['A', 'B', 'C'], messages: [['B', null, 'aside', 'note'], ['A', undefined, 'first', 'note'], ['A', 'C', 'all', 'note'], ['C', 'C', 'own', 'note']] }).messages).toEqual([
    [1, 1, 'aside', 'note'],
    [0, 0, 'first', 'note'],
    [0, 2, 'all', 'note'],
    [2, 2, 'own', 'note'],
  ]);
});

test('a message from an actor that is not there is refused, and the message is named', () => {
  expect(() => item({ actors, messages: [[0, 1, 'a'], [0, 2, 'b']] })).toThrow(
    'sequence messages[1]: 2 is not an actor. Write [from, to, text] and name an actor by its position, 0 to 1, or by its exact name'
  );
  // Someone the list left out, named in a message, joins the others while there is room for one more.
  expect(item({ actors, messages: [['Client', 'Database', 'query']] })).toMatchObject({
    actors: [...actors, 'Database'],
    messages: [[0, actors.length, 'query', '']],
  });
  const full = ['A', 'B', 'C', 'D', 'E', 'F'];
  expect(() => item({ actors: full, messages: [['A', 'G', 'x']] })).toThrow(
    'sequence messages[0]: "G" is not an actor. Write [from, to, text] and name an actor by its position, 0 to 5, or by its exact name. There is room for 6 actors'
  );
  expect(() => item({ actors, messages: [[-1, 0, 'x']] })).toThrow('sequence messages[0]: -1 is not an actor');
  expect(() => item({ actors, messages: [[0, null, 'x']] })).toThrow('sequence messages[0]: an end is not an actor');
  expect(() => item({ actors, messages: ['Client -> Server'] })).toThrow('sequence messages[0]: an end is not an actor');
  expect(() => item({ actors, messages: [[]] })).toThrow('sequence messages[0]:');
});

test('one to six actors with names, and no more than thirty-two messages', () => {
  expect(() => item({ actors: [], messages: [[0, 1, 'Hello']] })).toThrow('sequence actors: expected a list of 1 to 6 names');
  expect(() => item({ actors: 'Client, Server' })).toThrow('sequence actors:');
  expect(() => item({})).toThrow('sequence actors:');
  expect(() => item({ actors: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] })).toThrow('sequence actors: 7 actors are too many to read side by side. Draw 6 or fewer');
  expect(item({ actors: ['A', 'B', 'C', 'D', 'E', 'F'] }).actors).toHaveLength(6);
  expect(() => item({ actors: ['A', ' '] })).toThrow('sequence actors[1]: expected a name');
  expect(() => item({ actors: ['A', {}] })).toThrow('sequence actors[1]: expected a name');
  expect(() => item({ actors, messages: [[0, 1, {}]] })).toThrow('sequence messages[0]: expected text for what is said, like [from, to, "Hello"]');
  const many = Array.from({ length: 33 }, (_, i) => [0, 1, 'm' + i]);
  expect(() => item({ actors, messages: many })).toThrow('sequence messages: 33 messages are too many to read. Draw 32 or fewer');
  expect(item({ actors, messages: many.slice(0, 32) }).messages).toHaveLength(32);
  expect(() => item({ actors, messages: 'hello' })).toThrow('sequence messages: expected a list of [from, to, text]');
  expect(item({ actors })).toEqual({ actors, messages: [] });
});

test('names and words are trimmed and cut to what fits', () => {
  const made = item({ actors: ['  Client ', 'S'.repeat(60), record({ name: 'Queue' }), 7], messages: [[0, 1, '  hello  '], [0, 1, 'x'.repeat(400)], [0, 1], [0, 1, 42]] }) as unknown as SequenceItem;
  expect(made.actors).toEqual(['Client', 'S'.repeat(39) + '\u2026', 'Queue', '7']);
  expect(made.messages.map((message) => message[2].length)).toEqual([5, 240, 0, 2]);
  expect(item({ actors, title: ' Login ' }).label).toBe('Login');
  expect(item({ actors, caption: 'Login', label: 'Sign in' }).label).toBe('Sign in');
  expect('label' in item({ actors, label: '' })).toBe(false);
});

test('a mark without a handler is kept only where there is such a message', () => {
  const messages = [[0, 1, 'a'], [1, 0, 'b'], [0, 1, 'c']];
  expect(item({ actors, messages, mark: 1 }).mark).toBe(1);
  expect(item({ actors, messages, mark: '2' }).mark).toBe(2);
  expect(item({ actors, messages, mark: 1.4 }).mark).toBe(1);
  for (const none of [undefined, null, -1, 3, 99, 'now', NaN]) {
    const rest = item({ actors, messages, mark: none });
    expect('mark' in rest).toBe(false);
    expect('scrub' in rest).toBe(false);
  }
  for (const key of ['current', 'active', 'step']) expect(item({ actors, messages, [key]: 2 })).toMatchObject({ mark: 2 });
});

test('onMark makes it a thing to step through, and gets the position of the message', () => {
  const messages = [[0, 1, 'a'], [1, 0, 'b'], [0, 1, 'c']];
  const onMark = vi.fn();
  const { rest, handler } = shape({ actors, messages, mark: 1 }, { onMark });
  expect(rest).toMatchObject({ mark: 1, scrub: true });
  handler?.(2);
  expect(onMark).toHaveBeenCalledWith(2);
  // With a handler there is always a place: the first message, or the nearest one.
  expect(shape({ actors, messages }, { onMark }).rest.mark).toBe(0);
  expect(shape({ actors, messages, mark: 9 }, { onMark }).rest.mark).toBe(2);
  expect(shape({ actors, messages, mark: -4 }, { onMark }).rest.mark).toBe(0);
  expect(shape({ actors, messages, mark: 'now' }, { onMark }).rest.mark).toBe(0);
  // Nothing to step through.
  const empty = shape({ actors, messages: [], mark: 0 }, { onMark });
  expect(empty.handler).toBeUndefined();
  expect(empty.rest).toEqual({ actors, messages: [] });
  expect(() => shape({ actors, messages }, { onMark: 'step' })).toThrow('sequence onMark: expected a function, like onMark={(i)=>setStep(i)}');
  expect(shape({ actors, messages }).handler).toBeUndefined();
});

test('every name a model may write is taken, and only fields of the item are left', () => {
  const messages = [['A', 'B', 'x']];
  const values: Record<string, unknown> = {
    label: 'L', title: 'T', caption: 'C', actors: ['A', 'B'], participants: ['A', 'B'], lifelines: ['A', 'B'], lanes: ['A', 'B'],
    messages, steps: messages, events: messages, calls: messages, mark: 0, current: 0, active: 0, step: 0,
  };
  expect(Object.keys(values).sort()).toEqual(sequenceAttributes.filter((name) => name !== 'onMark').sort());
  expect(new Set(sequenceAttributes).size).toBe(sequenceAttributes.length);
  for (const name of Object.keys(values)) {
    const { rest } = shape({ actors: ['A', 'B'], messages, [name]: values[name] }, { onMark: () => undefined });
    for (const key of Object.keys(rest)) expect(fields).toContain(key);
    expect(whole.safeParse(rest).success).toBe(true);
    expect(checkSequence(rest as Partial<SequenceItem>)).toBeUndefined();
  }
  expect(Object.keys(shape(values, { onMark: () => undefined }).rest).sort()).toEqual([...fields].sort());
  expect(item({ participants: ['A', 'B'], steps: messages })).toEqual({ actors: ['A', 'B'], messages: [[0, 1, 'x', '']] });
});

test('what the guest makes is what the host takes', () => {
  const six = ['Browser', 'Gateway', 'Orders', 'Payments', 'Inventory', 'Email'];
  const made = [
    item({ actors: ['Loop'] }),
    item({ label: 'TLS', actors, messages: [[0, 1, 'ClientHello'], [1, 0, 'ServerHello', 'reply'], [0, 1, 'Keys', 'note'], [0, 0, 'Verify']], mark: 2 }),
    item({ messages: [['Pilot', 'Tower', 'Inbound'], ['Tower', 'Pilot', 'Cleared', 'return']] }),
    shape({ actors: six, messages: Array.from({ length: 32 }, (_, i) => [six[i % 6], six[(i + 1) % 6], 'm' + i, i % 2 ? 'reply' : '']), mark: 31 }, { onMark: () => undefined }).rest,
  ];
  for (const rest of made) {
    expect(whole.safeParse(rest).success).toBe(true);
    expect(checkSequence(rest as Partial<SequenceItem>)).toBeUndefined();
  }
});

test('the fields refuse what cannot be drawn', () => {
  const good = { actors: ['A', 'B'], messages: [[0, 1, 'x', '']] };
  const bad: Record<string, unknown>[] = [
    { ...good, actors: [] },
    { ...good, actors: [''] },
    { ...good, actors: ['x'.repeat(41)] },
    { ...good, actors: Array(7).fill('A') },
    { ...good, actors: [1] },
    { ...good, messages: [[0, 1, 'x']] },
    { ...good, messages: [[0, 6, 'x', '']] },
    { ...good, messages: [[0.5, 1, 'x', '']] },
    { ...good, messages: [['A', 'B', 'x', '']] },
    { ...good, messages: [[0, 1, 'x', 'call']] },
    { ...good, messages: [[0, 1, 'x'.repeat(241), '']] },
    { ...good, messages: Array(33).fill([0, 1, 'x', '']) },
    { ...good, mark: -1 },
    { ...good, scrub: false },
    { ...good, extra: 1 },
  ];
  expect(whole.safeParse(good).success).toBe(true);
  for (const p of bad) expect(whole.safeParse(p).success, JSON.stringify(p).slice(0, 80)).toBe(false);
});

test('a sequence whose parts do not fit together is refused in words', () => {
  const messages: SequenceItem['messages'] = [[0, 1, 'a', ''], [1, 0, 'b', 'reply']];
  expect(checkSequence({ actors, messages, mark: 1, scrub: true })).toBeUndefined();
  expect(checkSequence({ actors, messages: [] })).toBeUndefined();
  expect(checkSequence({ messages })).toBe('sequence actors: expected 1 to 6 names');
  expect(checkSequence({ actors: [], messages })).toBe('sequence actors: expected 1 to 6 names');
  expect(checkSequence({ actors })).toBe('sequence messages: expected a list');
  expect(checkSequence({ actors, messages: [...messages, [0, 2, 'c', '']] })).toBe('sequence messages[2]: there are 2 actors, so the last position is 1');
  expect(checkSequence({ actors, messages, mark: 2 })).toBe('sequence mark: there are 2 messages, so the last position is 1');
  expect(checkSequence({ actors, messages: [], mark: 0 })).toBe('sequence mark: there are 0 messages, so the last position is -1');
  expect(checkSequence({ actors, messages, scrub: true })).toBe('sequence mark: a sequence that is stepped through has a mark');
});

test('the guest is one function expression that a 2020 engine reads', () => {
  expect(sequenceGuest.startsWith('(rest,children,handlers)=>{')).toBe(true);
  expect(sequenceGuest).not.toMatch(/\?\?=|\|\|=|&&=|\.at\(|\.replaceAll\(|structuredClone|#\w+\s*[=(;]/);
  expect(sequenceGuest).not.toMatch(/\b(document|window|globalThis|eval|Function|import)\b/);
});
