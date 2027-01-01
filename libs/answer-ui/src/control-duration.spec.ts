import { expect, test } from 'vitest';
import { matchesControlDuration } from '../eval/control-duration.mjs';
import { compileMessage } from './page-compiler';
import { mergeUpdate } from './protocol';
import { createRuntime } from './runtime';
import { viewChange } from './view-input';

test.each([
  'Math.floor(seconds / 60) + " min " + (seconds % 60) + " sec"',
  'Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")',
])(
  'checks the displayed duration as the reader switches designs (%#)',
  async (formula) => {
    const [programs] = compileMessage(`~~~answer-ui-v1
function Answer() {
  const [design, select] = useState("Lynx")
  const cuts = design === "Fox" ? 12 : design === "Heron" ? 17 : 23
  const seconds = 60 + 8 * cuts
  return <stack>
    <choice label="Design" options={["Fox","Heron","Lynx"]} value={design} onChange={select} />
    <metric label="Time" detail="Minutes:seconds, including setup" value={${formula}} />
  </stack>
}
~~~`);
    const guest = (await createRuntime()).open();
    try {
      let frame = guest.install(programs[0]);
      for (const program of programs.slice(1)) frame = guest.install(program);
      for (const [index, seconds] of [
        [0, 156],
        [1, 196],
        [2, 244],
      ]) {
        const next = guest.inputMessage(
          frame.revision,
          0,
          viewChange(0, index)
        );
        if ('type' in next) throw Error('Design selection failed');
        frame = 'indices' in next ? mergeUpdate(frame, next) : next;
        const time = frame.nodes
          .flatMap((node) => (node.type === 'view' ? node.items : []))
          .find((item) => item.tag === 'metric');
        if (!time?.text) throw Error('Missing time display');
        expect(matchesControlDuration(time.text, seconds, time.detail)).toBe(
          true
        );
      }
    } finally {
      guest.dispose();
    }
  }
);

test('accepts clock notation only with a declared minutes and seconds format', () => {
  expect(matchesControlDuration('4:04', 244, 'mm:ss')).toBe(true);
  expect(matchesControlDuration('4:04', 244, 'Hours:minutes')).toBe(false);
  expect(matchesControlDuration('4:04', 244, 'Time of day')).toBe(false);
  expect(matchesControlDuration('4:4', 244, 'Minutes:seconds')).toBe(false);
  expect(matchesControlDuration('3:64', 244, 'm:ss')).toBe(false);
  expect(matchesControlDuration('4:04', 245, 'm:ss')).toBe(false);
});

test.each([
  [0, 0],
  [244, 244],
  ['244', 244],
  ['244s', 244],
  ['244 sec', 244],
  ['244 seconds', 244],
  ['1 minute 1 second', 61],
  [' 4 minutes 04 seconds ', 244],
  ['4\u202fmin 4\u00a0s', 244],
  ['0 min 59 sec', 59],
  ['1 min 00 sec', 60],
  ['60 min 0 sec', 3600],
] as const)('accepts the complete duration %s', (value, seconds) => {
  expect(matchesControlDuration(value, seconds)).toBe(true);
});

test.each([
  '3 min 64 sec',
  '244 min',
  '244 ms',
  '244 kg',
  '244 seconds per minute',
  '4 min 4',
  '4 min 004 sec',
  '4 min -4 sec',
  '4 min + 4 sec',
  '4 min\n4 sec',
  '240 + 4 sec',
  '244 sec = 4 min 4 sec',
  '244 sec (23 cuts)',
  '244 or 245 sec',
  'about 244 sec',
  '244.0 sec',
  '2.44e2',
  '4:04',
  '',
])('rejects incomplete or ambiguous readings (%#)', (value) => {
  expect(matchesControlDuration(value, 244)).toBe(false);
});

test.each([-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  'requires a safe whole number of elapsed seconds (%s)',
  (seconds) => {
    expect(matchesControlDuration(seconds, seconds)).toBe(false);
  }
);
