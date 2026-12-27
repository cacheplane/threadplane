import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { describe, expect, test, vi } from 'vitest';
import * as z from 'zod';
import type { MapItem } from '../view/map';
import { acceptsMapMove, checkMap, mapAttributes, mapFields, mapGuest, mapSteps, mapBase } from './map';
import { guest, record } from './try-guest';

type Props = Record<string, unknown>;
type Act = (at: number, value?: number) => unknown;
const made = guest(mapGuest);
const shape = z.strictObject(mapFields);

/** What the guest makes of the props a model wrote, as the host checks it. */
function run(props: Props, handlers?: unknown) {
  const { onMove, onDrag, onChange, ...rest } = props;
  const { rest: fields, handler } = made(rest, (handlers ?? { onMove, onDrag, onChange }) as never);
  const item = shape.parse(fields) as unknown as MapItem;
  expect(checkMap(item)).toBeUndefined();
  return { item, act: handler as Act | undefined };
}
const item = (props: Props) => run(props).item;
const refused = (props: Props) => {
  try {
    run(props);
  } catch (error) {
    return (error as Error).message;
  }
  return undefined;
};
/** Numbers to six places, so that what trigonometry gives can be written down. */
const near = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value, (_, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));
const xy = (x: number, y: number) => [x, y, 'xy'];
const abc = ['ABC', 0, 0, 'vor'];
const base = { label: 'Around ABC', places: [abc] };
const fn = () => undefined;

