import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { expect, test, vi } from 'vitest';
import * as z from 'zod';
import { jsLiteral } from '../js-literal';
import type { CompassItem } from '../view/compass';
import { acceptsCompassTurn, checkCompass, compassAttributes, compassFields, compassGuest, compassMost } from './compass';
import { guest, record } from './try-guest';

type Props = Record<string, unknown>;
const run = guest(compassGuest);
const item = z.strictObject(compassFields);
/** What the guest makes of the props a model wrote. It has to pass the host as well. */
function made(props: Props, handlers: Parameters<typeof run>[1] = {}) {
  const { rest, handler } = run(props, handlers);
  const parsed = item.parse(rest) as CompassItem;
  expect(checkCompass(parsed)).toBeUndefined();
  return Object.assign(rest, handler ? { handler } : {}) as Props & { handler?: (at: unknown, value?: unknown) => unknown };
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
const needles = (written: unknown, more: Props = {}) => made({ needles: written, ...more }).needles;
const sectors = (written: unknown) => made({ sectors: written }).sectors;
const winds = (written: unknown, more: Props = {}) => made({ winds: written, ...more }).winds;
const strips = (written: unknown) => made({ strips: written }).strips;

const contract = {
  label: 'Course and heading',
  needles: [[185, 'Course 185°'], [176, 'Heading 176°', 'signal', 'dash']],
  gap: true,
  sectors: [[0, 179, 'Odd thousands + 500', 'tint'], [180, 359, 'Even thousands + 500']],
  winds: [[240, 18, '240° at 18 kt']],
  strips: [[270, '27']],
  up: 0,
  step: 5,
};

test('every prop, as the contract writes it', () => {
  const onChange = vi.fn((degrees: number) => 'set ' + degrees);
  const { handler, ...fields } = made(contract, { onChange });
  expect(fields).toEqual({
    label: 'Course and heading',
    up: 0,
    needles: [[185, 'Course 185°', 'ink', 'solid'], [176, 'Heading 176°', 'signal', 'dash']],
    gap: true,
    sectors: [[0, 179, 'Odd thousands + 500', 'tint'], [180, 359, 'Even thousands + 500', '']],
    winds: [[240, '240° at 18 kt']],
    strips: [[270, '27', '09']],
    change: true,
    step: 5,
  });
  // The page sends the number of a step from north, alone or after a position.
  // The answer gets the bearing of that step, from 0 up to 360.
  expect(handler?.(37)).toBe('set 185');
  expect(handler?.(0, 71)).toBe('set 355');
  expect(handler?.(0)).toBe('set 0');
  expect(handler?.(0, 0)).toBe('set 0');
  // There is no step at north again, before north, or between two.
  for (const wrong of [72, -1, 36.5, NaN, 'east']) expect(handler?.(wrong)).toBeUndefined();
  expect(onChange).toHaveBeenCalledTimes(4);
});

test('nothing but a label is a rose, and what is not a prop is dropped', () => {
  expect(made({})).toEqual({ label: 'Compass', up: 0 });
  expect(made({ title: ' Winds  aloft ', style: 'color:red', onClick: 'x', needle: null })).toEqual({ label: 'Winds aloft', up: 0 });
  expect(made({ caption: 'x'.repeat(200) }).label).toHaveLength(120);
  // Without a label, the rose is named for its first needle.
  expect(made({ needles: [[185, 'Course 185°']] }).label).toBe('Course');
  expect(made({ needles: [185] }).label).toBe('Compass');
});

test('a bearing is degrees, a text of degrees or a point of the compass, and wraps', () => {
  expect(needles([[185, 'A'], ['176°', 'B'], ['NE', 'C'], ['north', 'D'], [365, 'E'], [-10, 'F']])).toEqual([
    [185, 'A 185°', 'ink', 'solid'],
    [176, 'B 176°', 'ink', 'solid'],
    [45, 'C 045°', 'ink', 'solid'],
    [0, 'D 360°', 'ink', 'solid'],
    [5, 'E 005°', 'ink', 'solid'],
    [350, 'F 350°', 'ink', 'solid'],
  ]);
  expect(needles([[360, 'North']])).toEqual([[0, 'North 360°', 'ink', 'solid']]);
  expect(needles([[184.56, 'Track']])).toEqual([[184.56, 'Track 185°', 'ink', 'solid']]);
  expect(refused({ needles: [record({ bearing: 'abeam', label: 'A' })] })).toBe(
    'compass needles: "abeam" is not a bearing. Write degrees clockwise from north, such as 185'
  );
  expect(refused({ needles: [[Infinity, 'A']] })).toBe(
    'compass needles: "Infinity" is not a bearing. Write degrees clockwise from north, such as 185'
  );
  expect(refused({ needles: [['Course', 'red']] })).toBe('compass needles: a needle is [bearing, label], such as [185, "Course 185°"]');
});

test('needles as people write them', () => {
  // One alone, a list of bare bearings, and the name before the bearing.
  expect(needles([185, 'Course'])).toEqual([[185, 'Course 185°', 'ink', 'solid']]);
  expect(needles([185, 176])).toEqual([[185, '185°', 'ink', 'solid'], [176, '176°', 'ink', 'solid']]);
  expect(needles(90)).toEqual([[90, '090°', 'ink', 'solid']]);
  expect(needles([['Course', 185]])).toEqual([[185, 'Course 185°', 'ink', 'solid']]);
  // A name that says its number keeps it as written.
  expect(needles([[185, 'Course 185° true']])).toEqual([[185, 'Course 185° true', 'ink', 'solid']]);
  // Colors by any of their names, and a needle in the color of the page is drawn muted.
  expect(needles([[1, 'A', 'red', 'dashed'], [2, 'B', 'faint'], [3, 'C', '#F00'], [4, 'D', 'paper'], [5, 'E', 'tint', 'ghost'], [6, 'green']])).toEqual([
    [1, 'A 001°', 'bad', 'dash'],
    [2, 'B 002°', 'ink', 'ghost'],
    [3, 'C 003°', '#ff0000', 'solid'],
    [4, 'D 004°', 'muted', 'solid'],
    [5, 'E 005°', 'muted', 'ghost'],
    [6, '006°', 'good', 'solid'],
  ]);
  expect(needles([record({ bearing: 90, label: 'Radial', color: 'green', style: 'dashed' }), record({ heading: '270', name: 'Heading 270' })])).toEqual([
    [90, 'Radial 090°', 'good', 'dash'],
    [270, 'Heading 270', 'ink', 'solid'],
  ]);
  // {show && [...]} is nothing where it does not show.
  expect(needles([[185, 'Course'], false, null])).toEqual([[185, 'Course 185°', 'ink', 'solid']]);
  expect(made({ needles: false })).toEqual({ label: 'Compass', up: 0 });
  // Other names for the prop.
  for (const name of ['needle', 'arrows', 'pointers', 'bearings', 'hands'])
    expect(made({ [name]: [[185, 'Course']] }).needles).toEqual([[185, 'Course 185°', 'ink', 'solid']]);
});

test('a bearing written as a prop of its own is a needle', () => {
  expect(made({ course: 185, heading: '176°' }).needles).toEqual([[185, 'Course 185°', 'ink', 'solid'], [176, 'Heading 176°', 'ink', 'solid']]);
  expect(made({ value: 90 }).needles).toEqual([[90, '090°', 'ink', 'solid']]);
  expect(made({ track: 'SW', radial: 30, bearing: 5 }).needles).toEqual([
    [225, 'Track 225°', 'ink', 'solid'],
    [5, 'Bearing 005°', 'ink', 'solid'],
    [30, 'Radial 030°', 'ink', 'solid'],
  ]);
  // Not a second time where the needles have it.
  expect(made({ needles: [[185, 'Course 185°', 'signal']], course: 185 }).needles).toEqual([[185, 'Course 185°', 'signal', 'solid']]);
});

test('at most six needles', () => {
  const many = (count: number) => Array.from({ length: count }, (_, i) => [i * 10, 'N' + i]);
  expect(needles(many(compassMost.needles))).toHaveLength(6);
  expect(refused({ needles: many(7) })).toBe('compass needles: at most 6 needles fit on one rose, not 7');
});

test('the gap is between the first two needles', () => {
  const two = [[185, 'Course'], [176, 'Heading']];
  for (const name of ['gap', 'angle', 'between', 'difference']) expect(made({ needles: two, [name]: true }).gap).toBe(true);
  expect(made({ needles: two, gap: false }).gap).toBeUndefined();
  expect(made({ needles: two }).gap).toBeUndefined();
  // One needle has no angle to another.
  expect(made({ needles: [[185, 'Course']], gap: true }).gap).toBeUndefined();
});

test('sectors run clockwise, through north as well', () => {
  expect(sectors([[20, 200, 'Direct'], [200, 270, 'Teardrop', 'amber'], [270, 20, 'Parallel']])).toEqual([
    [20, 200, 'Direct', ''],
    [200, 270, 'Teardrop', 'warn'],
    [270, 380, 'Parallel', ''],
  ]);
  // One alone, all the way round, points of the compass, a record, a name before the bearings.
  expect(sectors([0, 179, 'Eastbound'])).toEqual([[0, 179, 'Eastbound', '']]);
  expect(sectors([[0, 360, 'Everywhere']])).toEqual([[0, 360, 'Everywhere', '']]);
  expect(sectors([['N', 'E', 'First quadrant']])).toEqual([[0, 90, 'First quadrant', '']]);
  expect(sectors([record({ from: 350, to: 10, label: 'Ahead', color: 'red' })])).toEqual([[350, 370, 'Ahead', 'bad']]);
  expect(sectors([['Ahead', 350, 10]])).toEqual([[350, 370, 'Ahead', '']]);
  expect(sectors([[90, 180]])).toEqual([[90, 180, '', '']]);
  expect(sectors([[0, 90, 'x'.repeat(80)]])).toEqual([[0, 90, 'x'.repeat(59) + '\u2026', '']]);
  for (const name of ['sector', 'wedges', 'zones', 'arcs', 'ranges']) expect(made({ [name]: [[0, 90, 'A']] }).sectors).toEqual([[0, 90, 'A', '']]);
  // One that a control closes is not there, and the others are.
  expect(made({ sectors: [[90, 90, 'Nothing'], [0, 45, 'Ahead']] }).sectors).toEqual([[0, 45, 'Ahead', '']]);
  expect(made({ sectors: [[90, 90, 'Nothing']] })).not.toHaveProperty('sectors');
  expect(refused({ sectors: [[90, 'Half']] })).toBe('compass sectors: a sector is [from, to, label], such as [0, 179, "Eastbound"]');
  expect(refused({ sectors: 'east' })).toBe('compass sectors: a sector is [from, to, label], such as [0, 179, "Eastbound"]');
  expect(refused({ sectors: [[0, 'far', 'A']] })).toBe('compass sectors: a sector is [from, to, label], such as [0, 179, "Eastbound"]');
  expect(sectors(Array.from({ length: compassMost.sectors }, (_, i) => [i * 60, i * 60 + 60]))).toHaveLength(6);
  expect(refused({ sectors: Array.from({ length: 7 }, (_, i) => [i * 50, i * 50 + 50]) })).toBe(
    'compass sectors: at most 6 sectors fit on one rose, not 7'
  );
});

test('winds say where they come from and how fast', () => {
  expect(winds([[240, 18]])).toEqual([[240, '240° at 18 kt']]);
  expect(winds([240, 18])).toEqual([[240, '240° at 18 kt']]);
  expect(winds([[240, 18], [300], ['N', 7.26]])).toEqual([[240, '240° at 18 kt'], [300, '300°'], [0, '360° at 7.3 kt']]);
  // As a report writes it.
  expect(winds('24018KT')).toEqual([[240, '240° at 18 kt']]);
  expect(winds(['24018G25KT', '300 at 15'])).toEqual([[240, '240° at 18, gusts 25 kt'], [300, '300° at 15 kt']]);
  expect(winds([[240, 18]], { unit: 'mph' })).toEqual([[240, '240° at 18 mph']]);
  expect(winds([[240, 18]], { units: '' })).toEqual([[240, '240° at 18']]);
  // A name without a number gets the numbers. One that says them keeps its words.
  expect(winds([[240, 18, 'Surface wind'], [300, 15, 'Tower: 300 at 15']])).toEqual([[240, 'Surface wind 240° at 18 kt'], [300, 'Tower: 300 at 15']]);
  expect(winds([record({ from: 240, speed: 18 }), record({ direction: 'W', kt: '9', label: 'Aloft' })])).toEqual([
    [240, '240° at 18 kt'],
    [270, 'Aloft 270° at 9 kt'],
  ]);
  expect(made({ wind: [240, 0] }).winds).toEqual([[240, '240° at 0 kt']]);
  expect(made({ winds: false }).winds).toBeUndefined();
  expect(refused({ winds: [[240, -5]] })).toBe('compass winds: a speed of "-5" cannot be drawn. Write [from, speed] with a speed of 0 or more');
  expect(refused({ winds: 'gusty' })).toBe('compass winds: "gusty" is not a wind. Write [from, speed], such as [240, 18]');
  expect(refused({ winds: [record({ speed: 18 })] })).toBe('compass winds: a wind is [from, speed], such as [240, 18]');
  expect(winds(Array.from({ length: compassMost.winds }, (_, i) => [i * 90, 5]))).toHaveLength(4);
  expect(refused({ winds: Array.from({ length: 5 }, (_, i) => [i * 70, 5]) })).toBe('compass winds: at most 4 winds fit on one rose, not 5');
});

test('a report says its own unit, and its numbers are turned into another one that is asked for', () => {
  expect(made({ winds: '30008MPS' })).toMatchObject({ winds: [[300, '300° at 8 m/s']] });
  expect(winds(['30008G12MPS', '24018KT'])).toEqual([[300, '300° at 8, gusts 12 m/s'], [240, '240° at 18 kt']]);
  expect(winds('30030KMH')).toEqual([[300, '300° at 30 km/h']]);
  expect(winds('300 at 7.5 mph')).toEqual([[300, '300° at 7.5 mph']]);
  expect(winds('30008MPS', { unit: 'm/s' })).toEqual([[300, '300° at 8 m/s']]);
  // 8 m/s is 15.6 kt, and 15 kt is 7.7 m/s.
  expect(winds('30008G12MPS', { unit: 'kt' })).toEqual([[300, '300° at 15.6, gusts 23.3 kt']]);
  expect(winds('30015KT', { unit: 'MPS' })).toEqual([[300, '300° at 7.7 MPS']]);
  expect(winds('30015KT', { unit: 'knots' })).toEqual([[300, '300° at 15 knots']]);
  // The parts, their unit and the limit are those of the first wind.
  const parted = { winds: '30008MPS', strips: ['33'], limit: 5 };
  expect(made(parted)).toMatchObject({ unit: 'm/s', limit: 5, parts: [['33', 6.9, -4], ['15', -6.9, 4]] });
  expect(made({ ...parted, limit: '5 m/s' }).limit).toBe(5);
  // A limit in another unit is turned into that of the wind.
  expect(made({ ...parted, limit: '12 kt' }).limit).toBe(6.2);
  expect(refused({ ...parted, limit: '5 bft' })).toMatch(/^compass limit: "5 bft" is not in m\/s, the unit of the wind/);
});

test('the unit of a wind may be beside its numbers, and is never taken for a name', () => {
  const eight = [[240, '240° at 8 m/s']];
  for (const written of [[240, 8, 'm/s'], [240, 8, 'MPS'], [240, '8 m/s'], record({ from: 240, speed: 8, unit: 'm/s' }), record({ from: 240, speed: '8 mps' }), '240 at 8 m/s'])
    expect(made({ winds: [written], strips: ['27'], parts: true }), JSON.stringify(written)).toMatchObject({ winds: eight, unit: 'm/s' });
  expect(winds([[240, 15, 25, 'MPS']])).toEqual([[240, '240° at 15, gusts 25 m/s']]);
  expect(winds([[240, 8, 'm/s', 'Surface']])).toEqual([[240, 'Surface 240° at 8 m/s']]);
  expect(winds([record({ from: 240, speed: 5, unit: 'bft' })])).toEqual([[240, '240° at 5 bft']]);
  expect(winds([[240, 8, 'm/s']], { unit: 'kt' })).toEqual([[240, '240° at 15.6 kt']]);
});

test('the longest words for four winds have room', () => {
  const checked = (item: unknown) => checkCompass(z.strictObject(compassFields).parse(item) as CompassItem);
  const label = 'x'.repeat(60);
  const unit = 'miles per hour u';
  const loose = made({ winds: Array(4).fill(['light and variable', 999999.4, 1e6, label]), unit, strips: ['27'], limit: 5 });
  expect(checked(loose)).toBeUndefined();
  const varying = made({ winds: [[240, 999999.4, 1e6, '210V270', label]], unit, strips: ['21'], limit: 900000 });
  expect(checked(varying)).toBeUndefined();
});

test('a wind is read in the words that people use', () => {
  const fifteen = [[240, '240° at 15 kt']];
  for (const written of ['from 240 at 15 kt', 'Wind 240 at 15', '240 degrees at 15 knots', '15 kt from 240', [240, '15 kt'], '24015', [['24015KT']], 'KSFO 301756Z 24015KT 10SM FEW020'])
    expect(winds(written), JSON.stringify(written)).toEqual(fifteen);
  for (const written of ['NW 15 kt', 'from the northwest at 15 kt', 'north-west at 15']) expect(winds(written), written).toEqual([[315, '315° at 15 kt']]);
  expect(winds([['24015KT', 'Surface']])).toEqual([[240, 'Surface 240° at 15 kt']]);
  expect(winds(['24015KT', 'Surface'])).toEqual([[240, 'Surface 240° at 15 kt']]);
  expect(winds(['24015KT', '210V270'])).toEqual([[240, '240° at 15 kt, varying 210° to 270°']]);
  expect(made({ winds: 'light and variable' }).windNote).toBe('Wind light and variable');
  expect(made({ winds: ['variable', '3 kt'] }).windNote).toBe('Wind variable at 3 kt');
  // Of a gust between two speeds it is the stronger that counts.
  expect(winds('240 at 15, gusts 20-25 kt')).toEqual([[240, '240° at 15, gusts 25 kt']]);
  // A speed alone is no bearing.
  for (const written of [[null, 18], [[null, 18]]]) expect(made({ winds: written }).winds, JSON.stringify(written)).toBeUndefined();
  for (const none of ['strong', '240P49KT', '210V270', '240 at 12-18 kt']) expect(refused({ winds: none }), none).toMatch(/ is not a wind\. Write \[from, speed\]/);
});

test('a wind with no direction is said in words, and has no arrow', () => {
  for (const written of ['VRB03KT', ['VRB03KT'], 'variable at 3 kt', ['VRB', 3], [['VRB', 3]], record({ from: 'variable', speed: 3 })])
    expect(made({ label: 'A', winds: written }), JSON.stringify(written)).toEqual({ label: 'A', up: 0, windNote: 'Wind variable at 3 kt' });
  expect(made({ winds: 'VRB' }).windNote).toBe('Wind variable');
  expect(made({ winds: 'VRB02G07MPS' }).windNote).toBe('Wind variable at 2, gusts 7 m/s');
  expect(made({ winds: [['VRB', 3, 'Surface'], [240, 18]] })).toMatchObject({ windNote: 'Surface: variable at 3 kt', winds: [[240, '240° at 18 kt']] });
  // Nobody can say its parts. It can be all across a runway.
  const rose = (wind: string, more: Props) => made({ winds: wind, strips: ['27'], ...more });
  expect(rose('VRB03KT', { limit: 12, mark: true })).toEqual({
    label: 'Compass', up: 0, strips: [[270, '27', '09']], windNote: 'Wind variable at 3 kt, up to 3 kt across any runway, within the limit of 12 kt',
  });
  expect(rose('VRB05G15KT', { limit: 12 }).windNote).toBe('Wind variable at 5, gusts 15 kt, up to 15 kt across any runway, over the limit of 12 kt');
  expect(rose('VRB03KT', { parts: true }).windNote).toBe('Wind variable at 3 kt, up to 3 kt across any runway');
  // A calm one is from nowhere, and not from north.
  for (const calm of ['00000KT', 'calm', '00000MPS']) expect(made({ winds: calm }), calm).toEqual({ label: 'Compass', up: 0, windNote: 'Wind calm' });
  expect(rose('00000KT', { limit: 12 })).toMatchObject({ parts: [['27', 0, 0], ['09', 0, 0]], limit: 12 });
  expect(refused({ winds: Array(5).fill('VRB03KT') })).toBe('compass winds: at most 4 winds fit on one rose, not 5');
});

test('a wind that varies has its arrow, and says between what', () => {
  expect(winds('24015KT 210V270')).toEqual([[240, '240° at 15 kt, varying 210° to 270°']]);
  expect(winds(['24015G25KT 330V030'])).toEqual([[240, '240° at 15, gusts 25 kt, varying 330° to 030°']]);
  // An end that is signed as within the limit for the mean wind is not left at that where it varies past it.
  const at = (strip: string, limit: number) => (winds('24015KT 210V270', { strips: [strip], limit }) as [number, string][])[0][1];
  expect(at('21', 12)).toBe('240° at 15 kt, varying 210° to 270°, crosswind up to 13 kt');
  expect(at('21', 14)).toBe('240° at 15 kt, varying 210° to 270°');
  expect(at('30', 12)).toBe('240° at 15 kt, varying 210° to 270°');
  // Through north as well: from 330 to 030 it is right across runway 27.
  expect((winds('30010KT 300V030', { strips: ['27'], limit: 8 }) as [number, string][])[0][1]).toMatch(/crosswind up to 10 kt$/);
});

test('a runway has the numbers of both its ends', () => {
  expect(strips([[270, '27']])).toEqual([[270, '27', '09']]);
  expect(strips([270, '27'])).toEqual([[270, '27', '09']]);
  expect(strips('27')).toEqual([[270, '27', '09']]);
  expect(strips(270)).toEqual([[270, '27', '09']]);
  expect(strips([[264, '26'], [70, '7'], 'RWY 16L'])).toEqual([[264, '26', '08'], [70, '7', '25'], [160, '16L', '34R']]);
  expect(strips(['36', '18C'])).toEqual([[0, '36', '18'], [180, '18C', '36C']]);
  expect(strips([record({ heading: 43, name: '4R' })])).toEqual([[43, '4R', '22L']]);
  expect(strips([[4]])).toEqual([[4, '36', '18']]);
  // The name of the other end turns the runway round.
  expect(strips([[90, '27']])).toEqual([[270, '27', '09']]);
  for (const name of ['strip', 'runways', 'runway']) expect(made({ [name]: [[270, '27']] }).strips).toEqual([[270, '27', '09']]);
  expect(refused({ strips: [[180, '27']] })).toBe(
    'compass strips: runway 27 does not lie on 180°. Write [heading, name] with the heading of that runway, such as [270, "27"]'
  );
  expect(refused({ strips: '40' })).toBe('compass strips: there is no runway 40. Runways are numbered 01 to 36');
  expect(refused({ strips: 'grass' })).toBe('compass strips: a runway is [heading, name], such as [270, "27"]');
  expect(strips(Array.from({ length: compassMost.strips }, (_, i) => [i * 40]))).toHaveLength(3);
  expect(refused({ strips: [[10], [50], [90], [130]] })).toBe('compass strips: at most 3 runways fit on one rose, not 4');
});

test('a runway named by both its ends keeps the letter of each', () => {
  expect(strips([[90, '09L/27R'], [90, '09R/27L']])).toEqual([[90, '09L', '27R'], [90, '09R', '27L']]);
  expect(strips(['RWY 9L-27R', '18C and 36C', [60, '06/24']])).toEqual([[90, '9L', '27R'], [180, '18C', '36C'], [60, '06', '24']]);
  // Its heading may be that of the second end.
  expect(strips([[270, '09L/27R']])).toEqual([[90, '09L', '27R']]);
  const four = { strips: [[90, '09L/27R'], [90, '09R/27L']], winds: [[300, 15]], parts: true };
  expect(['09L', '27R', '09R', '27L'].map((mark) => made({ ...four, mark }).mark)).toEqual([0, 1, 2, 3]);
  expect((made(four).parts as Part[]).map(([end]) => end)).toEqual(['09L', '27R', '09R', '27L']);
  // Two runways are not one.
  expect(refused({ strips: [[90, '09L/09R']] })).toBe(
    'compass strips: "09L/09R" is not one runway. Its ends are half a turn apart, such as "09/27". Write each runway as [heading, name] in strips'
  );
  expect(refused({ strips: ['09/45'] })).toBe('compass strips: there is no runway 45. Runways are numbered 01 to 36');
});

type Part = [end: string, head: number, cross: number];
const parts = (from: number, speed: number, written: unknown, more: Props = {}) =>
  made({ winds: [[from, speed]], strips: written, parts: true, ...more }).parts as Part[];

test('the first wind in two parts at each end of every runway', () => {
  expect(parts(300, 15, [[330, '33'], [240, '24']])).toEqual([['33', 13, -7.5], ['15', -13, 7.5], ['24', 7.5, 13], ['06', -7.5, -13]]);
  // Through north, both ways.
  expect(parts(350, 20, [[10, '01']])).toEqual([['01', 18.8, -6.8], ['19', -18.8, 6.8]]);
  expect(parts(10, 20, [[350, '35']])).toEqual([['35', 18.8, 6.8], ['17', -18.8, -6.8]]);
  expect(parts(360, 20, [[0, '36']])).toEqual([['36', 20, 0], ['18', -20, 0]]);
  // From any bearing over any heading, they are the wind times the cosine and the sine of the angle between them.
  for (let from = 0; from < 360; from += 7)
    for (let heading = 0; heading < 360; heading += 13)
      parts(from, 27, [[heading]]).forEach(([, head, cross], end) => {
        const off = ((from - heading - end * 180) * Math.PI) / 180;
        expect(Math.abs(head - 27 * Math.cos(off)), `${from} over ${heading}`).toBeLessThanOrEqual(0.0501);
        expect(Math.abs(cross - 27 * Math.sin(off)), `${from} over ${heading}`).toBeLessThanOrEqual(0.0501);
        expect(Object.is(head, -0) || Object.is(cross, -0)).toBe(false);
      });
  // Along the true heading of the runway, not its number. Only the first wind counts, and it may be calm.
  expect(parts(264, 10, [[264, '26']])[0]).toEqual(['26', 10, 0]);
  expect(made({ winds: [[300, 15], [30, 40]], strips: ['33'], parts: true }).parts).toEqual([['33', 13, -7.5], ['15', -13, 7.5]]);
  expect(parts(300, 0, ['33'])).toEqual([['33', 0, 0], ['15', 0, 0]]);
  expect(made({ wind: '30015KT', runway: '33', parts: true })).toMatchObject({ parts: [['33', 13, -7.5], ['15', -13, 7.5]], unit: 'kt' });
  expect(made({ winds: [[300, 15]], strips: ['33'], parts: true, unit: '' }).unit).toBeUndefined();
  for (const name of ['components', 'split', 'resolve']) expect(made({ winds: [[300, 15]], strips: ['33'], [name]: true }).parts).toHaveLength(2);
  // Not unless they are asked for, and not without a wind or a runway.
  expect(made({ winds: [[300, 15]], strips: ['33'] })).toEqual({ label: 'Compass', up: 0, winds: [[300, '300° at 15 kt']], strips: [[330, '33', '15']] });
  expect(made({ winds: [[300, 15]], parts: true }).parts).toBeUndefined();
  expect(made({ strips: ['33'], parts: true, limit: 12 })).toEqual({ label: 'Compass', up: 0, strips: [[330, '33', '15']] });
  // One whose speed is not known yet has none either, and the next wind does not take its place.
  for (const wind of [[300, null], [null, 15], [undefined, undefined], record({ from: 300, speed: null })])
    expect(made({ winds: [wind, [30, 40]], strips: ['33'], parts: true, limit: 12 })).not.toHaveProperty('parts');
  expect(refused({ winds: [[300]], strips: ['33'], parts: true })).toBe('compass parts: a wind without a speed has no parts. Write [from, speed], such as [240, 18]');
});

test('a limit for the crosswind asks for the parts as well', () => {
  const wind = { winds: [[300, 15]], strips: ['33'] };
  expect(made({ ...wind, limit: 12 })).toMatchObject({ limit: 12, unit: 'kt', parts: [['33', 13, -7.5], ['15', -13, 7.5]] });
  expect(made({ ...wind, limit: '12 kt' }).limit).toBe(12);
  expect(made({ ...wind, crosswindLimit: '7.5' }).limit).toBe(7.5);
  expect(made({ ...wind, limit: 0 }).limit).toBe(0);
  // In the unit of the wind, by any of its names. 12 kt is 6.2 m/s.
  for (const [unit, limit] of [['knots', '12 kt'], ['kt', '12 Knots'], ['m/s', '12 mps'], ['', '12 kt']]) expect(made({ ...wind, unit, limit }).limit).toBe(12);
  expect(made({ ...wind, unit: 'm/s', limit: '12 kt' }).limit).toBe(6.2);
  for (const none of [false, null, '']) expect(made({ ...wind, limit: none }).parts).toBeUndefined();
  for (const wrong of ['demo', -4, Infinity]) expect(refused({ ...wind, limit: wrong })).toMatch(/^compass limit: ".*" is not a speed\. Write the most crosswind as a number, such as 12$/);
});

test('a gust is read wherever people write it, and the ends have its crosswind', () => {
  const gusty = { winds: [[300, '300° at 15, gusts 25 kt']], limit: 12, parts: [['33', 13, -7.5, -12.5], ['15', -13, 7.5, 12.5]] };
  for (const written of [
    '30015G25KT', '30015G25', '300/15G25KT', '300° at 15, gusts 25 kt', '300 at 15 kt gusting to 25 kt', ['30015G25KT'], [[300, 15, 25]], [300, 15, 25], [[300, '15', '25']],
    [[300, '15G25']], [[300, '15G25KT']], [[300, '15 gusting 25']], [[300, 15, 'G25']], [[300, 15, 'gusts to 25 kt']], [[300, 15, 'Gusting 25 kt']], [[300, 15, 25, '']],
    [record({ from: 300, speed: 15, gust: 25 })], record({ from: 300, speed: 15, gusts: '25 kt' }), record({ from: 300, speed: '15G25' }), record({ from: 300, speed: 15, gust: 'G25' }),
  ])
    expect(made({ winds: written, strips: ['33'], limit: 12 }), JSON.stringify(written)).toMatchObject(gusty);
  // The name of the wind says the gust that the ends are signed by.
  expect(winds([[300, 15, 25, 'Surface']])).toEqual([[300, 'Surface 300° at 15, gusts 25 kt']]);
  expect(winds([[300, 15, 25, 'Tower: 300 at 15']])).toEqual([[300, 'Tower: 300 at 15, gusts 25 kt']]);
  expect(winds([[300, 15, 25, 'Tower: 300 at 15 G25']])).toEqual([[300, 'Tower: 300 at 15 G25']]);
  expect(winds([[300, 15, '25 kt gusts']])).toEqual([[300, '25 kt gusts']]);
  expect(winds([[300, 15, 25]], { unit: '' })).toEqual([[300, '300° at 15, gusts 25']]);
  expect((winds([[300, 15, 25, 'x'.repeat(60)]], { unit: 'nautical mi/h' }) as [number, string][])[0][1]).toMatch(/^x+… 300° at 15, gusts 25 nautical mi\/h$/);
  // Along the runway there is no crosswind, and none in a gust.
  expect(made({ winds: [[330, 15, 25]], strips: ['33'], parts: true }).parts).toEqual([['33', 15, 0], ['15', -15, 0]]);
  // None is none, and neither is one no stronger than the wind, nor a number that is something else.
  for (const none of [[300, 15, 0], [300, 15, 15], [300, 15, 10], [300, 15, null], [300, 15, false], [300, 15, 'Taxiway G5'], [300, 15, 'Aloft (G 3000 ft)'], [300, 15, 30, 40]])
    expect(made({ winds: [none], strips: ['33'], limit: 12 }).parts, JSON.stringify(none)).toEqual([['33', 13, -7.5], ['15', -13, 7.5]]);
  // One that cannot be read is never dropped without a word: the ends would be signed as if there were none.
  for (const [gust, said] of [['strong', '"strong"'], [-5, '"-5"'], [true, 'that']])
    expect(refused({ winds: [record({ from: 300, speed: 15, gust })] })).toBe(`compass winds: a gust of ${said} cannot be drawn. Write [from, speed, gust], such as [240, 18, 25]`);
  expect(refused({ winds: '30015 gusty' })).toBe('compass winds: "30015 gusty" is not a wind. Write [from, speed], such as [240, 18]');
});

test('what has no bearing yet is left out, and what is beside it is drawn', () => {
  const [course, heading] = [[185, 'Course'], [176, 'Heading']];
  const rose = (more: Props) => made({ needles: [course], ...more });
  expect(rose({ needles: [course, [null, 'Track'], [undefined, 'Radial'], record({ bearing: null, label: 'Hold' }), heading] }).needles).toHaveLength(2);
  expect(rose({ winds: [[null, null], [240, 18]] }).winds).toEqual([[240, '240° at 18 kt']]);
  expect(rose({ sectors: [[null, 90, 'Hold'], [0, null], record({ from: 0, to: null }), [0, 90]] }).sectors).toEqual([[0, 90, '', '']]);
  // The angle is between the two it was asked for, or there is none.
  expect(rose({ needles: [[null, 'Track'], course, heading], gap: true })).not.toHaveProperty('gap');
  expect(rose({ needles: [course, [null, 'Track'], heading], gap: true })).not.toHaveProperty('gap');
  expect(rose({ needles: [course, heading, [null, 'Track']], gap: true }).gap).toBe(true);
  expect(made({ course: 185, heading: 176, gap: true }).gap).toBe(true);
  for (const none of [null, false]) expect(made({ needles: [course] }, { onChange: none })).not.toHaveProperty('change');
  // The next needle would turn in its place.
  expect(refused({ needles: [[null, 'Track'], course] }, { onChange: () => 0 })).toMatch(/^compass needles: a needle is \[bearing, label\]/);
  // One that says nothing of it may be a mistake, and a sector may be a limit.
  expect(refused({ needles: [['Track']] })).toMatch(/^compass needles: a needle is/);
  expect(refused({ sectors: [[0, undefined, 'No entry']] })).toMatch(/^compass sectors: a sector is/);
});

test('one end of a runway to point out', () => {
  const two = { strips: [[330, '33L'], [60, '6']] };
  const mark = (written: unknown, more: Props = {}) => made({ ...two, mark: written, ...more }).mark;
  expect(['33L', '33', 33, '15R', 'RWY 15', '06', 6, 24, 240].map((written) => mark(written))).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3]);
  for (const none of [false, null, undefined, '']) expect(mark(none)).toBeUndefined();
  // Alone, it is the end that lands most into the wind.
  expect(mark(true, { winds: [[300, 15]] })).toBe(0);
  expect(mark(true, { winds: [[200, 15]] })).toBe(3);
  expect(mark('best', { winds: [[90, 15]] })).toBe(2);
  expect(mark(true, { winds: [[90, 0]] })).toBeUndefined();
  // It needs no speed for that.
  expect(mark(true, { winds: [[90]] })).toBe(2);
  expect(mark(true)).toBeUndefined();
  expect(refused({ ...two, mark: '28' })).toBe('compass mark: there is no runway "28" on this rose. Write one of 33L, 15R, 6, 24');
  expect(refused({ ...two, mark: '33R' })).toBe('compass mark: there is no runway "33R" on this rose. Write one of 33L, 15R, 6, 24');
  expect(made({ mark: '33' })).toEqual({ label: 'Compass', up: 0 });
});

