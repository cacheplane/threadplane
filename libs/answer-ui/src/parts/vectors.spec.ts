import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { expect, test, vi } from 'vitest';
import * as z from 'zod';
import type { VectorsItem } from '../view/vectors';
import { guest, record } from './try-guest';
import { acceptsVectorsMove, checkVectors, vectorsAttributes, vectorsBase, vectorsCode, vectorsFields, vectorsGuest, vectorsMost, vectorsSteps } from './vectors';

type Props = Record<string, unknown>;
const run = guest(vectorsGuest);
const item = z.strictObject(vectorsFields);
/** What the guest makes of the props a model wrote. It has to pass the host as well. */
function made(props: Props, handlers: Parameters<typeof run>[1] = {}) {
  const { rest, handler } = run(props, handlers);
  const parsed = item.parse(rest) as VectorsItem;
  expect(checkVectors(parsed)).toBeUndefined();
  return Object.assign(rest, handler ? { handler } : {}) as Props & { handler?: (...code: unknown[]) => unknown };
}
/** What the guest says of props it cannot draw. */
function refused(props: Props, handlers: Parameters<typeof run>[1] = {}) {
  try {
    run(props, handlers);
  } catch (e) {
    return (e as Error).message;
  }
  return undefined;
}
/** The arrows where up is only up, so that each says its length alone. */
const arrows = (written: unknown, more: Props = {}) => made({ arrows: written, north: false, ...more }).arrows;

const triangle = {
  label: 'Wind triangle',
  unit: 'kt',
  arrows: [['Heading 075°, 120 kt', 75, 120], ['Wind from 330° at 30 kt', 330, 30, 'signal', 'from']],
  chain: true,
  sum: 'Track and groundspeed',
  angle: true,
};
const crosswind = { unit: 'kt', arrows: [['Wind 300° at 15', 300, 15, 'signal', 'from']], resolve: 260, names: ['Headwind', 'Crosswind'] };

test('a wind triangle, as the contract writes it', () => {
  expect(made(triangle)).toEqual({
    label: 'Wind triangle',
    unit: 'kt',
    arrows: [['Heading 075°, 120 kt', 75, 120, 'ink', 'to'], ['Wind from 330° at 30 kt', 330, 30, 'signal', 'from']],
    // The guest does the sum: 120 kt on 075° and 30 kt from 330° come to 131 kt on 088°.
    sum: 'Track and groundspeed 088°, 131 kt',
    angle: 13,
  });
});

test('an arrow is a name, a bearing and a length', () => {
  expect(arrows([['Wind', 330, 30]], { unit: 'kt' })).toEqual([['Wind 30 kt', 330, 30, 'ink', 'to']]);
  // A name without a number gets the length. One that says its numbers keeps its words.
  expect(arrows([['Wind', 330, 30], ['Wind 330° at 30', 330, 30]])).toEqual([['Wind 30', 330, 30, 'ink', 'to'], ['Wind 330° at 30', 330, 30, 'ink', 'to']]);
  // One alone, the numbers first, a point of the compass, texts of numbers.
  expect(arrows(['Wind', 330, 30])).toEqual([['Wind 30', 330, 30, 'ink', 'to']]);
  expect(arrows([[330, 30, 'Wind']])).toEqual([['Wind 30', 330, 30, 'ink', 'to']]);
  expect(arrows([['Wind', 'NW', 30], ['E', '90°', '12']])).toEqual([['Wind 30', 315, 30, 'ink', 'to'], ['E 12', 90, 12, 'ink', 'to']]);
  expect(arrows([[330, 30]])).toEqual([['30', 330, 30, 'ink', 'to']]);
  // A bearing wraps, and a length below zero points the other way.
  expect(arrows([['A', 370, 5], ['Drag', 90, -400], ['Calm', 0, 0]])).toEqual([
    ['A 5', 10, 5, 'ink', 'to'],
    ['Drag 400', 270, 400, 'ink', 'to'],
    ['Calm 0', 0, 0, 'ink', 'to'],
  ]);
  // A color by any of its names, and which way the bearing is meant. The two of the paper could not be seen, so they are the muted one.
  expect(arrows([['A', 1, 5, 'red'], ['B', 2, 5, 'from'], ['C', 3, 5, '#0AF', 'from'], ['D', 4, 5, 'paper', 'toward'], ['E', 5, 5, 'tint']])).toEqual([
    ['A 5', 1, 5, 'bad', 'to'],
    ['B 5', 2, 5, 'ink', 'from'],
    ['C 5', 3, 5, '#00aaff', 'from'],
    ['D 5', 4, 5, 'muted', 'to'],
    ['E 5', 5, 5, 'muted', 'to'],
  ]);
  expect(arrows([record({ label: 'Wind', from: 330, speed: 30 }), record({ name: 'Thrust', direction: 'E', magnitude: 400, color: 'green' })])).toEqual([
    ['Wind 30', 330, 30, 'ink', 'from'],
    ['Thrust 400', 90, 400, 'good', 'to'],
  ]);
  // {windy && [...]} is nothing where it is not windy.
  expect(arrows([['Wind', 330, 30], false, null])).toEqual([['Wind 30', 330, 30, 'ink', 'to']]);
  for (const name of ['arrow', 'vectors', 'vector']) expect(made({ [name]: [['Wind', 330, 30]] }).arrows).toEqual([['Wind 330°, 30', 330, 30, 'ink', 'to']]);
  expect(arrows([['x'.repeat(100), 0, 5]])).toEqual([['x'.repeat(79) + '…' + ' 5', 0, 5, 'ink', 'to']]);
});

