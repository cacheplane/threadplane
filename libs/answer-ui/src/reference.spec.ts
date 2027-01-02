import { expect, test, vi } from 'vitest';
import { describeAnswers } from '../eval/describe.mjs';
import { compareRuns } from '../eval/golden.mjs';
import * as matrix from '../eval/matrix.mjs';
import { references, verifyReferenceReports } from '../eval/reference.mjs';
import type { ViewItem } from './api';
import { compileMessage } from './compiler-api';
import { createRuntime } from './runtime';
import { viewChange, viewChart, viewMark } from './view/codes';
import { partResults } from './view/parts';

const examples = references();
const engine = await createRuntime();
let descriptions: ReturnType<typeof describeAnswers> | undefined;
const describeExamples = () => descriptions ??= describeAnswers(examples);

test('every complete reference conversation opens, responds and matches its intended format', async () => {
  const areas = matrix.loadMatrix().filter((t) => t.suite === 'everyday');
  const ids = new Set(examples.map((a) => a.id));
  expect(new Set(areas.filter((t) => ids.has(t.id)).map((t) => t.area)))
    .toEqual(new Set(areas.map((t) => t.area)));
  const reports = await describeExamples();
  const result = compareRuns(examples, [reports]);
  expect(result.runs[0].failures, JSON.stringify(result.runs[0].details)).toEqual({});
  expect(result.runs[0].kindsToReview).toEqual({});
  expect(result.passedEveryRun).toBe(examples.reduce((n, a) => n + a.turns.length, 0));
  const coverage = verifyReferenceReports(examples, reports);
  expect(coverage).toMatchObject({
    conversations: ids.size,
    areas: new Set(areas.map(t => t.area)).size,
    turns: reports.length,
    blocks: reports.flatMap(r => r.blocks).length,
    interactiveTurns: result.runs[0].interactions.expected,
    metricChecks: { incorrect: 0, unavailable: 0 },
  });
  const checked = areas.filter(t => ids.has(t.id)).flatMap(t => t.turns).filter(t => t.ideal.metricChecks?.length);
  expect(checked.length).toBeGreaterThan(0);
  expect(coverage.metricChecks.correct).toBe(checked.length);
  expect(coverage.metricChecks.unscored).toBe(reports.length - checked.length);
  expect(coverage.interactiveTurns).toBeGreaterThan(0);
  expect(coverage.changedProbes).toBeGreaterThanOrEqual(coverage.interactiveTurns);
  expect(coverage.probes).toBeGreaterThanOrEqual(coverage.changedProbes);
}, 90_000);

test('fixture verification rejects missing turns and missing areas', async () => {
  const reports = await describeExamples();
  expect(() => verifyReferenceReports([], [])).toThrow(/empty/i);
  expect(() => verifyReferenceReports(examples, reports.slice(1))).toThrow(/missing or failed reply/);
  const first = examples[0];
  expect(() => verifyReferenceReports([first], reports.filter(r => r.id === first.id))).toThrow(/area/i);
}, 90_000);

test('a panel with no interaction targets cannot pass vacuously', async () => {
  const reports = await describeExamples();
  const ids = new Set(examples.map(sample => sample.id));
  const panel = matrix.loadMatrix().filter(t => ids.has(t.id)).map(t => ({
    ...t,
    turns: t.turns.map(turn => ({ ...turn, ideal: { ...turn.ideal, interactions: [] } })),
  }));
  const mock = vi.spyOn(matrix, 'loadMatrix').mockReturnValue(panel);
  try {
    expect(() => verifyReferenceReports(examples, reports)).toThrow(/interactive turn/);
  } finally {
    mock.mockRestore();
  }
}, 90_000);

test('fixture verification requires evidence of a changed result beyond the edited control', async () => {
  const reports = structuredClone(await describeExamples());
  const probes = reports.flatMap(r => r.blocks.flatMap(b => b.probes));
  for (const probe of probes) {
    probe.now = ['Slider moved'];
    delete probe.outputChanged;
  }
  // Older score reports accepted a line change alone. Fresh fixtures must prove more.
  expect(() => verifyReferenceReports(examples, reports)).toThrow(/outputChanged/);
  for (const probe of probes) probe.outputChanged = false;
  expect(() => verifyReferenceReports(examples, reports)).toThrow(/no observed change/);
}, 90_000);

// Drive several edits in order. Independent endpoint probes cannot see
// whether stepping back restores the original explanation or fixed data.
function play(
  id: string,
  turn: number,
  check: (move: (code: number, node?: number) => ViewItem[], initial: ViewItem[]) => void
) {
  const reply = examples.find((a) => a.id === id)?.replies[turn - 1];
  if (!reply) throw Error('Missing reply for ' + id);
  const [programs] = compileMessage(reply.text);
  const guest = engine.open();
  try {
    const first = programs.map((p) => guest.install(p)).at(-1);
    if (!first) throw Error('Missing frame for ' + id);
    let frame = first;
    const items = () => frame.nodes.flatMap((n) => n.type === 'view' ? n.items : []);
    const move = (code: number, node = 0) => {
      frame = guest.input(frame.revision, node, code);
      return items();
    };
    check(move, items());
  } finally {
    guest.dispose();
  }
}