describe('what a model writes', () => {
  test('the example of the brief becomes places east and north of the origin', () => {
    const made = item({
      label: 'Holding at ABC',
      unit: 'NM',
      places: [abc, ['You', 250, 8, 'aircraft', 70]],
      tracks: [['Inbound 090', [[270, 4], [0, 0]]]],
      rings: [['ABC', 5]],
      arcs: [['ABC', 12, 180, 270, '12 DME arc']],
      rays: [['ABC', 183, 14, 'R-183 lead']],
      sectors: [['ABC', 4, 200, 270, 'Teardrop', 'info']],
      runways: [['ABC', 270, 0.9, '27']],
      wind: [310, 15],
    });
    expect(near(made)).toEqual({
      label: 'Holding at ABC',
      unit: 'NM',
      places: [
        ['ABC', 0, 0, 'vor'],
        ['You', -7.517541, -2.736161, 'aircraft', 70],
      ],
      tracks: [['Inbound 090', [[-4, 0], [0, 0]], 'solid']],
      rings: [[0, 0, 5, '5 NM']],
      arcs: [[0, 0, 12, 180, 270, '12 DME arc']],
      rays: [[0, 0, 183, 14, 'R-183 lead']],
      sectors: [[0, 0, 4, 200, 270, 'Teardrop', 'info']],
      runways: [[0, 0, 270, 0.9, '27']],
      wind: [310, 15, 'kt'],
    });
    // Due west is straight to the left: no stray digits from the sine of a quarter turn.
    expect(made.tracks?.[0][1]).toEqual([[-4, 0], [0, 0]]);
  });

  test('a position is a bearing and a range, a name, a name with both, east and north, or a record', () => {
    const { places } = item({
      label: 'Positions',
      places: [
        abc,
        ['XYZ', 90, 30, 'vor'],
        ['South', 'XYZ', 180, 10],
        ['Grid', 3, 4, 'xy', 'fix'],
        ['Nested', [0, 2]],
        ['By name', ['xyz']],
        record({ name: 'Record', x: 1, y: 2, kind: 'tower' }),
        record({ name: 'From', bearing: 0, range: 7, from: 'XYZ' }),
        record({ name: 'East', east: '5', north: -5 }),
        record({ name: 'Radial', radial: 270, dme: 6, of: 'ABC', type: 'fix' }),
        ['Text', '090', '2'],
      ],
    });
    expect(places).toEqual([
      ['ABC', 0, 0, 'vor'],
      ['XYZ', 30, 0, 'vor'],
      ['South', 30, -10, 'airport'],
      ['Grid', 3, 4, 'fix'],
      ['Nested', 0, 2, 'airport'],
      ['By name', 30, 0, 'airport'],
      ['Record', 1, 2, 'tower'],
      ['From', 30, 7, 'airport'],
      ['East', 5, -5, 'airport'],
      ['Radial', -6, 0, 'fix'],
      ['Text', 2, 0, 'airport'],
    ]);
  });

  test('a place without a position is the center, and one can be given from a place that comes later', () => {
    expect(item({ label: 'One', places: [['KXYZ']] }).places).toEqual([['KXYZ', 0, 0, 'airport']]);
    // One place written without a list around it.
    expect(item({ label: 'One', places: ['KXYZ', 90, 5] }).places).toEqual([['KXYZ', 5, 0, 'airport']]);
    expect(item({ label: 'Two', places: [['B', 'A', 90, 1], ['A', 0, 2]] }).places).toEqual([
      ['B', 1, 2, 'airport'],
      ['A', 0, 2, 'airport'],
    ]);
    expect(item({ label: 'Center', places: [['A', 'center', 180, 3], ['B', 'Origin', 0, 1]] }).places).toEqual([
      ['A', 0, -3, 'airport'],
      ['B', 0, 1, 'airport'],
    ]);
  });

  test('a place with a long name is found by that name as it is written', () => {
    const long = 'The VOR on the hill behind the lake with the very long name number ';
    const { places, tracks, rings } = item({
      label: 'Long',
      places: [[long + 1, 0, 1, 'vor'], [long + 2, 90, 2, 'vor'], ['You', long + 2, 90, 1, 'aircraft', 0]],
      tracks: [['T', [long + 1, long + 2]]],
      rings: [[long + 2, 1]],
    });
    expect(places?.map((p) => p[0])).toEqual([
      'The VOR on the hill behind th…th the very long name number 1',
      'The VOR on the hill behind th…th the very long name number 2',
      'You',
    ]);
    expect(near(places?.[2])).toEqual(['You', 3, 0, 'aircraft', 0]);
    expect(tracks?.[0][1]).toEqual([[0, 1], [2, 0]]);
    expect(rings?.[0].slice(0, 3)).toEqual([2, 0, 1]);
    expect(item({ label: 'Long', runways: [[long, 270]], rings: [[long, 5]] }).rings).toEqual([[0, 0, 5, '5']]);
  });

  test('the name of another place alone is that place, here and wherever a position goes', () => {
    const k = ['K', [90, 10]];
    const made = item({
      label: 'Names',
      places: [abc, k, ['B', 'K', 'fix'], ['Craft', 'k', 'aircraft', 270], ['Late', 'Later'], ['Later', 0, 4], ['Mid', 'center'], record({ name: 'At', at: 'K', kind: 'tower' }), record({ name: 'Off', at: 'K', bearing: 0, range: 5 })],
      tracks: [['T', ['K', 'ABC']]],
      rings: [['B', 5]],
      arcs: [['K', 3, 0, 90]],
      rays: [['K', 0, 2]],
      sectors: [['K', 3, 0, 90]],
      runways: [['K', 90, 1]],
      center: 'B',
    });
    expect(made.places).toEqual([
      ['ABC', 0, 0, 'vor'], ['K', 10, 0, 'airport'], ['B', 10, 0, 'fix'], ['Craft', 10, 0, 'aircraft', 270], ['Late', 0, 4, 'airport'],
      ['Later', 0, 4, 'airport'], ['Mid', 0, 0, 'airport'], ['At', 10, 0, 'tower'], ['Off', 10, 5, 'airport'],
    ]);
    expect(made.tracks?.[0][1]).toEqual([[10, 0], [0, 0]]);
    for (const list of [made.rings, made.arcs, made.rays, made.sectors, made.runways]) expect(list?.[0].slice(0, 2)).toEqual([10, 0]);
    expect(made.center).toEqual([10, 0]);
    // A word that is a kind is one, also before the position, unless another place has that very name.
    expect(item({ label: 'Kinds', places: [['VOR', 'VOR'], ['X', 'vor', 90, 5], ['Y', 'VOR', 'fix']] }).places).toEqual([
      ['VOR', 0, 0, 'vor'], ['X', 5, 0, 'vor'], ['Y', 0, 0, 'fix'],
    ]);
    expect(item({ label: 'Kinds', places: [['Fix', 90, 5], ['X', 'fix']] }).places?.[1]).toEqual(['X', 0, 0, 'fix']);
    // From a place it is one, also in small letters, and its own name is a kind and not where it is.
    expect(item({ label: 'Kinds', places: [['Tower', 90, 10], ['B', 'tower', 0, 5], ['House', 'house'], ['Camp', 'camp', 90, 5]] }).places).toEqual([
      ['Tower', 10, 0, 'airport'], ['B', 10, 5, 'tower'], ['House', 0, 0, 'point'], ['Camp', 5, 0, 'point'],
    ]);
    // A name can be a number, as those of turning points are.
    expect(item({ label: 'Turns', places: [['1', 90, 10], ['You', '1', 'aircraft', 270], ['2', '1', 0, 5], ['90', '90', 5]] }).places).toEqual([
      ['1', 10, 0, 'airport'], ['You', 10, 0, 'aircraft', 270], ['2', 10, 5, 'airport'], ['90', 5, 0, 'airport'],
    ]);
    // One that is no place is said to be none, and never drawn at the center.
    expect(refused({ ...base, places: [abc, ['B', 'KILO', 'fix']] })).toBe(
      'map places: the position of "B" is "KILO", which is neither one of places nor a kind of place: a position is [bearing, range] from the center, the name of a place, or [name, bearing, range] from that place'
    );
    expect(refused({ ...base, places: [abc, record({ name: 'B', at: 'KILO' })] })).toMatch(/^map places: "KILO" is not one of places/);
    for (const prop of ['rings', 'arcs', 'rays', 'sectors']) expect(refused({ ...base, [prop]: [['KILO', 5, 0, 90]] })).toMatch(`map ${prop}: "KILO" is not one of places`);
    expect(refused({ ...base, tracks: [['T', ['ABC', 'KILO']]] })).toMatch(/^map tracks: "KILO" is not one of places/);
    expect(refused({ ...base, places: [['A', 'B'], ['B', 'A']] })).toMatch(/given from each other in a circle/);
  });

  test('a runway with the number of both its ends has that of its heading', () => {
    const runway = (...e: unknown[]) => item({ ...base, runways: [['ABC', ...e]] }).runways?.[0].slice(2);
    expect(runway(270, 1, '09L/27R')).toEqual([270, 1, '27R']);
    expect(runway(90, 1, '09L/27R')).toEqual([90, 1, '09L']);
    expect(runway('18/36')).toEqual([180, 0, '18']);
  });

  test('the kinds have the names people use, and only an aircraft keeps a heading', () => {
    const kinds = (words: (string | undefined)[]) =>
      item({ label: 'Kinds', places: words.map((kind, i) => ['P' + i, i * 20, 5, kind]) }).places?.map((p) => p[3]);
    expect(kinds(['airport', 'airfield', 'VOR', 'vortac', 'VOR/DME', 'navaid', 'fix', 'Waypoint', 'intersection'])).toEqual([
      'airport', 'airport', 'vor', 'vor', 'vor', 'vor', 'fix', 'fix', 'fix',
    ]);
    expect(kinds(['aircraft', 'plane', 'ownship', 'point', 'city', 'tower', 'obstacle', undefined, 'mountain'])).toEqual([
      'aircraft', 'aircraft', 'aircraft', 'point', 'point', 'tower', 'tower', 'airport', 'point',
    ]);
    expect(
      item({
        label: 'Headings',
        places: [
          ['You', 250, 8, 'aircraft', 430],
          ['Field', 0, 1, 'airport', 90],
          ['Other', 0, 2, 270, 'plane'],
          record({ name: 'Third', bearing: 0, range: 3, kind: 'aircraft', heading: -90 }),
          ['Still', 0, 4, 'aircraft'],
        ],
      }).places?.map((p) => p.slice(3))
    ).toEqual([['aircraft', 70], ['airport'], ['aircraft', 270], ['aircraft', 270], ['aircraft']]);
  });

  test('a track goes through positions, with a style and a paint by any of their names', () => {
    const places = [abc, ['XYZ', 90, 30, 'vor']];
    const { tracks } = item({
      label: 'Tracks',
      places,
      tracks: [
        ['Route', ['ABC', 'XYZ']],
        ['Planned', [['ABC'], [90, 10], ['XYZ', 0, 5]], 'dashed'],
        ['Was', [xy(0, 0), xy(1, 1)], 'faint', 'red'],
        ['Tone first', ['ABC', 'XYZ'], 'green', 'planned'],
        record({ label: 'Record', points: ['XYZ', 'ABC'], style: 'ghost', color: 'warning' }),
        ['ABC', 'XYZ'],
        [[0, 1], [0, 2]],
        ['Same twice', ['ABC', 'ABC', 'XYZ', record({ x: 30, y: 0 })]],
      ],
    });
    expect(tracks).toEqual([
      ['Route', [[0, 0], [30, 0]], 'solid'],
      ['Planned', [[0, 0], [10, 0], [30, 5]], 'dash'],
      ['Was', [[0, 0], [1, 1]], 'ghost', 'bad'],
      ['Tone first', [[0, 0], [30, 0]], 'dash', 'good'],
      ['Record', [[30, 0], [0, 0]], 'ghost', 'warn'],
      ['', [[0, 0], [30, 0]], 'solid'],
      ['', [[0, 1], [0, 2]], 'solid'],
      ['Same twice', [[0, 0], [30, 0]], 'solid'],
    ]);
    // One track written without a list around it.
    expect(item({ label: 'One', places, tracks: ['Leg', ['ABC', 'XYZ'], 'dash'] }).tracks).toEqual([
      ['Leg', [[0, 0], [30, 0]], 'dash'],
    ]);
  });

  test('a turn is an arc that leaves the leg before it and points at the position after it', () => {
    const turn = (...positions: unknown[]) => near(item({ label: 'Turn', tracks: [['T', positions]] }).tracks?.[0][1]);
    expect(turn(xy(0, 0), xy(0, 2), ['turn', 'right', 1], xy(3, 3))).toEqual([[0, 0], [0, 2], [1, 3, 90], [3, 3]]);
    expect(turn(xy(0, 0), xy(0, 2), ['turn', 'left', 1], xy(-3, 3))).toEqual([[0, 0], [0, 2], [-1, 3, -90], [-3, 3]]);
    // Without a side it turns the short way.
    expect(turn(xy(0, 0), xy(0, 2), ['turn', 1], xy(-3, 3))).toEqual([[0, 0], [0, 2], [-1, 3, -90], [-3, 3]]);
    expect(turn(xy(0, 0), xy(0, 2), ['arc', 'R', '1'], xy(3, 3))).toEqual([[0, 0], [0, 2], [1, 3, 90], [3, 3]]);
    expect(turn(xy(0, 0), xy(0, 2), record({ turn: 'right', radius: 1 }), xy(3, 3))).toEqual([
      [0, 0], [0, 2], [1, 3, 90], [3, 3],
    ]);
    // A position straight ahead needs no turn.
    expect(turn(xy(0, 0), xy(0, 2), ['turn', 'right', 1], xy(0, 5))).toEqual([[0, 0], [0, 2], [0, 5]]);
    // More than half a turn is two arcs.
    const long = turn(xy(0, 0), xy(0, 2), ['turn', 'right', 1], xy(-1, 0));
    expect(long).toHaveLength(5);
    expect(long?.[2][2]).toBeCloseTo(122.853, 2);
    expect(long?.[3][2]).toBe(long?.[2][2]);
    // An aircraft with a heading is a leg to turn from.
    expect(
      near(
        item({
          label: 'From the aircraft',
          places: [['You', 0, 0, 'aircraft', 90]],
          tracks: [['T', ['You', ['turn', 'left', 2], xy(2, 5)]]],
        }).tracks?.[0][1]
      )
    ).toEqual([[0, 0], [2, 2, -90], [2, 5]]);
  });

  const path = (...positions: unknown[]) => near(item({ label: 'Turn', tracks: [['T', positions]] }).tracks?.[0][1]) ?? [];
  test('a turn right after the first position is the arc to the next one, or a quarter turn and then straight', () => {
    // As far from the station as the radius: the arc is the one around it.
    expect(path([180, 10], ['turn', 'right', 10], [270, 10])).toEqual([[0, -10], [-10, 0, 90]]);
    expect(path([180, 10], ['turn', 'right', 10], [300, 10])).toEqual([[0, -10], [-8.660254, 5, 120]]);
    // From abeam the runway, half a circle to it.
    expect(path([90, 1], ['turn', 'left', 0.5], [0, 0])).toEqual([[1, 0], [0, 0, -180]]);
    // Farther off it leaves the arc after a quarter turn, on a tangent.
    const [start, turned, end] = path([150, 3], ['turn', 'right', 0.5], [0, 0]);
    expect([start, end]).toEqual([[1.5, -2.598076], [0, 0]]);
    expect(turned[2]).toBe(90);
    const [chord, leg] = [[turned[0] - start[0], turned[1] - start[1]], [-turned[0], -turned[1]]];
    expect(Math.hypot(...chord)).toBeCloseTo(0.5 * Math.SQRT2, 5);
    const angle = (v: number[]) => (Math.atan2(v[0], v[1]) * 180) / Math.PI;
    // The way out of an arc is half its turn on from its chord.
    expect((angle(leg) - angle(chord) + 360) % 360).toBeCloseTo(45, 3);
    // Without a side nothing says which way.
    expect(path([150, 3], ['turn', 0.5], [0, 0])).toHaveLength(2);
  });

  test('a turn too wide to reach the next position is the arc through both, and none goes round for nothing', () => {
    const wide = path([180, 3], [0, 0], ['turn', 'right', 2], [90, 3], ['turn', 'right', 2], [180, 1]);
    expect(wide.map((p) => p.slice(0, 2))).toEqual([[0, -3], [0, 0], [3, 0], [0, -1]]);
    expect(wide[2][2]).toBeCloseTo((2 * Math.asin(3 / 4) * 180) / Math.PI, 4);
    // Onto the arc around the station, not three quarters of a circle beside it.
    expect(path([180, 3], [180, 10], ['turn', 'right', 10], [270, 10])).toEqual([[0, -3], [0, -10], [-10, 0, 90]]);
    // A little to the left of straight on is no reason for a full circle to the right.
    expect(path(xy(0, 0), xy(0, 2), ['turn', 'right', 1], xy(-0.2, 9))).toEqual([[0, 0], [0, 2], [-0.2, 9]]);
    // A radius of nothing is a corner, and so is a turn that leads nowhere.
    for (const none of [['turn', 'right', 0], ['turn', 'right']]) expect(path(xy(0, 0), xy(0, 2), none, xy(3, 3))).toEqual([[0, 0], [0, 2], [3, 3]]);
    expect(path(['turn', 'left', 1], xy(0, 0), xy(0, 2), ['turn', 'left', 1])).toEqual([[0, 0], [0, 2]]);
    expect(path(xy(0, 0), xy(0, 2), ['turn', 'right', 1], ['turn', 'right', 1], xy(3, 3))).toEqual([[0, 0], [0, 2], [1, 3, 90], [3, 3]]);
  });

  test('a closed track with a turn at every corner is that shape with its corners round', () => {
    const corners = [xy(-1.5, 0), xy(-1.5, -1), xy(1.5, -1), xy(1.5, 0)];
    const loop = (radius: number, side: string, spots: unknown[] = corners) => path(...spots.flatMap((p) => [p, ['turn', side, radius]]), spots[0]);
    const pattern = [
      [-1.5, -0.3], [-1.5, -0.7], [-1.2, -1, -90], [1.2, -1], [1.5, -0.7, -90], [1.5, -0.3], [1.2, 0, -90], [-1.2, 0], [-1.5, -0.3, -90],
    ];
    expect(loop(0.3, 'left')).toEqual(pattern);
    // The positions say which way it goes round, and it is closed without the first one again.
    expect(loop(0.3, 'right')).toEqual(pattern);
    expect(path(...corners.flatMap((p) => [p, ['turn', 'left', 0.3]]))).toEqual(pattern);
    // Too wide for the short legs, it is as wide as they are.
    expect(loop(2, 'left')).toEqual([[-1.5, -0.5], [-1, -1, -90], [1, -1], [1.5, -0.5, -90], [1, 0, -90], [-1, 0], [-1.5, -0.5, -90]]);
    // Corners on a circle of that radius are the circle.
    expect(loop(1, 'right', [[0, 1], [90, 1], [180, 1], [270, 1]])).toEqual([[0, 1], [1, 0, 90], [0, -1, 90], [-1, 0, 90], [0, 1, 90]]);
    // Out and back with a turn at each end is a racetrack, inbound to where it began.
    expect(path([0, 0], ['turn', 'right', 1], xy(2, -4), ['turn', 'right', 1], [0, 0])).toEqual([[0, 0], [2, 0, 180], [2, -4], [0, -4, 180], [0, 0]]);
  });

  test('a track of many positions keeps its ends, its corners and its turns', () => {
    const arc = Array.from({ length: 37 }, (_, i) => [i * 5, 10]);
    expect(path(...arc)).toHaveLength(37);
    // An L of 400 positions, with one that sticks out: all that makes its shape is there.
    const steps = Array.from({ length: 400 }, (_, i) => (i === 50 ? xy(5, 51) : i <= 200 ? xy(0, i) : xy(i - 200, 200)));
    const bent = path(...steps);
    expect(bent).toEqual([[0, 0], [0, 49], [5, 51], [0, 51], [0, 200], [199, 200]]);
    // A curve is within a hair of what was written.
    const wave = path(...Array.from({ length: 500 }, (_, i) => xy(i / 10, 5 * Math.sin(i / 40))));
    expect(wave).toHaveLength(128);
    for (let i = 1; i < wave.length; i++) {
      const [[x1, y1], [x2, y2]] = [wave[i - 1], wave[i]];
      expect(Math.abs((y1 + y2) / 2 - 5 * Math.sin((x1 + x2) / 8))).toBeLessThan(0.1);
    }
    // Its turns stay, and of too many the largest.
    const turned = path(xy(0, 0), xy(0, 2), ['turn', 'right', 1], ...Array.from({ length: 300 }, (_, i) => xy(3 + i, 3 + (i % 7))));
    expect(turned.filter((p) => p.length > 2)).toEqual([[1, 3, 90]]);
    const zigzag = path(xy(0, -9), ...Array.from({ length: 100 }, (_, i) => [xy(i * 9, i % 2 ? 9 : 0), ['turn', 1]]).flat(), xy(900, 0));
    expect(zigzag.length).toBeLessThanOrEqual(128);
    expect(zigzag.filter((p) => p.length > 2).length).toBeGreaterThan(20);
  });

  test('eight long tracks take a third of what a frame may hold at most', () => {
    const tracks = Array.from({ length: 8 }, (_, k) => ['T' + k, Array.from({ length: 512 }, (_, i) => [i * 7 + k, 1 + i / 50 + k / 3])]);
    expect(JSON.stringify(item({ label: 'Long', tracks })).length).toBeLessThan(65_536 / 2.6);
  });

  test('a long track far from the center keeps its small turns', () => {
    const far = 900_000;
    const track = Array.from({ length: 70 }, (_, i) => [xy(far + i * 0.02, i % 2 ? 0.01 : 0), ['turn', 'right', 0.001]]).flat();
    const drawn = path(...track, xy(far + 2, 0));
    expect(drawn[0]).toEqual([far, 0]);
    expect(drawn.filter((p) => p.length > 2).length).toBeGreaterThan(20);
  });

  test('a spiral that is thinned does not cross itself', () => {
    // Ten times round: each time farther out, wherever one looks.
    const spiral = path(...Array.from({ length: 500 }, (_, i) => [i * 7, 1 + i / 50]));
    const out = spiral.slice(1).map((p, i) => {
      const [[x1, y1], [x2, y2]] = [spiral[i], p];
      const along = Math.min(1, Math.max(0, -(x1 * (x2 - x1) + y1 * (y2 - y1)) / Math.hypot(x2 - x1, y2 - y1) ** 2));
      return Math.hypot(x1 + along * (x2 - x1), y1 + along * (y2 - y1));
    });
    // A time round is 51 positions and one unit farther out, so its lines stay outside the time before.
    for (let i = 0; i < spiral.length - 1; i++) expect(out[i]).toBeGreaterThan(Math.hypot(...spiral[i].slice(0, 2)) - 0.9);
  });

  test('a circuit has round corners also where the corner it begins at has none, or a leg leads to it or from it', () => {
    const [a, b, c, d] = [xy(0, 0), xy(0, 2), xy(2, 2), xy(2, 0)];
    const t = ['turn', 'right', 0.3];
    const round = [[0, 1.7], [0.3, 2, 90], [1.7, 2], [2, 1.7, 90], [2, 0.3], [1.7, 0, 90], [0, 0]];
    expect(path(a, b, t, c, t, d, t, a)).toEqual([[0, 0], ...round]);
    expect(path(a, t, b, t, c, t, d, t, a, xy(-3, 0))).toEqual([[0, 0], ...round, [-3, 0]]);
    // No circle at the corner it comes in at, where the short way is the other one.
    expect(path(xy(-3, 0), a, t, b, t, c, t, d, t, a)).toEqual([[-3, 0], [0, 0], ...round]);
    expect(path(a, t, b, t, c, t, d, a)).toEqual([[0, 0.3], [0, 1.7], [0.3, 2, 90], [1.7, 2], [2, 1.7, 90], [2, 0], [0.3, 0], [0, 0.3, 90]]);
    // A racetrack, a turn back to a fix and an arc around a station are as they were.
    expect(path(a, xy(0, 4), ['turn', 'right', 1], xy(2, 4), d, ['turn', 'right', 1], a)).toEqual([[0, 0], [0, 4], [2, 4, 180], [2, 0], [0, 0, 180]]);
    const back = path(a, xy(0, 4), ['turn', 'right', 0.5], xy(1, 4), ['turn', 'right', 0.2], a);
    expect(back.slice(0, 3)).toEqual([[0, 0], [0, 4], [1, 4, 180]]);
    const arc = path([0, 5], ['turn', 'right', 5], [90, 5], ['turn', 'right', 5], [180, 5], [0, 5]);
    expect(arc).toEqual([[0, 5], [5, 0, 90], [0, -5, 90], [0, 5]]);
  });

  test('corners in one line, or that go straight back, are sharp ones', () => {
    const loop = (...spots: [number, number][]) => path(...spots.flatMap(([x, y]) => [xy(x, y), ['turn', 'right', 0.3]]), xy(...spots[0]));
    expect(loop([0, 0], [0, 1], [0, 2])).toEqual([[0, 0], [0, 1], [0, 2], [0, 0]]);
    expect(loop([0, 0], [0, 3], [0, 1], [2, 1])).toContainEqual([0, 3]);
    // Whatever is written, what the guest makes of it is what the host takes. Few places, so many lie in one line or come again.
    let state = 7;
    const roll = (n: number) => (state = (state * 48271) % 2147483647) % n;
    for (let k = 0; k < 3000; k++) {
      const track: unknown[] = [xy(roll(3), roll(3)), xy(3, roll(3))];
      for (let i = roll(9); i >= 0; i--) {
        if (roll(4)) track.push(['turn', ['left', 'right', ''][roll(3)], [0.1, 0.5, 1, 3][roll(4)]]);
        track.push(xy(roll(3), roll(3)));
      }
      if (roll(2)) track.push(track[0]);
      const points = path(...track);
      for (const p of points) expect(Math.abs(p[2] ?? 1), JSON.stringify(track)).toBeLessThanOrEqual(180);
    }
  });

  test('the side of a turn may be in the word for it, and its radius may have a unit', () => {
    const drawn = path([180, 3], [0, 0], ['turn', 'right', 1], xy(2, 0));
    for (const turn of [['right turn', 1], ['turn right', 1], ['right', 1], ['turn', 'right', '1 NM'], record({ turn: 'right', radius: '1NM' })])
      expect(path([180, 3], [0, 0], turn, xy(2, 0)), JSON.stringify(turn)).toEqual(drawn);
    expect(drawn[2]).toEqual([2, 0, 180]);
  });

  test('a hold is a racetrack from the fix round to the fix, with the arrow on the inbound leg', () => {
    const hold = (...written: unknown[]) =>
      near(item({ ...base, tracks: [['Hold', ['hold', 'ABC', ...written]]] }).tracks?.[0][1]);
    const r = Math.round((4 / Math.PI) * 2e6) / 1e6;
    expect(hold(90, 'right', 4)).toEqual([[0, 0], [0, -r, 180], [-4, -r], [-4, 0, 180], [0, 0]]);
    expect(hold(90, 'left', 4)).toEqual([[0, 0], [0, r, -180], [-4, r], [-4, 0, -180], [0, 0]]);
    // Right turns are the standard, and a radius can be given.
    expect(hold(90, 4)).toEqual(hold(90, 'right', 4));
    expect(hold(360, 'L', 6, 1)).toEqual([[0, 0], [-2, 0, -180], [-2, -6], [0, -6, -180], [0, 0]]);
    // Written as the track itself, with no label.
    expect(near(item({ ...base, tracks: [['hold', 'ABC', 90, 'right', 4]] }).tracks)).toEqual([
      ['', [[0, 0], [0, -r, 180], [-4, -r], [-4, 0, 180], [0, 0]], 'solid'],
    ]);
    expect(near(item({ ...base, tracks: [['In', [['hold', 'ABC', 90, 'right', 4]], 'dash']] }).tracks?.[0])).toEqual([
      'In', [[0, 0], [0, -r, 180], [-4, -r], [-4, 0, 180], [0, 0]], 'dash',
    ]);
  });

  test('an aircraft with no heading has that of the straight leg it is on', () => {
    const heading = (you: unknown[], positions: unknown[]) =>
      item({ label: 'On track', places: [abc, ['You', ...you, 'aircraft']], tracks: [['T', positions]] }).places?.[1][4];
    expect(heading([270, 2], [[270, 4], 'ABC'])).toBe(90);
    expect(heading([270, 4], [[270, 4], 'ABC'])).toBe(90);
    // Where a track ends, it has the heading it arrived with.
    expect(heading([0, 3], [[180, 4], 'ABC', [0, 3]])).toBe(0);
    // Beside the track it has none.
    expect(heading([0, 3], [[270, 4], 'ABC'])).toBeUndefined();
  });

  test('a ring says how far out it is, unless it has a label', () => {
    expect(item({ ...base, unit: 'NM', rings: [['ABC', 5], ['ABC', 7.4, 'Glide', 'green'], [10], 2.5] }).rings).toEqual([
      [0, 0, 5, '5 NM'],
      [0, 0, 7.4, 'Glide', 'good'],
      [0, 0, 10, '10 NM'],
      [0, 0, 2.5, '2.5 NM'],
    ]);
    expect(item({ ...base, rings: ['ABC', 5] }).rings).toEqual([[0, 0, 5, '5']]);
    expect(item({ ...base, rings: [['ABC', '5', '10']] }).rings).toEqual([[0, 0, 5, '10']]);
    expect(
      item({
        ...base,
        rings: [record({ around: 'ABC', radius: 3, label: 'Protected', color: 'warning' }), [[90, 4], 1, 'Edge', 'amber']],
      }).rings
    ).toEqual([
      [0, 0, 3, 'Protected', 'warn'],
      [4, 0, 1, 'Edge', 'warn'],
    ]);
  });

  test('an arc takes the short way round, and a sector goes clockwise', () => {
    const arcs = (...written: number[][]) => item({ ...base, arcs: written.map((a) => ['ABC', 12, ...a]) }).arcs?.map((a) => a.slice(3, 5));
    expect(arcs([270, 180], [180, 270], [350, 10], [10, 350], [0, 360], [90, 270])).toEqual([
      [270, 180], [180, 270], [350, 370], [10, -10], [0, 360], [90, 270],
    ]);
    const sectors = (...written: number[][]) =>
      item({ ...base, sectors: written.map((a) => ['ABC', 4, ...a]) }).sectors?.map((a) => a.slice(3, 5));
    expect(sectors([200, 270], [270, 20], [20, 200], [0, 360], [350, 10])).toEqual([
      [200, 270], [270, 380], [20, 200], [0, 360], [350, 370],
    ]);
    expect(item({ ...base, arcs: ['ABC', 12, 270, 180, '12 DME arc', 'blue'] }).arcs).toEqual([
      [0, 0, 12, 270, 180, '12 DME arc', 'info'],
    ]);
    expect(
      item({ ...base, sectors: [record({ at: 'ABC', radius: 4, from: 20, to: 200, label: 'Direct', tone: 'good' })] }).sectors
    ).toEqual([[0, 0, 4, 20, 200, 'Direct', 'good']]);
  });

  test('a ray says its bearing, and reaches as far as the rest of the map', () => {
    expect(item({ ...base, rays: [['ABC', 183, 14, 'R-183 lead'], ['ABC', 60, 20], ['ABC', '090', 5, 'muted']] }).rays).toEqual([
      [0, 0, 183, 14, 'R-183 lead'],
      [0, 0, 60, 20, '060°'],
      [0, 0, 90, 5, '090°', 'muted'],
    ]);
    expect(item({ label: 'Reach', places: [abc, ['Far', 90, 10]], rays: [['ABC', 360]] }).rays).toEqual([[0, 0, 0, 10, '360°']]);
    expect(item({ label: 'Alone', rays: [[45]] }).rays).toEqual([[0, 0, 45, 5, '045°']]);
    expect(item({ label: 'Span', span: 30, rays: [record({ bearing: 45, label: 'Course' })] }).rays).toEqual([
      [0, 0, 45, 15, 'Course'],
    ]);
  });

  test('a runway has its heading and its number from each other, and makes its airport', () => {
    expect(item({ label: 'Runway', runways: [['KXYZ', 270, 0.9, '27']] })).toEqual({
      label: 'Runway',
      places: [['KXYZ', 0, 0, 'airport']],
      runways: [[0, 0, 270, 0.9, '27']],
    });
    const runway = (...written: unknown[]) => item({ label: 'Runway', runway: ['KXYZ', ...written] }).runways?.[0].slice(2);
    expect(runway(268)).toEqual([268, 0, '27']);
    expect(runway(92, 1.2)).toEqual([92, 1.2, '09']);
    expect(runway('09L')).toEqual([90, 0, '09L']);
    // A number stays as it is written, with or without its zero.
    expect(runway('RWY 9')).toEqual([90, 0, '9']);
    // Beside a number, a figure that points elsewhere is the length.
    expect(runway('runway 27r', 0.5)).toEqual([270, 0.5, '27R']);
    expect(runway('27', 268, 0.9)).toEqual([268, 0.9, '27']);
    expect(runway(0.9, '27')).toEqual([270, 0.9, '27']);
    expect(runway(271, 1, 27)).toEqual([271, 1, '27']);
    expect(runway(360)).toEqual([0, 0, '36']);
    expect(runway(4)).toEqual([4, 0, '36']);
    // At a place that is there already, and at the center without a name.
    expect(item({ label: 'There', places: [['KXYZ', 90, 5]], runways: [['KXYZ', 130]] })).toEqual({
      label: 'There',
      places: [['KXYZ', 5, 0, 'airport']],
      runways: [[5, 0, 130, 0, '13']],
    });
    expect(item({ label: 'Bare', runways: [[270, 1]] }).runways).toEqual([[0, 0, 270, 1, '27']]);
    expect(
      item({ label: 'Record', runways: [record({ airport: 'KXYZ', heading: 130, length: 1, number: '13C' })] }).runways
    ).toEqual([[0, 0, 130, 1, '13C']]);
    // The airport of a runway can be named by everything else.
    expect(item({ label: 'Named', runways: [['KXYZ', 270, 1]], rings: [['KXYZ', 3]], tracks: [['Final', [[90, 3], 'KXYZ']]] }).rings).toEqual([
      [0, 0, 3, '3'],
    ]);
  });

  test('the wind is a list, a record, or what a station reports', () => {
    const wind = (written: unknown) => item({ ...base, wind: written }).wind;
    expect(wind([310, 15])).toEqual([310, 15, 'kt']);
    expect(wind([360, 10, 'mph'])).toEqual([0, 10, 'mph']);
    expect(wind(record({ from: 180, speed: 20 }))).toEqual([180, 20, 'kt']);
    expect(wind(record({ direction: '270', kt: 8, unit: 'm/s' }))).toEqual([270, 8, 'm/s']);
    expect(wind('31015KT')).toEqual([310, 15, 'kt']);
    expect(wind('31015G25KT')).toEqual([310, 15, 'kt']);
    expect(wind('30008MPS')).toEqual([300, 8, 'm/s']);
    expect(wind([300, 8, 'MPS'])).toEqual([300, 8, 'm/s']);
    expect(wind('calm')).toEqual([0, 0, 'kt']);
    expect(wind('00000KT')).toEqual([0, 0, 'kt']);
    expect(wind('310 at 15')).toEqual([310, 15, 'kt']);
    expect(wind('090° at 7.5 mph')).toEqual([90, 7.5, 'mph']);
    expect(wind('090 at 7 beaufort')).toEqual([90, 7, 'beaufort']);
    // What says nothing is left out, and the map is drawn without it.
    for (const none of ['none', [310], [310, -5], [310, 1000], record({ speed: 5 }), 310, true]) expect(wind(none)).toBeUndefined();
  });

  test('a wind that a bearing and a speed do not say in full is said in words', () => {
    const wind = (written: unknown) => {
      const { wind, windNote } = item({ ...base, wind: written });
      return [wind, windNote];
    };
    // One with no direction has no arrow.
    for (const written of ['VRB03KT', 'variable at 3 kt', ['VRB', 3], record({ from: 'variable', speed: 3 })])
      expect(wind(written), JSON.stringify(written)).toEqual([undefined, 'Wind variable at 3 kt']);
    expect(wind('VRB02MPS')).toEqual([undefined, 'Wind variable at 2 m/s']);
    expect(wind('24015KT 210V270')).toEqual([[240, 15, 'kt'], 'Wind 240° at 15 kt, varying 210° to 270°']);
    expect(wind('24015G22KT 330V030')).toEqual([[240, 15, 'kt'], 'Wind 240° at 15, gusts 22 kt, varying 330° to 030°']);
    expect(wind([300, 15, 25])).toEqual([[300, 15, 'kt'], 'Wind 300° at 15, gusts 25 kt']);
    expect(wind('31015KT')).toEqual([[310, 15, 'kt'], undefined]);
    expect(wind('light and variable')).toEqual([undefined, 'Wind light and variable']);
    expect(wind(['24015KT', '210V270'])).toEqual(wind('24015KT 210V270'));
    // What gives no bearing and no speed that can be read stays as it is written.
    expect(wind('strong and gusty')).toEqual([undefined, 'Wind strong and gusty']);
    expect(wind('240P49KT')).toEqual([undefined, 'Wind 240P49KT']);
    expect(wind('210V270')).toEqual([undefined, 'Wind 210V270']);
  });

  test('a wind is read in the words that people use', () => {
    const wind = (written: unknown) => item({ ...base, wind: written }).wind;
    for (const written of ['from 240 at 15 kt', 'Wind 240 at 15', '240 degrees at 15 knots', '15 kt from 240', [240, '15 kt'], ['240', '15KT'], '24015', 'KSFO 301756Z 24015KT 10SM FEW020', '24015KT 9999'])
      expect(wind(written), JSON.stringify(written)).toEqual([240, 15, 'kt']);
    for (const written of ['NW 15 kt', 'from the northwest at 15 kt', 'north-west at 15', ['NW', 15]]) expect(wind(written), JSON.stringify(written)).toEqual([315, 15, 'kt']);
  });

  test('span and center say what part is seen', () => {
    expect(item({ ...base, span: 40, center: [90, 5] })).toEqual({ ...item(base), span: 40, center: [5, 0] });
    expect(item({ ...base, across: '25', centre: 'ABC' })).toEqual({ ...item(base), span: 25, center: [0, 0] });
    expect(item({ ...base, width: 0, middle: xy(1, 2) })).toEqual({ ...item(base), center: [1, 2] });
    expect(item({ ...base, extent: 'wide' })).toEqual(item(base));
  });

  test('the other names people use for the props are read, and none is left over', () => {
    expect(
      item({
        title: 'Habits',
        units: 'NM',
        waypoints: [abc, ['You', 180, 2, 'plane']],
        routes: [['Leg', ['ABC', 'You']]],
        circles: [['ABC', 5]],
        radials: [['ABC', 90, 3]],
        wedges: [['ABC', 4, 0, 90, 'NE']],
        runway: ['ABC', 270],
      })
    ).toEqual({
      label: 'Habits',
      unit: 'NM',
      places: [['ABC', 0, 0, 'vor'], ['You', 0, -2, 'aircraft', 180]],
      tracks: [['Leg', [[0, 0], [0, -2]], 'solid']],
      rings: [[0, 0, 5, '5 NM']],
      rays: [[0, 0, 90, 3, '090°']],
      sectors: [[0, 0, 4, 0, 90, 'NE']],
      runways: [[0, 0, 270, 0, '27']],
    });
    for (const [habit, name] of [
      ['name', 'label'], ['caption', 'label'], ['points', 'places'], ['fixes', 'places'], ['airports', 'places'],
      ['markers', 'places'], ['paths', 'tracks'], ['legs', 'tracks'], ['lines', 'tracks'], ['bearings', 'rays'],
      ['areas', 'sectors'],
    ]) {
      const full: Props = {
        label: 'Habits',
        places: [abc, ['XYZ', 90, 30]],
        tracks: [['Leg', ['ABC', 'XYZ']]],
        rays: [['ABC', 90, 3]],
        sectors: [['ABC', 4, 0, 90, 'NE']],
      };
      const { [name]: value, ...others } = full;
      expect(item({ ...others, [habit]: value }), habit).toEqual(item(full));
    }
    // The first name is ours: it wins over a habit beside it.
    expect(item({ label: 'Ours', title: 'Theirs', places: [abc], points: [['Other']] })).toEqual(item({ label: 'Ours', places: [abc] }));
    // Every name the tag takes is one the guest reads.
    for (const name of mapAttributes)
      expect(mapGuest.includes(`"${name}"`) || (name.startsWith('on') && mapGuest.includes('.' + name)), name).toBe(true);
    expect(new Set(mapAttributes).size).toBe(mapAttributes.length);
  });

  test('long words are cut to what an item holds', () => {
    const made = item({
      label: 'L'.repeat(200),
      unit: 'nautical miles and more',
      places: [['N'.repeat(80), 0, 5]],
      tracks: [['T'.repeat(100), [[0, 1], [0, 2]]]],
      wind: [10, 5, 'kilometers per hour'],
    });
    expect(made.label).toHaveLength(120);
    expect(made.unit).toBe('nautical miles…');
    expect(made.places?.[0][0]).toHaveLength(60);
    expect(made.tracks?.[0][0]).toHaveLength(80);
    for (const cut of [made.label, made.places?.[0][0], made.tracks?.[0][0]]) expect(cut).toMatch(/…$/);
    expect(made.wind?.[2]).toBe('kilometers…');
  });
});