test('what is at the top', () => {
  const two = [[310, 'Heading 310°'], [355, 'Station 355°']];
  expect(made({ needles: two }).up).toBe(0);
  expect(made({ needles: two, up: 310 }).up).toBe(310);
  expect(made({ needles: two, up: '310°' }).up).toBe(310);
  expect(made({ needles: two, up: 'NE' }).up).toBe(45);
  expect(made({ needles: two, up: 'station' }).up).toBe(355);
  expect(made({ needles: two, up: 'runway' }).up).toBe(0);
  expect(made({ needles: two, up: true }).up).toBe(310);
  expect(made({ needles: two, headingUp: 310 }).up).toBe(310);
  expect(made({ needles: two, trackUp: 400 }).up).toBe(40);
  expect(made({ needles: two, top: 0 }).up).toBe(0);
  // North put somewhere is the same turned round.
  expect(made({ needles: two, north: 90 }).up).toBe(270);
  expect(made({ north: 0 }).up).toBe(0);
  expect(refused({ up: [1, 2] })).toBe('compass up: that is not a bearing. Write degrees clockwise from north, such as 185');
});

test('a needle to turn has a step', () => {
  const onChange = vi.fn();
  const course = { needles: [[185, 'Course 185°']] };
  expect(made(course, { onChange })).toMatchObject({ change: true, step: 1 });
  expect(made({ ...course, step: '5' }, { onChange }).step).toBe(5);
  expect(made({ ...course, step: 0 }, { onChange }).step).toBe(1);
  expect(made({ ...course, step: -3 }, { onChange }).step).toBe(1);
  expect(made({ ...course, step: 'fine' }, { onChange }).step).toBe(1);
  expect(made({ ...course, step: 500 }, { onChange }).step).toBe(180);
  expect(made({ ...course, step: 0.01 }, { onChange }).step).toBe(0.1);
  expect(made({ ...course, step: 2.5 }, { onChange }).handler?.(74)).toBeUndefined();
  expect(onChange).toHaveBeenLastCalledWith(185);
  made({ ...course, step: 0.1 }, { onChange }).handler?.(3599);
  expect(onChange).toHaveBeenLastCalledWith(359.9);
  // Steps that do not divide a turn stop before north.
  made({ ...course, step: 7 }, { onChange }).handler?.(51);
  expect(onChange).toHaveBeenLastCalledWith(357);
  expect(made({ ...course, step: 7 }, { onChange }).handler?.(52)).toBeUndefined();
  // Only a needle to turn has a step, and a rose to turn has a needle.
  expect(made({ ...course, step: 5 })).toEqual({ label: 'Course', up: 0, needles: [[185, 'Course 185°', 'ink', 'solid']] });
  expect(made({}, { onChange })).toEqual({ label: 'Compass', up: 0, needles: [[0, '360°', 'ink', 'solid']], change: true, step: 1, handler: expect.any(Function) });
  expect(made({ ...course, disabled: true }, { onChange })).toMatchObject({ disabled: true, change: true });
  expect(made({ ...course, disabled: false }).disabled).toBeUndefined();
  expect(refused(course, { onChange: 'setCourse' })).toBe('compass onChange: expected a function, such as onChange={(degrees) => setCourse(degrees)}');
});