test('four cards fit at the threshold for each gap and wrap again one pixel below', () => {
  for (const [turn, start, threshold] of [[1, 624, 628], [3, 621, 622]]) {
    play('css-wrap', turn, (move, initial) => {
      expect(initial[0].value).toBe(start);
      for (const width of [threshold - 1, threshold, threshold + 1, start]) {
        const metrics = move(viewChange(0, width)).filter(item => item.tag === 'metric');
        expect(metrics[0].text).toBe(width >= threshold ? '4' : '3');
        if (turn === 1) expect(metrics[1].text).toBe(Math.max(0, threshold - width) + ' px');
      }
    });
  }
});

test('the mosaic keeps a one-tile border and counts each corner once', () => {
  play('garden-tiles', 1, (move, initial) => {
    expect(initial.at(-1)?.text).toBe('12 / 16');
    expect(move(viewChange(0, 1)).at(-1)?.text).toBe('28 / 64');
    expect(move(viewChange(0, 0)).at(-1)?.text).toBe('12 / 16');
  });
  play('garden-tiles', 2, (move, initial) => {
    expect(initial[0].value).toBe(6);
    for (const side of [3, 10, 7]) {
      const result = move(viewChange(0, side));
      expect(result.filter(item => item.tag === 'line')).toHaveLength(2 * (side - 1));
      expect(result.filter(item => item.tag === 'metric').map(item => item.text))
        .toEqual([String(4 * side - 4), String(side * side)]);
    }
  });
});

test('the quilt matches at six eighths and keeps the top fixed when switching guesses', () => {
  const strips = (n: number) => [['Top', 3, 4], ['Bottom', n, 8]];
  play('fraction-quilt', 1, (move, initial) => {
    expect(initial[0].fractions).toEqual(strips(0));
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 6]) {
      const items = move(viewChange(0, n), 1);
      expect(items[0].fractions).toEqual(strips(n));
      expect(items[2].text?.includes('match')).toBe(n === 6);
    }
  });
  play('fraction-quilt', 2, (move, initial) => {
    expect(initial[1].fractions).toEqual(strips(3));
    expect(move(viewChange(0, 1))[1].fractions).toEqual(strips(6));
    expect(move(viewChange(0, 0))[1].fractions).toEqual(strips(3));
  });
});

test('a duplicate key changes its name in place and the policy matters only after the collision', () => {
  const oak = [['7', 'Oak']];
  const both = [...oak, ['4', 'Ash']];
  const replaced = [['7', 'Elm'], ['4', 'Ash']];
  play('harbor-02', 1, (move, initial) => {
    expect(initial[1].rows).toEqual(oak);
    expect(move(viewMark(0, 1))[1].rows).toEqual(both);
    expect(move(viewMark(0, 2))[1].rows).toEqual(replaced);
    expect(move(viewMark(0, 1))[1].rows).toEqual(both);
  });
  expect(examples.find((a) => a.id === 'harbor-02')?.replies[1].text).toBe('[7, 4]');
  play('harbor-02', 3, (move, initial) => {
    expect(initial[2].rows).toEqual(replaced);
    expect(move(viewChange(0, 1))[2].rows).toEqual(both);
    expect(move(viewMark(0, 1), 1)[2].rows).toEqual(both);
    expect(move(viewChange(0, 0))[2].rows).toEqual(both);
    expect(move(viewMark(0, 0), 1)[2].rows).toEqual(oak);
    expect(move(viewMark(0, 2), 1)[2].rows).toEqual(replaced);
  });
});

test('the card width uses only interior gaps and the follow-up keeps the requested gap', () => {
  play('grove-03', 1, (move, initial) => {
    expect(initial[0]).toMatchObject({ type: 'range', min: 0, max: 40, value: 20 });
    expect(initial[1].text).toBe('200 px');
    expect(move(viewChange(0, 0))[1].text).toBe('213.33 px');
    expect(move(viewChange(0, 32))[1].text).toBe('192 px');
  });
  expect(examples.find((a) => a.id === 'grove-03')?.replies[1].text).toBe('192 px');
  play('grove-03', 3, (move, initial) => {
    expect(initial[1]).toMatchObject({ type: 'range', min: 0, max: 40, value: 32 });
    expect(initial[2].text).toBe('192 px');
    expect(move(viewChange(0, 1))[2].text).toBe('136 px');
    expect(move(viewChange(0, 40), 1)[2].text).toBe('130 px');
    expect(move(viewChange(0, 0))[2].text).toBe('186.67 px');
  });
});