describe('an aircraft that a reader moves', () => {
  const props = { label: 'Where are you?', unit: 'NM', places: [abc, ['You', 250, 8, 'aircraft', 70]] };

  test('with a handler the aircraft can be moved, in steps that read well', () => {
    const onMove = vi.fn(() => 'done');
    const { item: made, act } = run({ ...props, onMove });
    expect(made.move).toBe(1);
    expect(made.drag).toBe(true);
    expect(made.step).toBe(0.1);
    // The host sends the bearing and the range in steps as one number.
    expect(act?.(1, 250 + mapBase * 80)).toBe('done');
    expect(onMove).toHaveBeenLastCalledWith(250, 8);
    act?.(1, 0);
    expect(onMove).toHaveBeenLastCalledWith(0, 0);
    act?.(359 + mapBase * 3);
    expect(onMove).toHaveBeenLastCalledWith(359, 0.3);
    act?.(1, 12 + mapBase * mapSteps);
    expect(onMove).toHaveBeenLastCalledWith(12, 999.9);
    expect(onMove).toHaveBeenCalledTimes(4);
    act?.(1, -1);
    act?.(1, Number.NaN);
    // No bearing is a full turn or more.
    act?.(1, 360 + mapBase * 3);
    expect(onMove).toHaveBeenCalledTimes(4);
  });

  test('without a handler nothing moves, whatever else is written', () => {
    const { item: made, act } = run({ ...props, move: 'You', step: 1 });
    expect(act).toBeUndefined();
    expect(made.move).toBeUndefined();
    expect(made.drag).toBeUndefined();
    expect(made.step).toBeUndefined();
  });

  test('the step is the one given, or a hundredth of the way across', () => {
    const step = (more: Props) => run({ ...props, onMove: fn, ...more }).item.step;
    expect(step({ step: 0.5 })).toBe(0.5);
    expect(step({ step: '2' })).toBe(2);
    expect(step({ span: 40 })).toBe(0.2);
    expect(step({ span: 1000 })).toBe(10);
    expect(step({ rings: [['ABC', 100]] })).toBe(2);
    // No step is so small that the range would not fit in what a move carries.
    const small = step({ step: 1e-9 }) ?? 0;
    expect(small).toBeGreaterThan(0.001);
    expect(8 / small).toBeLessThanOrEqual(mapSteps);
    // It is worked out from what stays where it is, so that it is the same
    // step wherever the aircraft goes: what the page sent before a frame
    // means the same after it.
    const moved = (bearing: number, range: number, more: Props = {}) =>
      run({ ...props, places: [abc, ['Far', 90, 40], ['You', bearing, range, 'aircraft']], onMove: fn, ...more }).item.step;
    expect([moved(250, 8), moved(250, 0.3), moved(10, 200), moved(90, 40)]).toEqual([0.2, 0.2, 0.2, 0.2]);
    // One place alone has no size: ten units are across.
    expect(run({ label: 'Alone', places: [['You', 0, 0, 'aircraft']], onMove: fn }).item.step).toBe(0.1);
  });

  test('a handler that is no function is refused in words', () => {
    expect(refused({ ...props, onMove: 5 })).toBe(
      'map onMove: expected a function, such as onMove={(bearing, range) => setAt([bearing, range])}'
    );
    expect(run({ ...props, onMove: null }).act).toBeUndefined();
  });

  test('move names the place, and the first aircraft is the one without it', () => {
    const places = [abc, ['Other', 90, 5, 'aircraft'], ['You', 250, 8, 'aircraft']];
    expect(run({ label: 'Two', places, onMove: fn }).item.move).toBe(1);
    expect(run({ label: 'Two', places, onMove: fn, move: 'You' }).item.move).toBe(2);
    expect(run({ label: 'Two', places, onMove: fn, mark: 'abc' }).item.move).toBe(0);
    expect(run({ label: 'Two', places, onMove: fn, movable: true }).item.move).toBe(1);
  });

  test('the handler is heard under the names people use, and as the runtime hands it over', () => {
    for (const name of ['onMove', 'onDrag', 'onChange']) {
      const heard = vi.fn();
      const { act } = run({ ...props, [name]: heard });
      act?.(1, 90 + mapBase * 10);
      expect(heard, name).toHaveBeenCalledExactlyOnceWith(90, 1);
    }
    // A prop the runtime does not know as a handler stays among the props.
    const left = vi.fn();
    const { rest, handler } = made({ ...props, onMove: left }, {});
    expect(rest).not.toHaveProperty('onMove');
    (handler as Act)(1, 180 + mapBase * 20);
    expect(left).toHaveBeenCalledExactlyOnceWith(180, 2);
    // And one handler alone is the one.
    const alone = vi.fn();
    run(props, alone).act?.(1, 45);
    expect(alone).toHaveBeenCalledExactlyOnceWith(45, 0);
  });
});