test('an arrow written as its parts across and up', () => {
  expect(arrows([['Lift', 0, 2400, 'xy'], ['R', 3, 4, 'xy'], ['Back', -3, -4, 'info', 'xy'], ['Left', -7, 0, 'components']], { unit: 'lb' })).toEqual([
    ['Lift 2,400 lb', 0, 2400, 'ink', 'to'],
    ['R 5 lb', 36.87, 5, 'ink', 'to'],
    ['Back 5 lb', 216.87, 5, 'info', 'to'],
    ['Left 7 lb', 270, 7, 'ink', 'to'],
  ]);
  expect(arrows([['A', 0, 10], ['B', 10, 0]], { xy: true })).toEqual([['A 10', 0, 10, 'ink', 'to'], ['B 10', 90, 10, 'ink', 'to']]);
  expect(arrows([record({ label: 'Lift', dx: 0, dy: 2400, color: 'blue' }), record({ name: 'Drag', x: -400 }), record({ name: 'None', x: 0, y: 0 })])).toEqual([
    ['Lift 2,400', 0, 2400, 'info', 'to'],
    ['Drag 400', 270, 400, 'ink', 'to'],
    ['None 0', 0, 0, 'ink', 'to'],
  ]);
});

test('a length is written as a person would write it', () => {
  const said = (length: number, unit = 'kt') => (arrows([['A', 0, length]], { unit }) as string[][])[0][0];
  expect(said(131.01)).toBe('A 131 kt');
  expect(said(99.96)).toBe('A 100 kt');
  expect(said(99.94)).toBe('A 99.9 kt');
  // A half goes away from zero.
  expect(said(12.25)).toBe('A 12.3 kt');
  expect(said(9.64)).toBe('A 9.6 kt');
  expect(said(1)).toBe('A 1 kt');
  expect(said(0.995)).toBe('A 1 kt');
  expect(said(0.5)).toBe('A 0.5 kt');
  expect(said(0.0456)).toBe('A 0.046 kt');
  expect(said(0.002, '°/s')).toBe('A 0.002°/s');
  expect(said(40000, 'lbf')).toBe('A 40,000 lbf');
  expect(said(1234567.8, 'N')).toBe('A 1,234,568 N');
  expect(said(40, '%')).toBe('A 40%');
  expect(made({ arrows: [['A', 0, 5]], units: ' NM ' }).unit).toBe('NM');
  expect(made({ arrows: [['A', 0, 5]] }).unit).toBeUndefined();
});

test('an arrow that has no bearing or length yet is left out where nothing goes by it', () => {
  const [wind, course] = [['Wind', 330, 30], ['Course', 90, 100]];
  expect(arrows([wind, ['Drift', null, null], record({ label: 'Drift', bearing: 90, length: null })])).toEqual(arrows([wind]));
  // The angle is to the second arrow, and a third does not take its place.
  expect(made({ arrows: [wind, ['Drift', null, 5], course], angle: true })).not.toHaveProperty('angle');
  expect(made({ arrows: [wind, course, ['Drift', null, 5]], angle: true }).angle).toBe(120);
  // A sum without it would be wrong, and the first is the one to split and to move.
  expect(refused({ arrows: [wind, ['Drift', null, null]], sum: true })).toMatch(/^vectors arrows: an arrow is/);
  expect(refused({ arrows: [['Drift', null, null], wind], resolve: 260 })).toMatch(/^vectors arrows: an arrow is/);
  for (const none of [null, false]) expect(made({ arrows: [wind] }, { onChange: none })).not.toHaveProperty('drag');
});

