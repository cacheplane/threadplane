import type { Frame } from '../src/protocol';
import {
  observation,
  reviewRequest,
  validatedReview,
  reviewFeedback,
} from '../src/review';

// Only the current visible draft is eligible. A rejected draft can leave the
// previous successful preview on screen, so callers explicitly mark readiness.
export function mountReview(
  prompt: HTMLTextAreaElement,
  apply: (feedback: string) => void,
  canApply: () => boolean,
  questions: () => string[] = () => []
) {
  const panel = document.querySelector('#review') as HTMLDetailsElement;
  const check = document.querySelector('#check') as HTMLButtonElement;
  const use = document.querySelector('#useReview') as HTMLButtonElement;
  const status = document.querySelector('#finding') as HTMLElement;
  const quote = document.querySelector('#evidence') as HTMLElement;
  let pending: AbortController | undefined;
  let current: Frame | undefined;
  let snapshot: string | undefined;
  let feedback = '';
  function clear() {
    pending?.abort();
    pending = undefined;
    snapshot = undefined;
    feedback = '';
    quote.textContent = status.textContent = '';
    use.hidden = quote.hidden = true;
    check.disabled = !current || !prompt.value.trim();
    check.textContent = 'Check with OpenAI';
  }
  prompt.addEventListener('input', clear);
  check.onclick = async () => {
    if (pending) {
      clear();
      return;
    }
    if (!current) return;
    clear();
    const followUps = questions();
    const parsed = reviewRequest.safeParse({
      prompt: prompt.value,
      ...(followUps.length ? { followUps } : {}),
      samples: [observation(current)],
    });
    if (!parsed.success) {
      status.textContent =
        'A review needs a question and a preview with a short text result.';
      return;
    }
    const request = parsed.data;
    snapshot = JSON.stringify(request.samples[0]);
    const controller = new AbortController();
    pending = controller;
    check.textContent = 'Cancel check';
    status.textContent = 'Checking this snapshot…';
    try {
      const response = await fetch('/api/intelligent-ui/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(request),
      });
      if (!response.ok) throw Error('Review unavailable');
      const result = validatedReview(request, await response.json());
      if (pending !== controller) return;
      const issue = result.verdict === 'issue';
      const title = issue
        ? 'Possible issue'
        : result.verdict === 'insufficient'
        ? 'Insufficient evidence'
        : 'No issue identified in this snapshot';
      status.textContent = title + ' · ' + result.reason;
      if (issue) {
        quote.textContent = result.quote;
        quote.hidden = false;
        feedback = reviewFeedback(request, result);
        use.hidden = !canApply();
      }
    } catch {
      if (pending === controller)
        status.textContent = 'Review unavailable. The answer is unchanged.';
    } finally {
      if (pending === controller) {
        pending = undefined;
        check.textContent = 'Check again with OpenAI';
      }
    }
  };
  use.onclick = () => {
    if (feedback && canApply()) apply(feedback);
    use.hidden = true;
  };
  panel.hidden = false;
  clear();
  return {
    update(frame: Frame) {
      if (!current) return;
      current = frame;
      if (snapshot && snapshot !== JSON.stringify(observation(frame))) clear();
    },
    ready(frame?: Frame) {
      current = frame;
      clear();
    },
    reset() {
      const wasReady = !!current;
      current = undefined;
      clear();
      return wasReady;
    },
  };
}