test('a keypress cancels a check due at the same instant and restoring the delay restores the trace', () => {
  const id = 'capability-selection-07';
  play(id, 1, (move, initial) => {
    expect(initial[0]).toMatchObject({ type: 'range', min: 100, max: 250, value: 180 });
    expect(initial[1].rows).toEqual([
      ['0', '180', 'Cancelled at 120 ms'],
      ['120', '300', 'Cancelled at 270 ms'],
      ['270', '450', 'Runs'],
      ['560', '740', 'Runs'],
    ]);
    for (const [delay, times] of [
      [100, [100, 220, 370, 660]],
      [119, [119, 239, 389, 679]],
      [120, [240, 390, 680]],
      [121, [241, 391, 681]],
      [149, [269, 419, 709]],
      [150, [420, 710]],
      [151, [421, 711]],
      [200, [470, 760]],
      [250, [520, 810]],
    ] as const) {
      const rows = move(viewChange(0, delay))[1].rows;
      expect(rows?.filter((r) => r[2] === 'Runs').map((r) => Number(r[1]))).toEqual(times);
    }
    expect(move(viewChange(0, 180))[1].rows).toEqual(initial[1].rows);
  });
  expect(examples.find((a) => a.id === id)?.replies[1].text).toBe('470,760');
});

test('bounds checks expose each faulty predicate at the start, end and empty array', () => {
  for (const turn of [1, 3]) {
    play('capability-selection-09', turn, (move, initial) => {
      const check = (items: ViewItem[], i: number, length: number) => {
        expect(items[0]).toMatchObject({ type: 'number', value: i });
        expect(items[1]).toMatchObject({ type: 'number', min: 0, max: 8, value: length });
        expect(items[2].rows).toEqual([
          turn === 1
            ? ['i < length', String(i < length)]
            : ['0 <= i && i <= length', String(0 <= i && i <= length)],
          ['0 <= i && i < length', String(0 <= i && i < length)],
        ]);
      };
      const start = turn === 1 ? -1 : 3;
      const setLength = (length: number) => move(viewChange(0, length), 1);
      check(initial, start, 3);
      for (const i of [0, 2, 3, 4]) check(move(viewChange(0, i)), i, 3);
      check(setLength(0), 4, 0);
      for (const i of [-1, 0, 1]) check(move(viewChange(0, i)), i, 0);
      check(setLength(8), 1, 8);
      for (const i of [7, 8, 9]) check(move(viewChange(0, i)), i, 8);
      check(setLength(3), 9, 3);
      check(move(viewChange(0, start)), start, 3);
    });
  }
});

test('a Python trace visits break before returning and never adds the zero', () => {
  play('testing-07', 1, (move) => {
    for (const [i, line] of [[4, 6], [6, 4], [7, 5], [8, 7], [3, 4]]) {
      const code = move(viewMark(0, i)).find((p) => p.tag === 'code');
      if (!code) throw Error('Missing trace listing');
      expect(code.mark).toEqual([line]);
      expect(code.notes?.[0][0]).toBe(line);
      expect(String(code.lines?.[line - 1]).trim()).toBe(
        ({ 4: 'if not x:', 5: 'break', 6: 'n += x', 7: 'return n' } as Record<number, string>)[line]
      );
    }
  });
});

test('a pivot keeps missing cells blank when changing the aggregate and its code', () => {
  play('data-shaping-02', 1, (move) => {
    expect(move(viewChange(0, 1))[1].marks).toEqual([2]);
    expect(move(viewChange(0, 0))[1].marks).toEqual([0, 1]);
  });
  play('data-shaping-02', 2, (move) => {
    for (const mode of [1, 0]) {
      const items = move(viewChange(0, mode));
      expect(items[1].rows).toEqual([['A', mode ? '4' : '8', ''], ['B', '', '2']]);
      expect(items[2].lines?.[4]).toContain(mode ? 'mean' : 'sum');
    }
  });
});

test('React updates accumulate only when the last two calls use updater functions', () => {
  play('ui-state-01', 2, (move) => {
    for (const original of [1, 0]) {
      const items = move(viewChange(0, original));
      expect(items[2].rows?.map((row) => row.at(-1))).toEqual(original ? ['1', '2'] : ['3', '6']);
      expect(items[1].lines?.[2]).toContain(original ? 'count + 1' : 'n => n + 1');
    }
  });
});