test('what cannot be drawn says what to write instead', () => {
  expect(refused({})).toBe('vectors arrows: there is nothing to draw. Write arrows={[[label, bearing, length]]}, such as [["Wind", 330, 30]]');
  expect(refused({ arrows: [] })).toBe(refused({}));
  expect(refused({ arrows: [['Wind', 330]] })).toBe('vectors arrows: an arrow is [label, bearing, length], such as ["Wind", 330, 30]');
  expect(refused({ arrows: 'wind' })).toBe('vectors arrows: an arrow is [label, bearing, length], such as ["Wind", 330, 30]');
  expect(refused({ arrows: [record({ label: 'W', bearing: 'abeam', length: 3 })] })).toBe(
    'vectors arrows: "abeam" is not a bearing. Write degrees clockwise from the top, such as 330'
  );
  expect(refused({ arrows: [record({ label: 'W', bearing: 90, length: 'long' })] })).toBe(
    'vectors arrows: the length "long" is not a number. Write [label, bearing, length], such as ["Wind", 330, 30]'
  );
  expect(refused({ arrows: [record({ dx: 'a', dy: 1 })] })).toBe(
    'vectors arrows: the parts "a" and "1" are not two numbers. Write [label, dx, dy, "xy"], such as ["Lift", 0, 2400, "xy"]'
  );
  expect(refused({ arrows: [['Far', 0, 1e13]] })).toBe('vectors arrows: a length of "10000000000000" is too long to draw. Count in a larger unit');
  const many = (count: number) => Array.from({ length: count }, (_, i) => ['A' + i, i * 10, 5]);
  expect(arrows(many(vectorsMost))).toHaveLength(6);
  expect(refused({ arrows: many(7) })).toBe('vectors arrows: at most 6 arrows fit in one picture, not 7');
  expect(refused({ arrows: many(1), resolve: 'runway' })).toBe('vectors resolve: "runway" is not a bearing. Write degrees clockwise from the top, such as 330');
  expect(refused({ arrows: many(1) }, { onChange: 'setWind' })).toBe(
    'vectors onChange: expected a function, such as onChange={(bearing, length) => setWind([bearing, length])}'
  );
});

test('a chain has a sum, with the bearing and the length the guest worked out', () => {
  const two = triangle.arrows;
  expect(made({ unit: 'kt', arrows: two, chain: true }).sum).toBe('Sum 088°, 131 kt');
  // A sum with a name is a chain.
  expect(made({ unit: 'kt', arrows: two, sum: 'Track' }).sum).toBe('Track 088°, 131 kt');
  expect(made({ unit: 'kt', arrows: two, sum: true }).sum).toBe('Sum 088°, 131 kt');
  for (const name of ['result', 'resultant', 'total', 'net']) expect(made({ arrows: two, [name]: 'Track' }).sum).toBe('Track 088°, 131');
  for (const name of ['chained', 'tailToHead', 'headToTail']) expect(made({ arrows: two, [name]: true }).sum).toBe('Sum 088°, 131');
  expect(made({ arrows: two }).sum).toBeUndefined();
  expect(made({ arrows: two, chain: false }).sum).toBeUndefined();
  // Where up is only up, the sum says its direction in words.
  const engines = { unit: 'lbf', north: false, arrows: [['Left engine', 85, 40000], ['Right engine', 95, 31500]] };
  expect(made({ ...engines, sum: 'Total thrust' }).sum).toBe('Total thrust 71,232 lbf, 89° right of up');
  expect(made({ north: false, arrows: [['A', 0, 3], ['B', 270, 3]], chain: true }).sum).toBe('Sum 4.2, 45° left of up');
  expect(made({ north: false, arrows: [['A', 180, 3]], chain: true }).sum).toBe('Sum 3, down');
  // Forces in balance come to nothing, and nothing has no direction.
  expect(made({ unit: 'lb', arrows: [['Lift', 0, 2400], ['Weight', 180, 2400], ['Thrust', 90, 400], ['Drag', 270, 400]], chain: true }).sum).toBe('Sum 0 lb');
});

test('a sum has no more decimals than its arrows, and never fewer than two digits', () => {
  const sum = (...lengths: unknown[]) => made({ unit: 'kt', arrows: [['Heading', 41.2, lengths[0]], ['Wind', 20, lengths[1], 'from']], sum: 'Track' }).sum;
  // 82.7 and 110.9 out of whole knots are both whole.
  expect(sum(110, 30)).toBe('Track 049°, 83 kt');
  expect(sum(140, 30)).toBe('Track 047°, 113 kt');
  expect(sum('110', '30')).toBe('Track 049°, 83 kt');
  expect(sum(110, 30.5)).toBe('Track 049°, 82.3 kt');
  // Of whole numbers below ten, a whole sum would be off by too much.
  expect(made({ arrows: [['A', 0, 1], ['B', 90, 1]], sum: true }).sum).toBe('Sum 045°, 1.4');
  expect(made({ arrows: [['A', 0, 30, 'xy'], ['B', 40.5, 0, 'xy']], sum: true, north: false }).sum).toBe('Sum 50.4, 53° right of up');
  expect(made({ arrows: [['A', 0, 30, 'xy'], ['B', 41, 0, 'xy']], sum: true, north: false }).sum).toBe('Sum 51, 54° right of up');
});

