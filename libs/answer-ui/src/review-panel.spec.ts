// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { mountReview } from '../demo/review';
import type { Frame } from './protocol';

const frame = (value: string): Frame => ({
  revision: 1,
  nodes: [{ type: 'view', items: [{ tag: 'text', depth: 0, text: value }] }],
});
function mount() {
  document.body.innerHTML =
    '<textarea>What is 3 times 4?</textarea><details id="review"><button id="check"></button><button id="useReview"></button><span id="finding"></span><blockquote id="evidence"></blockquote></details>';
  const prompt = document.querySelector('textarea') as HTMLTextAreaElement;
  const apply = vi.fn();
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  const panel = mountReview(prompt, apply, () => true);
  const check = document.querySelector('#check') as HTMLButtonElement;
  const use = document.querySelector('#useReview') as HTMLButtonElement;
  panel.ready(frame('11'));
  return { panel, prompt, check, use, apply, request };
}
const issue = {
  verdict: 'issue',
  sample: 0,
  quote: '11',
  reason: 'Three fours make twelve.',
};
afterEach(() => vi.unstubAllGlobals());
test('review and handoff are separate explicit actions', async () => {
  const { panel, prompt, check, use, apply, request } = mount();
  request.mockResolvedValue(Response.json(issue));
  expect(request).not.toHaveBeenCalled();
  check.click();
  await vi.waitFor(() => expect(use.hidden).toBe(false));
  expect(apply).not.toHaveBeenCalled();
  use.click();
  expect(apply).toHaveBeenCalledWith(expect.stringContaining('Three fours'));
  expect(request).toHaveBeenCalledOnce();
  prompt.dispatchEvent(new Event('input'));
  expect(document.querySelector('#finding')?.textContent).toBe('');
  panel.reset();
  panel.update(frame('12'));
  expect(check.disabled).toBe(true);
});
test('a control change invalidates late results even if cancellation races with delivery', async () => {
  const { panel, check, use, request } = mount();
  let finish: () => void = () => {
    throw Error('No review started');
  };
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve(Response.json(issue));
      })
  );
  check.click();
  const signal = request.mock.calls[0][1].signal;
  panel.update(frame('11'));
  expect(signal.aborted).toBe(false);
  panel.update(frame('12'));
  expect(signal.aborted).toBe(true);
  finish();
  await new Promise((done) => setTimeout(done, 0));
  expect(use.hidden).toBe(true);
  expect(document.querySelector('#evidence')?.textContent).toBe('');
});