describe('what cannot be drawn truthfully is refused', () => {
  const places = [abc, ['XYZ', 90, 30, 'vor']];

  test('a map needs something to draw, and without a label it says what it is', () => {
    expect(run({ places }).item.label).toBe('Map');
    expect(run({ label: '  ', places }).item.label).toBe('Map');
    expect(refused({ label: 'Empty' })).toBe(
      'map: there is nothing to draw. Give places, tracks, rings, arcs, rays, sectors or runways'
    );
    expect(refused({ label: 'Empty', wind: [310, 15], span: 10 })).toBe(
      'map: there is nothing to draw. Give places, tracks, rings, arcs, rays, sectors or runways'
    );
  });

  test('there is a most of everything', () => {
    const many = (count: number, one: (i: number) => unknown) => Array.from({ length: count }, (_, i) => one(i));
    expect(refused({ label: 'Many', places: many(17, (i) => ['P' + i, i, 5]) })).toBe('map: at most 16 places');
    expect(refused({ ...base, tracks: many(9, (i) => ['T' + i, [[0, 1], [i, 2]]]) })).toBe('map: at most 8 tracks');
    expect(refused({ ...base, rings: many(9, (i) => ['ABC', i + 1]) })).toBe('map: at most 8 rings');
    expect(refused({ ...base, arcs: many(9, (i) => ['ABC', i + 1, 0, 90]) })).toBe('map: at most 8 arcs');
    expect(refused({ ...base, rays: many(9, (i) => ['ABC', i * 10, 5]) })).toBe('map: at most 8 rays');
    expect(refused({ ...base, sectors: many(9, (i) => ['ABC', i + 1, 0, 90]) })).toBe('map: at most 8 sectors');
    expect(refused({ ...base, runways: many(9, (i) => ['ABC', i * 10 + 10]) })).toBe('map: at most 8 runways');
    expect(item({ label: 'Many', places: many(16, (i) => ['P' + i, i, 5]) }).places).toHaveLength(16);
    // The airport of a runway is a place too.
    expect(refused({ label: 'Many', places: many(16, (i) => ['P' + i, i, 5]), runways: [['KXYZ', 270]] })).toBe(
      'map: at most 16 places'
    );
  });

  test('a list is a list, and a place has a name', () => {
    expect(refused({ label: 'A', places: 5 })).toBe('map places: expected a list');
    expect(refused({ ...base, tracks: 'ABC' })).toBe('map tracks: expected a list');
    expect(refused({ ...base, rings: true })).toBe('map rings: expected a list');
    expect(refused({ label: 'A', places: [[null, 0, 5]] })).toBe('map places: a place is [name, bearing, range, kind?, heading?]');
    expect(refused({ label: 'A', places: [abc, ['', 0, 5]] })).toBe('map places: a place is [name, bearing, range, kind?, heading?]');
  });

  test('a position says where, from the center or a named place', () => {
    const how =
      'a position is [bearing, range] from the center, the name of a place, or [name, bearing, range] from that place';
    const flat = 'never latitude and longitude. Give bearing and range from a named place';
    expect(refused({ ...base, rings: [['KXYZ', 5]] })).toBe(`map rings: "KXYZ" is not one of places: ${how}`);
    expect(refused({ ...base, tracks: [['T', ['ABC', 'Nowhere']]] })).toBe(`map tracks: "Nowhere" is not one of places: ${how}`);
    expect(refused({ ...base, tracks: [['T', ['ABC', [5]]]] })).toBe(`map tracks: ${how}`);
    expect(refused({ ...base, tracks: [['T', ['ABC', true]]] })).toBe(`map tracks: ${how}`);
    expect(refused({ ...base, center: 'Nowhere' })).toBe(`map center: "Nowhere" is not one of places: ${how}`);
    expect(refused({ label: 'A', places: [record({ name: 'KSFO', lat: 37.62, lon: -122.38 })] })).toBe(`map places: ${flat}`);
    expect(refused({ ...base, rings: [[record({ latitude: 37.62, longitude: -122.38 }), 5]] })).toBe(`map rings: ${flat}`);
    expect(refused({ label: 'A', places: [['P', 90, -5]] })).toBe(
      `map places: a range cannot be below zero. A position is [bearing, range]: ${flat}`
    );
    expect(refused({ label: 'A', places: [['P', 90, 2e6]] })).toBe(
      'map places: a position is too far from the center. Use a larger unit'
    );
    expect(refused({ label: 'A', places: [['A', 'B', 0, 1], ['B', 'A', 0, 1]] })).toBe(
      'map places: places are given from each other in a circle. Give one of them from the center'
    );
  });

  test('a track has positions, and a turn or a hold all it needs', () => {
    const turn = 'a turn is ["turn", "left" or "right", radius], between two positions';
    const track = (...positions: unknown[]) => refused({ ...base, tracks: [['T', positions]] });
    expect(refused({ ...base, tracks: [['T']] })).toBe('map tracks: a track is [label, positions, style?]');
    expect(refused({ ...base, tracks: [['T', 'ABC']] })).toBe('map tracks: a track is [label, positions, style?]');
    expect(refused({ ...base, tracks: ['hold', 'ABC', 90, 'right', 4] })).toBe('map tracks: a track is [label, positions, style?]');
    expect(track(['turn', 'left', 1])).toBe('map tracks: "T" needs two positions or more');
    expect(track('ABC', [0, 5], ['turn', 'left', -1], [90, 5])).toBe(`map tracks: ${turn}`);
    expect(track('ABC', [0, 5], ['turn', 'left', 1], ['turn', 'right', 1], [90, 5])).toBe(
      'map tracks: two turns in "T" follow each other. Write the position between them, where the first one ends'
    );
    const hold = 'map tracks: a hold is ["hold", fix, inboundCourse, "left" or "right", legLength]';
    expect(track('hold', 'ABC', 'right')).toBe(hold);
    expect(track('hold', 'ABC', 90, 'right')).toBe(hold);
    expect(track('hold', 'Nowhere', 90, 'right', 4)).toMatch(/^map tracks: "Nowhere" is not one of places: /);
  });

  test('what a control takes to nothing is not there, and the rest of the map is', () => {
    const { places } = item(base);
    for (const [prop, shapes] of Object.entries({
      tracks: [
        ['T', ['ABC']], ['T', []], ['T', ['ABC', 'abc', [0, 0]]], ['T', ['ABC', ['turn', 'left', 1], 'ABC']],
        ['T', ['hold', 'ABC', 90, 'right', 0]],
      ],
      rings: [['ABC', 0], ['ABC', 0, 'Range']],
      arcs: [['ABC', 0, 180, 270], ['ABC', 12, 90, 90]],
      sectors: [['ABC', 0, 180, 270], ['ABC', 4, 90, 90]],
    })) {
      const made = item({ ...base, [prop]: shapes });
      expect(made, prop).not.toHaveProperty(prop);
      expect(made.places, prop).toEqual(places);
    }
    // Less than nothing is a mistake where the answer begins.
    expect(refused({ ...base, rings: [['ABC', -2]] })).toBe('map rings: a ring is [place, radius, label?]');
    // One of two goes, and the other stays.
    expect(item({ ...base, rings: [['ABC', 0], ['ABC', 5]] }).rings).toHaveLength(1);
  });

  test('a ring, an arc, a sector, a ray and a runway each have their numbers', () => {
    expect(refused({ ...base, rings: [['ABC']] })).toBe('map rings: a ring is [place, radius, label?]');
    expect(refused({ ...base, rings: [[null, 5]] })).toBe('map rings: a ring is [place, radius, label?]');
    expect(refused({ ...base, rings: ['ABC'] })).toBe('map rings: a ring is [place, radius, label?]');
    expect(refused({ ...base, rings: [['ABC', 2e6]] })).toBe('map rings: a length is too large. Use a larger unit');
    const arc = 'map arcs: an arc is [place, radius, fromBearing, toBearing, label?]';
    expect(refused({ ...base, arcs: [['ABC', 12, 180]] })).toBe(arc);
    const sector = 'map sectors: a sector is [place, radius, fromBearing, toBearing, label?], clockwise';
    expect(refused({ ...base, sectors: [['ABC', 4]] })).toBe(sector);
    expect(refused({ ...base, rays: [['ABC']] })).toBe('map rays: a ray is [place, bearing, length, label?]');
    expect(refused({ ...base, rays: [['ABC', 'R-183']] })).toBe('map rays: a ray is [place, bearing, length, label?]');
    expect(refused({ ...base, rays: [['ABC', 90, 2e6]] })).toBe('map rays: a length is too large. Use a larger unit');
    const runway = 'map runways: a runway is [place, heading, length?, number?]';
    expect(refused({ ...base, runways: [['ABC']] })).toBe(runway);
    expect(refused({ ...base, runways: ['ABC'] })).toBe(runway);
    expect(refused({ ...base, runways: 'ABC' })).toBe('map runways: expected a list');
    expect(refused({ ...base, runways: [['ABC', 'grass']] })).toBe(runway);
    expect(refused({ ...base, runways: [['KXYZ', 270]] })).toBe(
      'map runways: "KXYZ" is not one of places, and "ABC" is at the center already. Add ["KXYZ", bearing, range] to places'
    );
    expect(refused({ ...base, span: 2e6 })).toBe('map span: a length is too large. Use a larger unit');
  });

  test('a handler needs an aircraft to move, or a place that is named', () => {
    expect(refused({ label: 'A', places, onMove: fn })).toBe(
      'map onMove: there is no aircraft in places to move. Add ["You", bearing, range, "aircraft"], or name a place with move'
    );
    expect(refused({ label: 'A', places, onMove: fn, move: 'You' })).toBe('map move: "You" is not one of places');
    expect(refused({ label: 'A', rings: [5], onMove: fn })).toMatch(/^map onMove: there is no aircraft in places to move/);
  });
});