test('where up is north an arrow says its bearing, as the sum does', () => {
  const said = (more: Props, rows: unknown[] = [['Heading', 41.2, 110], ['Wind', 20, 30, 'from']]) =>
    (made({ arrows: rows, unit: 'kt', ...more }).arrows as string[][]).map(([text]) => text);
  // Side by side as well as in a sum.
  for (const more of [{}, { north: true }]) expect(said(more)).toEqual(['Heading 041°, 110 kt', 'Wind from 020°, 30 kt']);
  expect(said({ sum: 'Track' })).toEqual(['Heading 041°, 110 kt', 'Wind from 020°, 30 kt']);
  expect(said({ chain: true })).toEqual(['Heading 041°, 110 kt', 'Wind from 020°, 30 kt']);
  expect(said({ resolve: 260 }, [['Wind', 360, 15, 'from']])).toEqual(['Wind from 360°, 15 kt']);
  // Not twice, and not for one that has no direction or no bearing.
  expect(said({ sum: true }, [['Wind from', 20, 30, 'from'], ['', 90, 5], ['Calm', 0, 0], ['Lift', 0, 5, 'xy']])).toEqual([
    'Wind from 020°, 30 kt',
    '090°, 5 kt',
    'Calm 0 kt',
    'Lift 5 kt',
  ]);
  // A wind that says where it comes from in words says "from" once, and one without a name still says it.
  expect(said({ sum: true }, [['Wind from west', 270, 30, 'from'], ['Wind from the left', 270, 20, 'from'], ['', 360, 20, 'from']])).toEqual([
    'Wind from west 270°, 30 kt',
    'Wind from the left 270°, 20 kt',
    'From 360°, 20 kt',
  ]);
  expect(said({ sum: true, north: false })).toEqual(['Heading 110 kt', 'Wind 30 kt']);
  // Forces have no compass, unless the answer says that up is north, adds them up or splits one.
  for (const unit of ['lb', 'N', 'kN', 'lbf', 'newtons']) {
    expect(said({ unit }, [['Lift', 0, 50]]), unit).toEqual([`Lift 50 ${unit}`]);
    expect(said({ unit, north: true }, [['Lift', 0, 50]]), unit).toEqual([`Lift 360°, 50 ${unit}`]);
  }
  expect(said({ unit: 'NM' }, [['Leg', 90, 50]])).toEqual(['Leg 090°, 50 NM']);
});

test('a number in a name that is neither its length nor its bearing does not stand for them', () => {
  const said = (text: string, bearing = 180, length = 45, more: Props = {}) => (made({ arrows: [[text, bearing, length, 'from']], unit: 'kt', ...more }).arrows as string[][])[0][0];
  // The height of a wind, the number of a leg or of an engine.
  expect(said('2,000 ft')).toBe('2,000 ft from 180°, 45 kt');
  expect(said('2,000 ft, from')).toBe('2,000 ft, from 180°, 45 kt');
  expect(said('Leg 1', 1, 1)).toBe('Leg 1 from 001°, 1 kt');
  // Not even where it is as much as the bearing after so many turns.
  expect(said('2,000 ft', 200)).toBe('2,000 ft from 200°, 45 kt');
  expect(said('F2', 30, 45, { north: false })).toBe('F2 45 kt');
  // One that says either in its own words keeps them.
  for (const text of ['Wind 180/45', 'Wind 45', 'Wind 180', 'Wind 45 kt at 3,000 ft', 'Gust 12kt', '40° off the nose', 'Wind 180° at 45 kt']) expect(said(text), text).toBe(text);
  expect(said('Wind 000 at 45', 0)).toBe('Wind 000 at 45');
  expect(said('Wind 45.1', 180, 45.13)).toBe('Wind 45.1');
  // Small ones too, where a word says what they are.
  for (const text of ['Wind 5 knots', 'Wind 5kts', 'Wind at 5', 'Wind @5', 'Wind 180/5']) expect(said(text, 180, 5), text).toBe(text);
  expect(said('Wind 005 at 8', 5, 8)).toBe('Wind 005 at 8');
  expect(said('Air at 15°C')).toBe('Air at 15°C from 180°, 45 kt');
});