test('every prop it reads is one a model may write', () => {
  for (const name of compassAttributes) expect(compassGuest, name).toContain(`"${name}"`);
  const read = [...compassGuest.matchAll(/take\(([^)]*)\)/g)].flatMap(([, names]) => names.split(',').map((name) => name.trim().replace(/"/g, '')));
  for (const name of read.filter((name) => name !== 'key')) expect(compassAttributes, name).toContain(name);
});

test('the host accepts what the guest makes, and nothing else', () => {
  const base = { label: 'A', up: 0 };
  const ok = (more: object) => item.safeParse({ ...base, ...more }).success;
  expect(ok({})).toBe(true);
  expect(ok({ needles: [[185, 'Course 185°', 'ink', 'solid']] })).toBe(true);
  expect(ok({ needles: [[185, 'Course 185°', '#ff0000', 'ghost']] })).toBe(true);
  for (const wrong of [
    { label: '' },
    { up: 360 },
    { up: -1 },
    { needles: [[360, 'A', 'ink', 'solid']] },
    { needles: [[185, '', 'ink', 'solid']] },
    { needles: [[185, 'A', 'purple', 'solid']] },
    { needles: [[185, 'A', 'ink', 'wavy']] },
    { needles: [[185, 'A', 'ink']] },
    { needles: Array(7).fill([185, 'A', 'ink', 'solid']) },
    { sectors: [[0, 721, '', '']] },
    { sectors: [[360, 361, '', '']] },
    { sectors: Array(7).fill([0, 90, '', '']) },
    { winds: [[240]] },
    { winds: Array(5).fill([240, '240°']) },
    { strips: [[270, '27']] },
    { strips: [[270, '27<', '09']] },
    { strips: Array(4).fill([270, '27', '09']) },
    { parts: [['33', 13, -7.5]] },
    { parts: [['33<', 13, -7.5], ['15', -13, 7.5]] },
    { parts: [['33', '13', -7.5], ['15', -13, 7.5]] },
    { parts: [['33', 13, -7.5, '12.5'], ['15', -13, 7.5]] },
    { parts: [['33', 13, -7.5, -12.5, 0], ['15', -13, 7.5]] },
    { unit: '' },
    { limit: -1 },
    { mark: 6 },
    { mark: 0.5 },
    { mark: '33' },
    { gap: false },
    { change: false },
    { step: 0 },
    { step: 181 },
    { disabled: false },
    { style: 'color: red' },
    { html: '<b>' },
  ])
    expect(ok(wrong), JSON.stringify(wrong)).toBe(false);

  const checked = (more: object) => checkCompass(item.parse({ ...base, ...more }) as CompassItem);
  const two = [[185, 'Course 185°', 'ink', 'solid'], [176, 'Heading 176°', 'ink', 'solid']];
  expect(checked({ needles: two, gap: true })).toBeUndefined();
  expect(checked({ needles: two.slice(0, 1), gap: true })).toBe('compass gap: the angle is between the first two needles');
  expect(checked({ sectors: [[90, 90, '', '']] })).toBe('compass sectors: a sector runs clockwise from its start, one turn at most');
  expect(checked({ sectors: [[90, 451, '', '']] })).toBe('compass sectors: a sector runs clockwise from its start, one turn at most');
  expect(checked({ sectors: [[90, 450, '', '']] })).toBeUndefined();
  expect(checked({ change: true, step: 5 })).toBe('compass onChange: a needle to turn needs its bearing and its step');
  expect(checked({ needles: two, change: true })).toBe('compass onChange: a needle to turn needs its bearing and its step');
  expect(checked({ needles: two, step: 5 })).toBe('compass step: only a needle to turn has steps');
  expect(checked({ needles: two, change: true, step: 5 })).toBeUndefined();
  const wind = { winds: [[300, '300° at 15 kt']], strips: [[330, '33', '15']] };
  const split = [['33', 13, -7.5], ['15', -13, 7.5]];
  expect(checked({ ...wind, parts: split, unit: 'kt', limit: 12, mark: 1 })).toBeUndefined();
  expect(checked({ ...wind, parts: [['33', 13, -7.5, -12.5], ['15', -13, 7.5]], unit: 'kt' })).toBeUndefined();
  for (const gust of [-7.4, 12.5]) expect(checked({ ...wind, parts: [['33', 13, -7.5, gust], split[1]] })).toBe('compass parts: a gust is no less than the wind it is a gust of, and from the same side');
  const reason = 'compass parts: a wind has its two parts at each end of every runway, in their order';
  expect(checked({ ...wind, parts: [...split].reverse() })).toBe(reason);
  expect(checked({ ...wind, parts: [...split, ...split] })).toBe(reason);
  expect(checked({ strips: wind.strips, parts: split })).toBe(reason);
  expect(checked({ strips: wind.strips, parts: split, windNote: 'Wind calm' })).toBeUndefined();
  expect(checked({ ...wind, limit: 12 })).toBe('compass limit: only the parts of a wind have a unit and a limit');
  expect(checked({ ...wind, mark: 2 })).toBe('compass mark: it is the place of one end of a runway');
});

test('the host takes a turn only on a step of a needle that turns', () => {
  const p: CompassItem = { label: 'A', up: 0, needles: [[185, 'Course 185°', 'ink', 'solid']], change: true, step: 5 };
  // Steps of 5 degrees: 72 of them, from 0 at north to 71 at 355.
  expect(acceptsCompassTurn(p, 38)).toBe(true);
  expect(acceptsCompassTurn(p, 0)).toBe(true);
  expect(acceptsCompassTurn(p, 71)).toBe(true);
  expect(acceptsCompassTurn(p, 72)).toBe(false);
  expect(acceptsCompassTurn(p, 37.5)).toBe(false);
  expect(acceptsCompassTurn(p, -1)).toBe(false);
  expect(acceptsCompassTurn(p, NaN)).toBe(false);
  expect(acceptsCompassTurn({ ...p, step: 0.1 }, 1847)).toBe(true);
  expect(acceptsCompassTurn({ ...p, step: 0.1 }, 3600)).toBe(false);
  expect(acceptsCompassTurn({ ...p, disabled: true }, 38)).toBe(false);
  expect(acceptsCompassTurn({ ...p, change: undefined, step: undefined }, 38)).toBe(false);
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
  const props = {
    ...contract,
    needles: [[185, 'Course'], ['NE', 'Station', '#0AF', 'faint'], { $bearing: '176°', $label: 'Heading', $color: 'amber' }],
    sectors: [[270, 20, 'Parallel'], { $from: 'N', $to: 90 }],
    winds: ['24018G25KT', [300, 15.26, 'Aloft']],
    strips: ['RWY 16L', [90, '27']],
    up: 'heading',
    limit: 12,
  };
  const result = context.evalCode(
    `(()=>{${helpers}const rest=${jsLiteral(props)};const call=(${compassGuest})(rest,[],{onChange:at=>at+1});return JSON.stringify([rest,call(37),call(0,71)])})()`
  );
  const handle = context.unwrapResult(result);
  const { handler, ...fields } = made(props, { onChange: (at: number) => at + 1 });
  expect(JSON.parse(context.dump(handle))).toEqual([fields, handler?.(37), handler?.(0, 71)]);
  expect(fields).toMatchObject({ up: 176, step: 5, strips: [[160, '16L', '34R'], [270, '27', '09']], winds: [[240, '240° at 18, gusts 25 kt'], [300, 'Aloft 300° at 15.3 kt']] });
  expect(handler?.(37)).toBe(186);
  handle.dispose();
  for (const [wrong, message] of [
    [{ needles: [[185, 'A'], [1], [2], [3], [4], [5], [6]] }, 'compass needles: at most 6 needles fit on one rose, not 7'],
    [{ strips: [[180, '27']] }, refused({ strips: [[180, '27']] })],
    [{ sectors: [[90, 90]] }, refused({ sectors: [[90, 90]] })],
  ] as const) {
    const failed = context.evalCode(`(()=>{${helpers}return (${compassGuest})(${jsLiteral(wrong)},[],{})})()`);
    expect(failed.error && context.dump(failed.error).message).toBe(message);
    failed.error?.dispose();
  }
  context.dispose();
});
test('a name with no room beside its wind ends in an ellipsis, at the end of a whole character', () => {
  const report = '24015G25KT 210V270', said = ' 240° at 15, gusts 25 kt, varying 210° to 270°';
  expect(winds([[report, 'Surface wind at the main field as the tower reports it']])).toEqual([[240, 'Surface wind at the main field as…' + said]]);
  expect(winds([[report, 'a' + '\u{1f600}'.repeat(29)]])).toEqual([[240, 'a' + '\u{1f600}'.repeat(16) + '…' + said]]);
});