describe('what the host accepts as a map', () => {
  const good: MapItem = {
    label: 'Holding at ABC',
    unit: 'NM',
    span: 30,
    center: [0, 0],
    places: [['ABC', 0, 0, 'vor'], ['You', -7.5, -2.7, 'aircraft', 70]],
    tracks: [['Inbound 090', [[-4, 0], [0, 0]], 'solid'], ['Entry', [[0, 0], [1, 1, 90], [3, 1]], 'dash', 'info']],
    rings: [[0, 0, 5, '5 NM']],
    arcs: [[0, 0, 12, 180, 270, '12 DME arc']],
    rays: [[0, 0, 183, 14, 'R-183 lead', 'muted']],
    sectors: [[0, 0, 4, 270, 380, 'Parallel', 'warn']],
    runways: [[0, 0, 270, 0.9, '27'], [5, 5, 130, 0, '13L']],
    wind: [310, 15, 'kt'],
    move: 1,
    drag: true,
    step: 0.2,
  };
  const ok = (p: unknown) => shape.safeParse(p).success;

  test('an item of the guest passes, whole or with one thing in it', () => {
    expect(ok(good)).toBe(true);
    // A color of its own, written out in full, and a runway number without its zero.
    expect(ok({ ...good, tracks: [['T', [[0, 0], [1, 1]], 'solid', '#ff0000']], runways: [[0, 0, 90, 1, '9']] })).toBe(true);
    expect(checkMap(good)).toBeUndefined();
    for (const one of [
      { places: good.places },
      { tracks: good.tracks },
      { rings: good.rings },
      { arcs: good.arcs },
      { rays: good.rays },
      { sectors: good.sectors },
      { runways: good.runways },
    ]) {
      expect(ok({ label: 'One', ...one })).toBe(true);
      expect(checkMap({ label: 'One', ...one })).toBeUndefined();
    }
  });

  test.each([
    ['a field it does not know', { ...good, html: '<b>x</b>' }],
    ['no label', { ...good, label: ' ' }],
    ['a label too long', { ...good, label: 'L'.repeat(121) }],
    ['a unit too long', { ...good, unit: 'u'.repeat(17) }],
    ['a span of nothing', { ...good, span: 0 }],
    ['a span that is no number', { ...good, span: Number.POSITIVE_INFINITY }],
    ['a center of three', { ...good, center: [0, 0, 0] }],
    ['no places in the list', { ...good, places: [] }],
    ['17 places', { ...good, places: Array.from({ length: 17 }, (_, i) => ['P' + i, i, 0, 'fix']) }],
    ['a kind it does not know', { ...good, places: [['ABC', 0, 0, 'castle']] }],
    ['a place without a kind', { ...good, places: [['ABC', 0, 0]] }],
    ['a place too far away', { ...good, places: [['ABC', 5e6, 0, 'vor']] }],
    ['a place nowhere', { ...good, places: [['ABC', Number.NaN, 0, 'vor']] }],
    ['a heading of a full turn', { ...good, places: [['You', 0, 0, 'aircraft', 360]] }],
    ['a name that is markup too long to be a name', { ...good, places: [['<'.repeat(61), 0, 0, 'vor']] }],
    ['a track of one position', { ...good, tracks: [['T', [[0, 0]], 'solid']] }],
    ['a track of 129 positions', { ...good, tracks: [['T', Array.from({ length: 129 }, (_, i) => [i, 0]), 'solid']] }],
    ['a track without a style', { ...good, tracks: [['T', [[0, 0], [1, 1]]]] }],
    ['a style it does not know', { ...good, tracks: [['T', [[0, 0], [1, 1]], 'wavy']] }],
    ['a turn of a full turn', { ...good, tracks: [['T', [[0, 0], [1, 1, 360]], 'solid']] }],
    ['a color in a short form', { ...good, tracks: [['T', [[0, 0], [1, 1]], 'solid', '#f00']] }],
    ['a style string as paint', { ...good, rings: [[0, 0, 5, 'x', 'red; background: url(x)']] }],
    ['9 rings', { ...good, rings: Array.from({ length: 9 }, (_, i) => [0, 0, i + 1, '']) }],
    ['a ring of no size', { ...good, rings: [[0, 0, 0, '']] }],
    ['a ring without a label field', { ...good, rings: [[0, 0, 5]] }],
    ['an arc from a bearing past the turn', { ...good, arcs: [[0, 0, 5, 360, 370, '']] }],
    ['an arc to far past the turn', { ...good, arcs: [[0, 0, 5, 10, 720, '']] }],
    ['a ray of no length', { ...good, rays: [[0, 0, 90, 0, '']] }],
    ['a ray with a label too long', { ...good, rays: [[0, 0, 90, 5, 'x'.repeat(81)]] }],
    ['a runway 37', { ...good, runways: [[0, 0, 10, 1, '37']] }],
    ['a runway 00', { ...good, runways: [[0, 0, 90, 1, '00']] }],
    ['a runway of a length below zero', { ...good, runways: [[0, 0, 90, -1, '09']] }],
    ['a wind from 360', { ...good, wind: [360, 5, 'kt'] }],
    ['a wind without a unit', { ...good, wind: [310, 15] }],
    ['a wind of a thousand', { ...good, wind: [310, 1000, 'kt'] }],
    ['a move that is no place number', { ...good, move: 16 }],
    ['half a move', { ...good, move: 0.5 }],
    ['a step of nothing', { ...good, step: 0 }],
    ['a function', { ...good, onMove: () => undefined }],
  ])('it has no place for %s', (_, p) => {
    expect(ok(p)).toBe(false);
  });

  test('what its fields cannot say alone is checked after them', () => {
    expect(checkMap({ label: 'Empty' })).toBe('map: there is nothing to draw');
    expect(checkMap({ label: 'Empty', wind: [310, 15, 'kt'], span: 10 })).toBe('map: there is nothing to draw');
    expect(checkMap({ label: 'T', tracks: [['T', [[0, 0, 90], [1, 1]], 'solid']] })).toBe(
      'map: a track starts at a position, not in a turn'
    );
    expect(checkMap({ label: 'T', tracks: [['T', [[0, 0], [1, 1, 0]], 'solid']] })).toBe(
      'map: a turn in a track must turn, and end somewhere else than it starts'
    );
    expect(checkMap({ label: 'T', tracks: [['T', [[0, 0], [1, 1], [1, 1, 90]], 'solid']] })).toBe(
      'map: a turn in a track must turn, and end somewhere else than it starts'
    );
    const arc = 'map: an arc runs from one bearing to another, a full turn at most';
    expect(checkMap({ label: 'A', arcs: [[0, 0, 5, 90, 90, '']] })).toBe(arc);
    expect(checkMap({ label: 'A', arcs: [[0, 0, 5, 90, 451, '']] })).toBe(arc);
    expect(checkMap({ label: 'A', sectors: [[0, 0, 5, 300, -100, '']] })).toBe(arc);
    expect(checkMap({ label: 'A', sectors: [[0, 0, 5, 0, 360, '']] })).toBeUndefined();
    const move = 'map: a place to move needs its place and its step';
    expect(checkMap({ ...good, step: undefined })).toBe(move);
    expect(checkMap({ ...good, move: undefined })).toBe(move);
    expect(checkMap({ ...good, move: 2 })).toBe(move);
    expect(checkMap({ ...good, drag: undefined })).toBe(move);
    expect(checkMap({ ...good, move: undefined, step: undefined })).toBe(move);
    expect(checkMap({ ...good, move: undefined, step: undefined, drag: undefined })).toBeUndefined();
  });

  test('a move is a bearing in whole degrees and a range in steps, as one number', () => {
    expect(acceptsMapMove(good, 0)).toBe(true);
    expect(acceptsMapMove(good, 250 + mapBase * 40)).toBe(true);
    expect(acceptsMapMove(good, 359 + mapBase * mapSteps)).toBe(true);
    expect(acceptsMapMove(good, mapBase * (mapSteps + 1))).toBe(false);
    expect(acceptsMapMove(good, 360 + mapBase * 40)).toBe(false);
    expect(acceptsMapMove({ ...good, disabled: true }, 250)).toBe(false);
    expect(acceptsMapMove(good, -1)).toBe(false);
    expect(acceptsMapMove(good, 1.5)).toBe(false);
    expect(acceptsMapMove(good, Number.NaN)).toBe(false);
    expect(acceptsMapMove({ ...good, move: undefined, step: undefined, drag: undefined }, 5)).toBe(false);
    // It fits in what a chart code carries.
    expect(359 + mapBase * mapSteps).toBeLessThan(1e8);
  });
});

