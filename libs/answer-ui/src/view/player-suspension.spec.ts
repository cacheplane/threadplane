// @vitest-environment jsdom
import { afterEach, assert, expect, test, vi } from 'vitest';
import { startAnswerUi } from '../client';
import { chartValue } from './codes';
import { createAnswerUiView } from './dom';
import { drawPlayer, playerPlaying, stopPlayer } from './player';

vi.mock('../spawn', () => ({ spawnWorker: () => new Worker('') }));

afterEach(() => {
  document.querySelectorAll<HTMLElement>('.player').forEach(stopPlayer);
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function visibility() {
  const listeners = new Set<(target: Element, visible: boolean) => void>();
  vi.stubGlobal('IntersectionObserver', class {
    targets = new Set<Element>();
    constructor(private report: (entries: { target: Element; isIntersecting: boolean }[]) => void) {}
    show = (target: Element, isIntersecting: boolean) => {
      if (this.targets.has(target)) this.report([{ target, isIntersecting }]);
    };
    observe(target: Element) {
      this.targets.add(target);
      listeners.add(this.show);
    }
    unobserve(target: Element) {
      this.targets.delete(target);
    }
    disconnect() {
      listeners.delete(this.show);
    }
  });
  return {
    listeners,
    show: (target: Element, visible: boolean) =>
      listeners.forEach((send) => send(target, visible)),
  };
}

test('only playing blocks share a watch and hiding the page releases the last timer', () => {
  vi.useFakeTimers();
  const { show, listeners } = visibility();
  const block = () => {
    const host = document.body.appendChild(document.createElement('div'));
    host.className = 'tp-answer-ui-view';
    return host;
  };
  const first = block();
  const second = block();
  const change = vi.fn();
  function mount(host: HTMLElement) {
    const el = host.appendChild(document.createElement('div'));
    drawPlayer(el, { label: 'Step', count: 3, step: 0, play: 500 }, { change });
    const button = el.querySelector<HTMLButtonElement>('[data-do="play"]');
    assert.isNotNull(button);
    return { el, button };
  }
  const a = mount(first);
  const b = mount(first);
  const c = mount(second);
  expect(listeners.size).toBe(0);
  for (const { button } of [a, b, c]) button.click();
  expect(listeners.size).toBe(1);
  a.button.click();
  show(first, false);
  expect(playerPlaying(b.el)).toBe(false);
  expect(playerPlaying(c.el)).toBe(true);
  expect(listeners.size).toBe(1);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(playerPlaying(c.el)).toBe(false);
  expect(listeners.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
  expect(change).not.toHaveBeenCalled();
});

// Use the real renderer, input queue and worker lifecycle. Only the guest is
// simulated. It accepts each step immediately, including a manual edit on wake.
test.each([350, 1800])('a %i ms player neither keeps nor wakes a hidden worker', async (play) => {
  vi.useFakeTimers();
  const { show, listeners } = visibility();
  const target = document.body.appendChild(document.createElement('div'));
  target.className = 'tp-answer-ui';
  const view = createAnswerUiView(target.appendChild(document.createElement('div')));
  const failed = vi.fn();
  const terminate = vi.fn();
  let step = 0;
  const create = vi.fn(function () {
    const worker = {
      terminate,
      async postMessage({ type, value }: { type: string; value: number }) {
        if (type === 'input') step = chartValue(value)[1];
        const player = { tag: 'player', depth: 0, label: 'Step', count: 8, step, play, loop: true, change: true };
        const nodes = [{ type: 'view', items: [player] }];
        const data = type === 'checkpoint'
          ? { version: 1, revision: 1, state: [step] }
          : type === 'input'
          ? { revision: 1, indices: [0], nodes }
          : { revision: 1, nodes };
        await Promise.resolve();
        worker.onmessage?.call(worker, { data } as MessageEvent);
      },
    } as unknown as Worker;
    return worker;
  });
  vi.stubGlobal('Worker', create);
  const answer = startAnswerUi(
    (frame) => view.render(frame, answer.input),
    failed,
    { target, mode: 'inline', draw: false }
  );
  try {
    answer.install({ kind: 'init', revision: 1, selective: true, source: 'initial' });
    show(target, true);
    await vi.advanceTimersByTimeAsync(0);
    const button = target.querySelector<HTMLButtonElement>('[data-do="play"]');
    const player = target.querySelector<HTMLElement>('.player');
    assert.isNotNull(button);
    assert.isNotNull(player);
    button.click();
    await vi.advanceTimersByTimeAsync(play);
    expect(step).toBe(1);
    show(target, false);
    await vi.advanceTimersByTimeAsync(400);
    expect(terminate).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5000);
    expect(create).toHaveBeenCalledOnce();
    expect(step).toBe(1);
    expect(playerPlaying(player)).toBe(false);
    expect(button.getAttribute('aria-label')).toBe('Play');
    // A real key press still restores the worker while off screen.
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(create).toHaveBeenCalledTimes(2);
    expect(step).toBe(2);
    show(target, true);
    await vi.advanceTimersByTimeAsync(play);
    expect(step).toBe(2);
    button.click();
    await vi.advanceTimersByTimeAsync(play);
    expect(step).toBe(3);
    expect(failed).not.toHaveBeenCalled();
  } finally {
    view.destroy();
    answer.dispose();
  }
  expect(listeners.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});