test('the two endpoints have different membership and stay fixed as the dot moves', () => {
  play('algebra-functions-01', 2, (move) => {
    for (const x of [-3, -2.5, 2, 2.5, 2, -3]) {
      const items = move(viewMark(0, (x + 5) * 2));
      expect(items[0]).toMatchObject({ interval: [-3, 2, '(]'], mark: x });
      expect(items.find((p) => p.tag === 'badge')?.text).toBe(x > -3 && x <= 2 ? 'Inside' : 'Outside');
    }
  });
});

test('exact fractions stay fixed while hundredths pass either side of them', () => {
  play('fractions-ratios-02', 2, (move) => {
    for (const step of [12, 13, 16, 17, 14]) {
      const items = move(viewMark(0, step));
      const x = (step + 50) / 100;
      expect(items[0].mark).toBe(x);
      expect(items[0].ticks?.map(([at]) => at)).toEqual([5 / 8, 2 / 3]);
      expect(items[1].text).toContain(x < 5 / 8 ? 'below' : x > 2 / 3 ? 'above' : 'between');
    }
  });
});

test('moving a triangle apex keeps the scale, base and perpendicular height', () => {
  play('geometry-measurement-02', 1, (move) => {
    for (const x of [0, 8, 4]) {
      const items = move(viewChange(0, x), 1);
      const points = items.find((p) => p.tag === 'polygon')?.points;
      expect(points).toEqual([[64, 150], [64 + x * 26, 20], [272, 150]]);
    }
  });
});

test('the fixed corridor and the required corridor use independent scales', () => {
  const earth = 12_742;
  const orbit = 4_495_000_000;
  play('science-solar-walk', 2, (move) => {
    for (const mm of [5, 10]) {
      const items = move(viewChange(0, mm), 1);
      expect(items[0].text).toBe((24_000 * earth / orbit).toFixed(3) + ' mm');
      expect(items.find((p) => p.tag === 'facts')?.rows?.[1][1])
        .toBe((mm / 1e6 * orbit / earth).toFixed(2) + ' km');
    }
  });
});

test('moving lunch preserves morning even at both extremes', () => {
  play('science-cloud-cover', 2, (move) => {
    for (const lunch of [3, 0, 8, 6]) {
      const items = move(viewChange(1, lunch), 1);
      expect(partResults(items[0])).toEqual(['Morning · 3/8', 'Lunch · ' + lunch + '/8']);
      const value = items.find((p) => p.tag === 'metric')?.text ?? '';
      expect(Number(value.replace('−', '-'))).toBe((lunch - 3) * 100 / 8);
    }
  });
});

test('subtracting a constant shifts the scale without changing its spread', () => {
  play('science-repeatability', 2, (move) => {
    for (const shift of [0, 1.5, 1]) {
      const items = move(viewChange(0, shift));
      expect(items[1].ticks?.map(([x]) => x)).toEqual([51, 51.1, 50.9]);
      expect(items[2].ticks?.map(([x]) => x)).toEqual([51, 51.1, 50.9].map((x) => x - shift));
      expect(items[3].text).toBe((51 - shift).toFixed(1) + ' g');
    }
  });
});

test('the apparent and real tips meet at the surface', () => {
  play('science-straw-refraction', 2, (move) => {
    for (const depth of [0, 12, 30]) {
      const items = move(viewChange(0, depth));
      const tips = items.filter((p) => p.tag === 'circle');
      expect(tips.map((p) => p.cy)).toEqual([40 + depth * 3.75, 40 + depth * 5]);
      expect(items.find((p) => p.tag === 'metric')?.text).toBe(depth * 0.75 + ' cm');
    }
  });
});

test('the return trip has negative velocity and positive distance, including after crossing zero', () => {
  play('science-station-walk', 2, (move) => {
    for (const [t, speed] of [[2, '+2 m/s'], [4, 'Undefined'], [6, '0 m/s'], [7, 'Undefined'], [9, '−2 m/s']] as const) {
      expect(move(viewChange(0, t)).find((p) => p.tag === 'metric')?.text).toBe(speed);
    }
  });
  play('science-station-walk', 4, (move) => {
    const values = (s: number) => move(viewMark(0, s)).find((p) => p.tag === 'facts')?.rows?.map((r) => r[1]);
    expect(values(0)).toEqual(['0 m', '0 m', 'Undefined', 'Undefined']);
    expect(values(11)).toEqual(['16 m', '0 m', '0 m/s', '1.45 m/s']);
    expect(values(15)).toEqual(['24 m', '−8 m', '−0.53 m/s', '1.6 m/s']);
  });
});

test('a checklist deduplicates assignments and retains completed work when toggling others', () => {
  play('summaries-actions-08', 1, (move) => {
    expect(move(viewChart(0, 0, 1))[0].done).toEqual([true, false, true]);
    expect(move(viewChart(0, 1, 1))[0].done).toEqual([true, true, true]);
    expect(move(viewChart(0, 1, 0))[0].done).toEqual([true, false, true]);
  });
});
