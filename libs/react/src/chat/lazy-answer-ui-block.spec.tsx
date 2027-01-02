import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { completeDelivery, type Message } from '@threadplane/core';
import type { AnswerUiPart } from '@threadplane/content/messages';
import type { AnswerUiMemory } from './internal/answer-ui-memory.js';

// The browser condition of `#chat-renderer`. Chat cannot be used here: in
// this test runner it imports the block itself, which is what is replaced.
const FILE = './answer-ui-block.js';
const show = async (props: object = {}, answerUi?: AnswerUiMemory) => {
  const { AnswerUiMessageBlock } = await import('./lazy-answer-ui-block.js');
  const { TranscriptHostContext } = await import(
    './internal/transcript-host.js'
  );
  return render(
    <TranscriptHostContext.Provider
      value={{ focusComposer: () => undefined, inputBlocked: false, answerUi }}
    >
      <p>Prose</p>
      <AnswerUiMessageBlock part={part} message={message} {...props} />
    </TranscriptHostContext.Provider>
  );
};
const memory = (fresh: boolean): AnswerUiMemory => ({
  has: () => fresh,
  ran: new Map(),
  finished: new Set(),
});
const part = {
  type: 'answer-ui',
  key: '0:0',
  index: 0,
  epoch: 0,
  source: 'function Answer() {}',
  phase: 'complete',
} as AnswerUiPart;
const message: Message = {
  id: 'a',
  role: 'assistant',
  content: '',
  delivery: completeDelivery('g', 'success'),
};

beforeEach(() => vi.resetModules());
afterEach(() => {
  cleanup();
  vi.doUnmock(FILE);
});

it('holds the place of a block until its code arrives', async () => {
  let arrive!: () => void;
  const load = vi.fn();
  vi.doMock(FILE, async () => {
    load();
    await new Promise<void>((resolve) => (arrive = resolve));
    return { AnswerUiMessageBlock: () => <section>Block</section> };
  });
  await import('./lazy-answer-ui-block.js');
  expect(load).not.toHaveBeenCalled();
  const view = await show({ options: { skeletonLabel: 'Loading' } });
  await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
  expect(view.container.textContent).toContain('Prose');
  expect(view.container.textContent).toContain('Loading');
  // The block announces its own wait.
  expect(view.queryByRole('status')).toBeNull();
  await act(async () => arrive());
  expect(await view.findByText('Block')).toBeTruthy();
  expect(view.container.textContent).not.toContain('Loading');
});

it('shows code after 30 seconds and replaces it when the original host arrives', async () => {
  let arrive!: () => void;
  const pending = new Promise<void>(resolve => { arrive = resolve; });
  vi.doMock(FILE, async () => {
    await pending;
    return { AnswerUiMessageBlock: () => <section>Block</section> };
  });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const view = await show({}, memory(false));
    act(() => { vi.advanceTimersByTime(29_999); });
    expect(view.getByText('Run').matches(':disabled')).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(view.getByText(part.source).closest('.tp-markdown > pre')).toBeTruthy();
    expect(view.getByText('Prose')).toBeTruthy();
    await act(async () => {
      arrive();
      await vi.dynamicImportSettled();
    });
    expect(view.getByText('Block')).toBeTruthy();
    expect(view.queryByText(part.source)).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    arrive();
    vi.useRealTimers();
  }
});

it('says that UI is being built only for a block that will run', async () => {
  vi.doMock(FILE, () => new Promise(() => undefined));
  const incomplete = { ...part, phase: 'incomplete' };
  for (const [answerUi, props, built] of [
    [memory(true), {}, true],
    // An application that authorizes: every block runs.
    [undefined, {}, true],
    [memory(false), {}, false],
    [memory(false), { part: incomplete }, false],
    [undefined, { part: incomplete }, false],
  ] as const) {
    const view = await show(props, answerUi);
    expect(view.container.textContent?.includes('Building UI')).toBe(built);
    // Either way something holds the block's place.
    expect(view.container.childElementCount).toBe(2);
    cleanup();
  }
  const view = await show(
    { options: { answerUi: { labels: { waiting: 'Von früher.' } } } },
    memory(false)
  );
  expect(view.container.textContent).toContain('Von früher.');
  // There is no code yet that a press could reach.
  expect(view.getByText('Run').matches(':disabled')).toBe(true);
});

it('shows the program as code when its code did not load', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  // A deployment that no longer has the file an old page asks for.
  vi.doMock(FILE, () => {
    throw new Error('missing');
  });
  const view = await show();
  const code = await view.findByText(part.source);
  expect(code.closest('.tp-markdown > pre')).not.toBeNull();
  expect(view.container.textContent).toContain('Prose');
  error.mockRestore();
});