test('an arrow that a person turns says where it points', () => {
  const onChange = () => undefined;
  const said = (more: Props, rows: unknown[] = [['Pull', 30, 50], ['Weight', 180, 40]]) =>
    (made({ arrows: rows, unit: 'N', ...more }, { onChange }).arrows as string[][]).map(([text]) => text);
  // The first is the one to move. The others say no more than they did.
  expect(said({})).toEqual(['Pull 030°, 50 N', 'Weight 40 N']);
  expect(said({ north: false })).toEqual(['Pull 50 N, 30° right of up', 'Weight 40 N']);
  expect(said({ north: false }, [['Gust', 300, 5, 'from']])).toEqual(['Gust 5 N, from 60° left of up']);
  expect(said({}, [['Pull', 30, 40, 'xy']])).toEqual(['Pull 037°, 50 N']);
  expect(said({}, [['Calm', 30, 0]])).toEqual(['Calm 0 N']);
  // Also where its name has the length already. One that has the bearing says it.
  expect(said({ north: false }, [['Pull 50 N', 30, 50], ['Push 50 N', 30, 50]])).toEqual(['Pull 50 N, 30° right of up', 'Push 50 N']);
  expect(said({ unit: 'kt' }, [['Ship 10 kt', 41, 10]])).toEqual(['Ship 10 kt, 041°']);
  expect(said({ unit: 'kt' }, [['Wind 10 kt', 41, 10, 'from']])).toEqual(['Wind 10 kt, from 041°']);
  for (const name of ['Ship 041° at 10 kt', 'Ship 041', '40° off the nose']) expect(said({ unit: 'kt' }, [[name, 41, 10]]), name).toEqual([name]);
});

test('forces are known by their unit, by the prop, or by their names where there is no unit', () => {
  const said = (props: Props) => (made(props).arrows as string[][]).map(([text]) => text);
  expect(said({ forces: [['Up', 0, 5], ['Push', 90, 3]] })).toEqual(['Up 5', 'Push 3']);
  expect(said({ arrows: [['Lift', 0, 5], ['Crate', 90, 3]] })).toEqual(['Lift 5', 'Crate 3']);
  expect(said({ arrows: [{ $label: 'Total drag', $bearing: 270, $length: 5 }] })).toEqual(['Total drag 5']);
  for (const unit of ['g', 'm/s²', 'm/s^2']) expect(said({ unit, arrows: [['Load', 0, 2]] })).toEqual([`Load 2 ${unit}`]);
  // A speed or a distance is none, whatever its name.
  expect(said({ unit: 'kt', arrows: [['Drag', 270, 5]] })).toEqual(['Drag 270°, 5 kt']);
  expect(said({ arrows: [['Uplift Road', 270, 5]] })).toEqual(['Uplift Road 270°, 5']);
  expect(said({ forces: [['Up', 0, 5]], north: true })).toEqual(['Up 360°, 5']);
});

test('a name with all it says is never too long for the page', () => {
  const [[text]] = made({ unit: 'nautical miles per hour!', arrows: [['x'.repeat(90), 179, 1e12, 'from']], north: false }, { onChange: () => undefined }).arrows as string[][];
  expect(text).toHaveLength(120);
  expect(text).toMatch(/^x+… 1,000,000,000,000 nautical miles per hour!, from 179° right of up$/);
});

test('the first arrow in two parts, along a bearing and across it', () => {
  expect(made(crosswind)).toMatchObject({ resolve: 260, parts: ['Headwind 11.5 kt', 'Crosswind 9.6 kt from the right'] });
  // A headwind from behind is a tailwind.
  expect(made({ ...crosswind, arrows: [['Wind 120° at 22', 120, 22, 'from']] }).parts).toEqual(['Tailwind 16.9 kt', 'Crosswind 14.1 kt from the left']);
  expect(made({ ...crosswind, arrows: [['Wind', 260, 15, 'from']] }).parts).toEqual(['Headwind 15 kt', 'Crosswind 0 kt']);
  // Its names are Along and Across unless the answer has its own, and an arrow that points says to which side.
  const lift = { unit: 'g', north: false, arrows: [['Lift', 45, 1.414, 'info']] };
  expect(made({ ...lift, resolve: 0 })).toMatchObject({ resolve: 0, parts: ['Along 1 g', 'Across 1 g to the right'] });
  expect(made({ ...lift, resolve: true, names: ['Vertical', 'Horizontal'] }).parts).toEqual(['Vertical 1 g', 'Horizontal 1 g to the right']);
  expect(made({ ...lift, resolve: 'E', names: ['Sideways'] }).parts).toEqual(['Sideways 1 g', 'Across 1 g to the left']);
  // Against the bearing is less than nothing along it.
  expect(made({ arrows: [['Push', 180, 10]], resolve: 0 }).parts).toEqual(['Along \u221210', 'Across 0']);
  for (const name of ['along', 'axis', 'onto']) expect(made({ ...crosswind, resolve: undefined, [name]: 260 }).resolve).toBe(260);
  for (const name of ['parts', 'components']) expect(made({ ...crosswind, names: undefined, [name]: ['Head', 'Cross'] }).parts).toEqual(['Head 11.5 kt', 'Cross 9.6 kt from the right']);
  // Names alone split nothing.
  const { resolve, ...unsplit } = crosswind;
  expect(resolve).toBe(260);
  expect(made(unsplit)).toEqual({ label: 'Vectors', unit: 'kt', arrows: [['Wind 300° at 15', 300, 15, 'signal', 'from']] });
  expect(made({ ...crosswind, resolve: false }).parts).toBeUndefined();
});

