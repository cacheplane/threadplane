import type { measure } from './experiment-score';
import { observation, reviewRequest, type ReviewRequest } from '../src/review';
import { outputWarning } from '../src/output-review';

// Sample results only. Never disclose the source or whether this was a repair.
export function reviewSamples(
  prompt: string,
  result: ReturnType<typeof measure>
): ReviewRequest | undefined {
  if (result.failure || !result.initial) return;
  const frames = [
    result.initial,
    ...(result.changes ?? []).map((c) => c.frame),
  ];
  const samples: ReviewRequest['samples'] = [];
  // Keep the initial state, locally flagged states and a spread of edits.
  const edits = frames.slice(1);
  const spread =
    edits.length <= 4
      ? edits
      : Array.from(
          { length: 4 },
          (_, i) => edits[Math.round((i * (edits.length - 1)) / 3)]
        );
  for (const frame of new Set([
    result.initial,
    ...edits.filter(outputWarning),
    ...spread,
    ...edits,
  ])) {
    if (samples.length === 5) break;
    const next = observation(frame);
    if (samples.some((x) => JSON.stringify(x) === JSON.stringify(next)))
      continue;
    if (
      reviewRequest.safeParse({ prompt, samples: [...samples, next] }).success
    )
      samples.push(next);
  }
  return samples.length ? { prompt, samples } : undefined;
}