describe('in the engine that runs an answer', () => {
  const helpers = `
    const read=v=>v;
    const word=v=>{
      if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")throw Error("Expected text");
      return String(v);
    };
    const color=v=>{
      if(typeof v!=="string"||!/^#[0-9a-f]+$/i.test(read(v)))return v;
      const hex=v.toLowerCase();
      return hex.length===4||hex.length===5?"#"+hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3]:hex.length===9?hex.slice(0,7):hex;
    };
    const guest=${mapGuest};`;
  const props = {
    title: 'Left traffic, runway 27',
    units: 'NM',
    runway: ['KXYZ', 270, 0.9, '27'],
    waypoints: [
      ['You', 0.2, -0.8, 'xy', 'plane'],
      { $name: 'VOR', $radial: 40, $dme: 6, $kind: 'navaid' },
      ['Tower', 'VOR', 180, 2, 'obstacle'],
    ],
    routes: [
      ['Left traffic', [[0.45, 0, 'xy'], [-1.1, 0, 'xy'], ['turn', 'left', 0.2], [-1.3, -0.6, 'xy'], ['turn', 0.2], [1.1, -0.8, 'xy']]],
      ['Hold', ['hold', 'VOR', 90, 'right', 4], 'planned', 'blue'],
      { $label: 'Was', $points: ['You', 'KXYZ'], $style: 'faint' },
    ],
    circles: [['KXYZ', 2.8, 'Protected', 'warning'], 5],
    arcs: [['VOR', 12, 350, 10, 'Arc']],
    radials: [['VOR', 183, 'R-183 lead'], ['KXYZ', '090']],
    wedges: [['VOR', 4, 270, 20, 'Parallel', 'amber']],
    wind: '30012KT',
    across: 30,
    centre: 'KXYZ',
    step: 0.25,
  };

  test('the guest code is one function, and gives what it gives here', async () => {
    const engine = await newQuickJSWASMModuleFromVariant(variant);
    const there = engine.evalCode(
      '(()=>{' +
        helpers +
        'const rest=' +
        JSON.stringify(props) +
        ';const heard=[];' +
        'const act=guest(rest,[],{onMove:(b,r)=>heard.push([b,r])});' +
        'act(1,250+10000*32);act(1,0);act(1,-5);act(90+10000*3);' +
        'return JSON.stringify([rest,heard])})()'
    );
    const heard: unknown[] = [];
    const { item: here, act } = run({
      ...structuredClone(props),
      onMove: (bearing: number, range: number) => heard.push([bearing, range]),
    });
    act?.(1, 250 + mapBase * 32);
    act?.(1, 0);
    act?.(1, -5);
    act?.(90 + mapBase * 3);
    expect(JSON.parse(String(there))).toEqual([JSON.parse(JSON.stringify(here)), heard]);
    expect(heard).toEqual([[250, 8], [0, 0], [90, 0.75]]);
    expect(here).toMatchObject({
      label: 'Left traffic, runway 27',
      unit: 'NM',
      span: 30,
      center: [0, 0],
      move: 0,
      step: 0.25,
      wind: [300, 12, 'kt'],
      runways: [[0, 0, 270, 0.9, '27']],
    });
    expect(here.places?.map((p) => [p[0], p[3]])).toEqual([
      ['You', 'aircraft'], ['VOR', 'vor'], ['Tower', 'tower'], ['KXYZ', 'airport'],
    ]);
    expect(here.tracks?.map((t) => [t[0], t[1].length, ...t.slice(2)])).toEqual([
      ['Left traffic', 6, 'solid'],
      ['Hold', 5, 'dash', 'info'],
      ['Was', 2, 'ghost'],
    ]);
    expect(here.arcs?.[0].slice(3)).toEqual([350, 370, 'Arc']);
    expect(here.sectors?.[0].slice(3)).toEqual([270, 380, 'Parallel', 'warn']);
    expect(here.rays?.map((r) => r[4])).toEqual(['R-183 lead', '090°']);
  });

  test('a refusal is an error with the tag and the prop, there as here', async () => {
    const engine = await newQuickJSWASMModuleFromVariant(variant);
    const there = (rest: Props) =>
      engine.evalCode(
        '(()=>{' + helpers + 'try{guest(' + JSON.stringify(rest) + ',[],{})}catch(e){return e.message}})()'
      );
    for (const rest of [
      { label: 'A', places: [{ $name: 'KSFO', $lat: 37.62, $lon: -122.38 }] },
      { label: 'A', places: [['ABC']], rings: [['KXYZ', 5]] },
      { label: 'A', places: [['ABC']], tracks: [['T', ['ABC', ['turn', 'left', -1], [0, 5]]]] },
      { label: 'A' },
    ]) {
      const here = refused(structuredClone(rest));
      expect(here).toMatch(/^map/);
      expect(there(rest)).toBe(here);
    }
  });

  test('it is written for an engine of 2020', () => {
    // No syntax later than optional chaining and `??`, and nothing of the page.
    expect(mapGuest).not.toMatch(/\?\?=|\|\|=|&&=|\.at\(|Object\.hasOwn|structuredClone|\bdocument\b|\bwindow\b|\bglobalThis\b|\bFunction\b|\beval\b/);
    expect(mapGuest.trimStart().startsWith('(rest,children,handlers)=>')).toBe(true);
  });
});