test('the angle is between the first two arrows, or between the first and the sum', () => {
  expect(made({ arrows: [['A', 0, 10], ['B', 90, 10]], angle: true }).angle).toBe(90);
  expect(made({ arrows: [['A', 10, 5], ['B', 350, 5]], between: true }).angle).toBe(20);
  // A wind points away from where it comes from.
  expect(made({ arrows: [['A', 0, 10], ['Wind', 135, 10, 'from']], angle: true }).angle).toBe(45);
  expect(made({ arrows: [['Lift', 45, 1.414], ['Weight', 180, 1]], angle: true }).angle).toBe(135);
  expect(made({ arrows: [['A', 0, 10], ['B', 180, 4]], angle: true }).angle).toBe(180);
  expect(made({ ...triangle }).angle).toBe(13);
  // One arrow, or an arrow without a length, has no angle to another.
  expect(made({ arrows: [['A', 0, 10]], angle: true }).angle).toBeUndefined();
  expect(made({ arrows: [['A', 0, 0], ['B', 90, 10]], angle: true }).angle).toBeUndefined();
  expect(made({ arrows: [['A', 0, 10], ['B', 90, 0]], angle: true }).angle).toBeUndefined();
  expect(made({ arrows: [['A', 0, 10], ['B', 180, 10]], chain: true, angle: true }).angle).toBeUndefined();
  expect(made({ arrows: [['A', 0, 10], ['B', 90, 10]], angle: false }).angle).toBeUndefined();
});

test('north is up unless the answer says that up is only up', () => {
  const one = [['Lift', 0, 5]];
  expect(made({ arrows: one }).north).toBeUndefined();
  expect(made({ arrows: one, north: true }).north).toBeUndefined();
  for (const off of [false, 0, 'false', 'none']) expect(made({ arrows: one, north: off }).north).toBe(false);
  expect(made({ arrows: one, compass: false }).north).toBe(false);
});

test('an arrow to move has a step round and a step of length', () => {
  const onChange = vi.fn((bearing: number, length: number) => `${bearing} ${length}`);
  const wind = (length: number, more: Props = {}) => made({ arrows: [['Wind', 300, length, 'from']], ...more }, { onChange });
  expect(wind(15)).toMatchObject({ drag: true, step: 1, lengthStep: 1 });
  // Without a step of length, the one that gives the arrow ten steps or more.
  expect(wind(0.002).lengthStep).toBe(0.0001);
  expect(wind(5).lengthStep).toBe(0.1);
  expect(wind(9999).lengthStep).toBe(1);
  expect(wind(40000).lengthStep).toBe(100);
  expect(wind(0).lengthStep).toBe(1);
  // No arrow is more steps long than the page can send.
  expect(wind(30, { lengthStep: 0.001 }).lengthStep).toBe(0.01);
  expect(wind(30, { speedStep: 5, turnStep: '10' })).toMatchObject({ step: 10, lengthStep: 5 });
  expect(wind(30, { step: 0 }).step).toBe(1);
  expect(wind(30, { step: 200 }).step).toBe(90);
  expect(wind(30, { step: 0.01 }).step).toBe(0.1);
  expect(wind(30, { lengthStep: -2 }).lengthStep).toBe(1);
  expect(wind(30, { disabled: true })).toMatchObject({ disabled: true, drag: true });
  expect(made({ arrows: [['Wind', 300, 15]] }, { onDrag: onChange }).drag).toBe(true);
  // Without a function nothing moves, and nothing has steps.
  expect(made({ arrows: [['Wind', 300, 15]], step: 10, lengthStep: 5 })).toEqual({ label: 'Vectors', arrows: [['Wind 300°, 15', 300, 15, 'ink', 'to']] });

  // The page sends one number: steps round, and ten thousand times the steps of length.
  const { handler } = wind(15, { step: 10 });
  expect(handler?.(31 + vectorsBase * 18)).toBe('310 18');
  // As a chart code has it, after a position.
  expect(handler?.(0, 31 + vectorsBase * 18)).toBe('310 18');
  expect(handler?.(36 + vectorsBase * 18)).toBe('0 18');
  expect(handler?.(vectorsBase * vectorsSteps)).toBe('0 9999');
  onChange.mockClear();
  for (const wrong of [37 + vectorsBase * 18, 31, 31 + vectorsBase * (vectorsSteps + 1), -1, NaN, 'east']) expect(handler?.(wrong)).toBeUndefined();
  expect(onChange).not.toHaveBeenCalled();
  expect(wind(15, { step: 0.5, lengthStep: 0.1 }).handler?.(601 + vectorsBase * 153)).toBe('300.5 15.3');
});

