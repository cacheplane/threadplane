import { z } from 'zod';
import type { Frame } from './protocol';

// Review only host-rendered strings, never source, serialized guest state or handler IDs.
export function observation(frame: Frame) {
  const controls: string[] = [],
    lines: string[] = [];
  for (const node of frame.nodes) {
    if (node.type !== 'view') continue;
    for (const item of node.items) {
      if (item.tag === 'input')
        controls.push(item.label + ' = ' + String(item.text ?? item.value ?? item.checked));
      else if (item.tag === 'button')
        controls.push(
          (item.text ?? '') +
            (item.pressed === undefined ? '' : ' pressed = ' + item.pressed)
        );
      else if (item.tag === 'text' && item.text?.trim())
        lines.push(item.text.trim());
    }
  }
  return { controls, lines };
}
export const visibleAnswer = z.strictObject({
  controls: z.array(z.string().max(1100)).max(32),
  lines: z.array(z.string().min(1).max(1024)).max(64),
});
const sample = visibleAnswer.extend({
  lines: visibleAnswer.shape.lines.min(1),
});
export const recentQuestions = z
  .array(z.string().trim().min(1).max(800))
  .max(4);
export const reviewRequest = z
  .strictObject({
    prompt: z.string().trim().min(1).max(800),
    followUps: recentQuestions.optional(),
    samples: z.array(sample).min(1).max(5),
  })
  .refine((x) => JSON.stringify(x).length <= 16000);
export type ReviewRequest = z.infer<typeof reviewRequest>;
export const reviewResult = z.strictObject({
  verdict: z.enum(['issue', 'no_issue', 'insufficient']),
  sample: z.int(),
  quote: z.string(),
  reason: z.string(),
});
export type Review = z.infer<typeof reviewResult>;
export function validatedReview(request: ReviewRequest, value: unknown) {
  const review = reviewResult.parse(value);
  const { sample, quote, reason, verdict } = review;
  if (
    !reason.trim() ||
    reason.length > 600 ||
    !request.samples[sample] ||
    (verdict === 'issue'
      ? !quote.trim() || !request.samples[sample].lines.includes(quote)
      : quote !== '')
  ) {
    throw Error('Review did not cite a displayed result');
  }
  return review;
}
export function reviewFeedback(input: ReviewRequest, review: Review) {
  const controls = input.samples[review.sample].controls.join(', ');
  return (
    'Check this possible error. ' +
    review.reason +
    ' Displayed “' +
    review.quote +
    '” with ' +
    controls
  ).slice(0, 800);
}
