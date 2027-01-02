import { expect, it, vi } from 'vitest';
import { answerUiRuntime, loadAnswerUi } from './answer-ui-runtime';

const files = vi.hoisted(() => {
  let finishHost!: () => void;
  const host = new Promise<void>(resolve => { finishHost = resolve; });
  const register = vi.fn(() => new Promise(() => undefined));
  return { host, finishHost, register };
});
vi.mock('@threadplane/angular/chat/answer-ui', async original => {
  await files.host;
  return original();
});
vi.mock('@threadplane/answer-ui/angular/chat', () => ({ answerUi: files.register }));

it('shows code if the row is late, then hosts blocks even when the registration is still pending', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const loading = loadAnswerUi(true);
    expect(loadAnswerUi(true)).toBe(loading);
    vi.advanceTimersByTime(29_999);
    expect(answerUiRuntime()).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(answerUiRuntime()).toBeNull();
    files.finishHost();
    await vi.dynamicImportSettled();
    expect(typeof answerUiRuntime()).toBe('function');
    expect(files.register).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    files.finishHost();
    vi.useRealTimers();
  }
});
