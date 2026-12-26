import { test, expect } from 'vitest';
import { observation, reviewRequest, validatedReview } from './review';
import { compileAnswerUi } from './compiler-api';
import { createRuntime } from './runtime';
import { resolveCitation } from '../server/review';

test('review sends a snapshot of displayed results and inputs without guest state or source', async () => {
  const guest = (await createRuntime()).open();
  try {
    const programs = compileAnswerUi(`:::jsx
function Answer(){
 const [n,setN]=useState(4)
 const invisible="hidden"
 return <stack>
 <input label="Guests" type="range" min={1} max={10} value={n} onChange={setN}/>
 <text>{n*60+" g flour"}</text>
 </stack>
}
:::`);
    const frame = programs.map((p) => guest.install(p)).at(-1);
    if (!frame) throw Error('Missing frame');
    expect(observation(frame)).toEqual({
      controls: ['Guests = 4'],
      lines: ['240 g flour'],
    });
  } finally {
    guest.dispose();
  }
});
const request = {
  prompt: 'How much flour?',
  samples: [
    { controls: ['Guests = 4'], lines: ['240 g flour'] },
    { controls: ['Guests = 8'], lines: ['420 g flour'] },
  ],
};
const issue = {
  verdict: 'issue',
  sample: 1,
  quote: '420 g flour',
  reason: 'Doubling 240 g gives 480 g.',
};
test('materializes evidence from the cited line and rejects invented lines', () => {
  const citation = {
    verdict: 'issue',
    sample: 1,
    line: 0,
    reason: issue.reason,
  };
  expect(resolveCitation(request, citation)).toEqual(issue);
  expect(() => resolveCitation(request, { ...citation, line: 1 })).toThrow();
  expect(() =>
    resolveCitation(request, { ...citation, quote: 'other' })
  ).toThrow();
});
test('review evidence must come from the cited sample and the original request is bounded', () => {
  expect(validatedReview(request, issue)).toEqual(issue);
  for (const change of [
    { sample: 0 },
    { sample: 2 },
    { quote: ' ' },
    { quote: 'unknown' },
    { quote: '420' },
    { reason: '' },
    { extra: true },
  ]) {
    expect(() => validatedReview(request, { ...issue, ...change })).toThrow();
  }
  for (const change of [
    { samples: [] },
    { source: 'secret' },
    { samples: Array(6).fill(request.samples[0]) },
    { samples: [{ controls: [], lines: ['x'.repeat(10000)] }] },
  ]) {
    expect(reviewRequest.safeParse({ ...request, ...change }).success).toBe(
      false
    );
  }
});