test('the number the page sends for a place of the head', () => {
  const p: VectorsItem = { label: 'A', arrows: [['Wind', 300, 15, 'ink', 'from']], drag: true, step: 10, lengthStep: 1 };
  expect(vectorsCode(p, 310, 18)).toBe(180031);
  expect(vectorsCode(p, 0, 1)).toBe(vectorsBase);
  expect(vectorsCode(p, 310, 0)).toBeUndefined();
  expect(vectorsCode(p, 310, vectorsSteps + 1)).toBeUndefined();
  expect(vectorsCode(p, -10, 5)).toBeUndefined();
  expect(vectorsCode({ ...p, disabled: true }, 310, 18)).toBeUndefined();
  expect(vectorsCode({ ...p, drag: undefined }, 310, 18)).toBeUndefined();
  // The largest is less than what a chart code carries.
  expect(vectorsCode({ ...p, step: 0.1 }, 359.9, vectorsSteps)).toBe(99993599);
  // The host takes what that gives, and nothing else.
  for (const code of [180031, vectorsBase, 36 + vectorsBase * 18]) expect(acceptsVectorsMove(p, code)).toBe(true);
  for (const code of [31, 37 + vectorsBase * 18, vectorsBase * (vectorsSteps + 1), -1, 0.5, NaN]) expect(acceptsVectorsMove(p, code)).toBe(false);
  expect(acceptsVectorsMove({ ...p, disabled: true }, 180031)).toBe(false);
  expect(acceptsVectorsMove({ ...p, drag: undefined }, 180031)).toBe(false);
  expect(99993599).toBeLessThan(1e8);
  // What the page sends is what the guest hears.
  const heard = vi.fn();
  const { handler } = made({ arrows: [['Wind', 300, 15, 'from']], step: 10 }, { onChange: heard });
  handler?.(vectorsCode(p, 250, 22));
  expect(heard).toHaveBeenLastCalledWith(250, 22);
});

test('nothing but arrows is a picture, and what is not a prop is dropped', () => {
  expect(made({ arrows: [['Wind', 330, 30]], style: 'color:red', onClick: 'x', html: '<b>' })).toEqual({ label: 'Vectors', arrows: [['Wind 330°, 30', 330, 30, 'ink', 'to']] });
  expect(made({ title: ' Four   forces ', arrows: [['Lift', 0, 5]] }).label).toBe('Four forces');
  expect(made({ caption: 'x'.repeat(200), arrows: [['Lift', 0, 5]] }).label).toHaveLength(120);
});

