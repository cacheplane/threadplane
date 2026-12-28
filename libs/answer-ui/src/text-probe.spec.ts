import { expect, test } from 'vitest';
import { describeAnswers, probeText } from '../eval/describe.mjs';

const source = `function Answer() {
  const [code, setCode] = useState("???")
  return <stack>
    <input type="text" label="Station" value={code} maxLength={12} onChange={setCode} />
    <metric label="Area" value={code === "AB" ? "North" : code === "BC" ? "South" : "Unknown"} />
  </stack>
}`;

test('explicit text edits can exercise a branch the standard probes miss', async () => {
  const question = 'Look up an area.';
  const [report] = await describeAnswers([{
    id: 'station', domain: 'programming', need: 'Find an area', turns: [question],
    replies: [{ question, text: '~~~answer-ui-v1\n' + source + '\n~~~', marks: [], ms: 0 }],
  }]);
  const [block] = report.blocks;
  expect(block.probes.map(p => p.outputChanged)).toEqual([false, false]);
  const probes = await probeText(block.source, 'Station', ['AB', 'unknown', 'BC']);
  expect(probes.map(p => p.outputChanged)).toEqual([true, false, true]);
  expect(probes[0].now).toContain('metric "Area" = "North"');
  expect(probes[2].now).toContain('metric "Area" = "South"');
  expect(block.probes).toHaveLength(2);
});

test('explicit text edits require one enabled field and values the reader can enter', async () => {
  const duplicate = source.replace(/<input [^>]+\/>/, '$&$&');
  const disabled = source.replace('<input ', '<input disabled={true} ');
  for (const block of [duplicate, disabled])
    await expect(probeText(block, 'Station', ['AB'])).rejects.toThrow(/text field/);
  await expect(probeText(source, 'Other', ['AB'])).rejects.toThrow(/text field/);
  for (const values of [[], Array(25).fill('AB'), ['A\nB'], ['A'.repeat(13)]])
    await expect(probeText(source, 'Station', values)).rejects.toThrow(/value/);
});
