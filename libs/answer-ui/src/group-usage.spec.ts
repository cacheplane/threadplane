import { expect, test } from 'vitest';
import { describeAnswers, type BlockReport, type ReplyReport } from '../eval/describe.mjs';
import { observableGroups, renderedGroups } from '../eval/group-usage.mjs';
import { capabilityCatalog } from '../server/capabilities';

function block(parts: BlockReport['parts']): BlockReport {
  return { parts, outline: [], controls: 0, probes: [], source: '' };
}

function report(...blocks: BlockReport[]): ReplyReport {
  return { id: 'test', turn: 1, question: '', prose: '', blocks, codeSamples: 0, ms: 0 };
}

test('counts each specialist once across frames, including components outside the offered groups', () => {
  const groups = capabilityCatalog.groups.map(group => group.name).filter(name => name !== 'color');
  expect([...observableGroups]).toEqual(groups);
  expect(renderedGroups(report(
    block({ svg: 1, circle: 5, compass: 1, strip: 1, edits: 1 }),
    block({ 'distribution:box': 1, motion: 1, unicode: 2, cells: 1, graph: 2, slice: 1 })
  ))).toEqual(groups);
});

test('ignores core controls, guidance, failed blocks and unavailable replies', () => {
  const core = block({ 'chart:line': 1, 'input:range': 1, code: 1, player: 1, drag: 2, color: 1, svg: 0 });
  const bad = { ...block({ unicode: 1 }), failure: 'initial render failed' };
  expect(renderedGroups(report(core, bad))).toEqual([]);
  const mixed = report(bad, block({ numberline: 1 }));
  expect(renderedGroups(mixed)).toEqual(['quantities']);
  expect(renderedGroups({ ...mixed, error: 'provider error' })).toEqual([]);
  expect(renderedGroups({ ...mixed, messageFailure: 'message too large' })).toEqual([]);
});

test('counts only rendered components in the initial view, including distribution variants', async () => {
  const text = [
    '```answer-ui-v1', 'function Answer() {',
    '  const [show, setShow] = useState(false)',
    '  return <stack>',
    '    <button onPress={() => setShow(true)}>Inspect</button>',
    '    {show ? <unicode original="café" /> : <distribution kind="histogram" label="Distance" values={[5,10,10,20]} width={5} />}',
    '  </stack>', '}', '```',
  ].join('\n');
  const [result] = await describeAnswers([{
    id: 'view', domain: 'math', need: 'explore', turns: ['Show me'],
    replies: [{ question: 'Show me', text, marks: [], ms: 0 }],
  }]);
  expect(result.blocks[0].failure).toBeUndefined();
  expect(result.blocks[0].parts).toEqual(expect.objectContaining({ 'distribution:histogram': 1 }));
  expect(renderedGroups(result)).toEqual(['records']);
});