test('every prop it reads is one a model may write', () => {
  for (const name of vectorsAttributes) expect(vectorsGuest, name).toContain(/^on[A-Z]/.test(name) ? 'handlers.' + name : `"${name}"`);
  const read = [...vectorsGuest.matchAll(/take\(([^)]*)\)/g)].flatMap(([, names]) => names.split(',').map((name) => name.trim().replace(/"/g, '')));
  expect(read.length).toBeGreaterThan(20);
  for (const name of read) expect(vectorsAttributes, name).toContain(name);
});

test('the host accepts what the guest makes, and nothing else', () => {
  const base = { label: 'A', arrows: [['Wind', 300, 15, 'ink', 'from']] };
  const ok = (more: object) => item.safeParse({ ...base, ...more }).success;
  expect(ok({})).toBe(true);
  expect(ok({ unit: 'kt', sum: 'Track 088°, 131 kt', angle: 13, north: false })).toBe(true);
  for (const wrong of [
    { label: '' },
    { arrows: [] },
    { arrows: Array(7).fill(base.arrows[0]) },
    { arrows: [['Wind', 360, 15, 'ink', 'to']] },
    { arrows: [['Wind', 300, -1, 'ink', 'to']] },
    { arrows: [['Wind', 300, 1e13, 'ink', 'to']] },
    { arrows: [['', 300, 15, 'ink', 'to']] },
    { arrows: [['Wind', 300, 15, 'purple', 'to']] },
    { arrows: [['Wind', 300, 15, 'ink', 'back']] },
    { arrows: [['Wind', 300, 15, 'ink']] },
    { unit: '' },
    { sum: '' },
    { resolve: 360 },
    { parts: ['Along 1'] },
    { angle: 181 },
    { angle: 12.5 },
    { north: true },
    { drag: false },
    { step: 0.05 },
    { step: 91 },
    { lengthStep: 0 },
    { disabled: false },
    { chain: true },
    { style: 'color: red' },
  ])
    expect(ok(wrong), JSON.stringify(wrong)).toBe(false);

  const checked = (more: object) => checkVectors(item.parse({ ...base, ...more }) as VectorsItem);
  expect(checked({})).toBeUndefined();
  expect(checked({ resolve: 260 })).toBe('vectors resolve: the two parts need the bearing they lie along and across');
  expect(checked({ parts: ['Along 1', 'Across 2'] })).toBe('vectors resolve: the two parts need the bearing they lie along and across');
  expect(checked({ resolve: 260, parts: ['Along 1', 'Across 2'] })).toBeUndefined();
  expect(checked({ angle: 13 })).toBe('vectors angle: an angle is between two arrows');
  expect(checked({ angle: 13, sum: 'Sum 1' })).toBeUndefined();
  expect(checked({ step: 5 })).toBe('vectors step: only an arrow to move has steps');
  expect(checked({ lengthStep: 5 })).toBe('vectors step: only an arrow to move has steps');
  expect(checked({ drag: true, step: 5 })).toBe('vectors onChange: an arrow to move needs its steps');
  expect(checked({ drag: true, step: 5, lengthStep: 0.001 })).toBe('vectors lengthStep: the first arrow is longer than its steps reach');
  expect(checked({ drag: true, step: 5, lengthStep: 1 })).toBeUndefined();
});

// The helpers the JSX runtime gives a shape, as the guest has them.
const helpers = `const read=v=>v;
  const word=v=>{if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")throw Error("Expected text");return String(v)};
  const list=(v,what)=>{if(!Array.isArray(v))throw Error("Expected a list of "+what);return v};
  const color=v=>{
    if(typeof v!=="string"||!/^#[0-9a-f]+$/i.test(read(v)))return v;
    const hex=v.toLowerCase();
    return hex.length===4||hex.length===5?"#"+hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3]:hex.length===9?hex.slice(0,7):hex;
  };`;

test('runs in the engine of the guest as it does here', async () => {
  const engine = await newQuickJSWASMModuleFromVariant(variant);
  const context = engine.newContext();
  const all = [
    { ...triangle, step: 10, lengthStep: 0.5 },
    { ...crosswind, arrows: [{ $label: 'Wind', $from: 'ESE', $speed: 22.25, $color: '#0AF' }], title: 'Runway 26' },
    { unit: 'lbf', north: false, forces: [['Left engine', 85, 40000], ['Right', 3, -4, 'xy'], [0.002, 0.0013, 'Tiny', 'xy']], total: 'Thrust', between: true },
  ];
  for (const props of all) {
    const result = context.evalCode(
      `(()=>{${helpers}const rest=${JSON.stringify(props)};const call=(${vectorsGuest})(rest,[],{onChange:(b,l)=>b+" "+l});return JSON.stringify([rest,call(${31 + vectorsBase * 18}),call(0,${7 + vectorsBase * 3}),call(99)])})()`
    );
    const handle = context.unwrapResult(result);
    const { handler, ...fields } = made(props, { onChange: (b: number, l: number) => b + ' ' + l });
    // JSON has no undefined: a call that is refused comes back as null.
    expect(JSON.parse(context.dump(handle))).toEqual([fields, handler?.(31 + vectorsBase * 18) ?? null, handler?.(0, 7 + vectorsBase * 3) ?? null, null]);
    handle.dispose();
  }
  expect(made(all[0], { onChange: (b: number, l: number) => b + ' ' + l }).handler?.(31 + vectorsBase * 18)).toBe('310 9');
  for (const wrong of [{}, { arrows: [['Wind', 330]] }, { arrows: [['Far', 0, 1e13]] }]) {
    const failed = context.evalCode(`(()=>{${helpers}return (${vectorsGuest})(${JSON.stringify(wrong)},[],{})})()`);
    expect(failed.error && context.dump(failed.error).message).toBe(refused(wrong));
    failed.error?.dispose();
  }
  context.dispose();
});
test('a name that is too long ends in an ellipsis, at the end of a whole character, and its numbers stay', () => {
  const name = (written: string, more: Props = {}, handlers = {}) => (made({ arrows: [[written, 30, 1234567]], ...more }, handlers).arrows as string[][])[0][0];
  expect(name('x'.repeat(90))).toBe('x'.repeat(79) + '… 030°, 1,234,567');
  expect(name('x'.repeat(78) + '\u{1f600}\u{1f600}')).toBe('x'.repeat(78) + '… 030°, 1,234,567');
  // The unit and where it points take the room of the name.
  const long = name('a' + '\u{1f600}'.repeat(39), { unit: 'u'.repeat(24), north: false }, { onChange: () => 0 });
  expect(long).toMatch(/^a(?:\u{1f600})+… 1,234,567 u{24}, 30° right of up$/u);
  expect(made({ arrows: [['A', 0, 1]], sum: 'x'.repeat(90), label: 'y'.repeat(130) })).toMatchObject({ sum: 'x'.repeat(79) + '… 360°, 1', label: 'y'.repeat(119) + '…' });
});
test('a point of the compass is read as a compass and a map read it', () => {
  for (const [at, ...words] of [[315, 'northwest', 'North West', 'NW'], [225, 'south-west'], [45, 'Northeast'], [135, 'SOUTHEAST'], [180, 'down']] as const)
    for (const word of words) expect((made({ arrows: [['Wind', word, 15]] }).arrows as unknown[][])[0][1]).toBe(at);
});
