import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { expect, test, vi } from 'vitest';
import * as z from 'zod';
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
  expect(sectors([[0, 90, 'x'.repeat(80)]])).toEqual([[0, 90, 'x'.repeat(60), '']]);
  for (const name of ['sector', 'wedges', 'zones', 'arcs', 'ranges']) expect(made({ [name]: [[0, 90, 'A']] }).sectors).toEqual([[0, 90, 'A', '']]);
  expect(refused({ sectors: [[90, 90, 'Nothing']] })).toBe(
    'compass sectors: a sector from 090° to 090° has no width. Write [from, to, label] with to clockwise of from'
  );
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
  // As a report writes it, with the gust left out.
  expect(winds('24018KT')).toEqual([[240, '240° at 18 kt']]);
  expect(winds(['24018G25KT', '300 at 15'])).toEqual([[240, '240° at 18 kt'], [300, '300° at 15 kt']]);
  expect(winds([[240, 18]], { unit: 'mph' })).toEqual([[240, '240° at 18 mph']]);
  expect(winds([[240, 18]], { units: '' })).toEqual([[240, '240° at 18']]);
  // A name without a number gets the numbers. One that says them keeps its words.
  expect(winds([[240, 18, 'Surface wind'], [300, 15, 'Gusting 25 kt']])).toEqual([[240, 'Surface wind 240° at 18 kt'], [300, 'Gusting 25 kt']]);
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
  };
  const result = context.evalCode(
    `(()=>{${helpers}const rest=${JSON.stringify(props)};const call=(${compassGuest})(rest,[],{onChange:at=>at+1});return JSON.stringify([rest,call(37),call(0,71)])})()`
  );
  const handle = context.unwrapResult(result);
  const { handler, ...fields } = made(props, { onChange: (at: number) => at + 1 });
  expect(JSON.parse(context.dump(handle))).toEqual([fields, handler?.(37), handler?.(0, 71)]);
  expect(fields).toMatchObject({ up: 176, step: 5, strips: [[160, '16L', '34R'], [270, '27', '09']], winds: [[240, '240° at 18 kt'], [300, 'Aloft 300° at 15.3 kt']] });
  expect(handler?.(37)).toBe(186);
  handle.dispose();
  for (const [wrong, message] of [
    [{ needles: [[185, 'A'], [1], [2], [3], [4], [5], [6]] }, 'compass needles: at most 6 needles fit on one rose, not 7'],
    [{ strips: [[180, '27']] }, refused({ strips: [[180, '27']] })],
    [{ sectors: [[90, 90]] }, refused({ sectors: [[90, 90]] })],
  ] as const) {
    const failed = context.evalCode(`(()=>{${helpers}return (${compassGuest})(${JSON.stringify(wrong)},[],{})})()`);
    expect(failed.error && context.dump(failed.error).message).toBe(message);
    failed.error?.dispose();
  }
  context.dispose();
});
