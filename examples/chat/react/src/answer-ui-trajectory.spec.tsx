import { act, cleanup, render } from '@testing-library/react';
import * as renderer from '@threadplane/answer-ui/react/chat';
import { afterEach, describe, onTestFinished, vi } from 'vitest';
import { panelTrajectories } from '@threadplane-internal/answer-ui-demo/panel-trajectory';
import { App } from './app';
import { createGenerativeUi } from './generative-ui';
import { createShell, type DemoSession } from './shell';

describe('React chat — panel width across turns', () => {
  afterEach(cleanup);
  afterEach(() => vi.restoreAllMocks());

  panelTrajectories(async (inner, loadRuntime) => {
    const { answerUi } = renderer;
    vi.spyOn(renderer, 'answerUi').mockImplementation((options) =>
      answerUi({ ...options, options: { ...options?.options, loadRuntime } })
    );
    const shell = createShell({
      open: () => inner as DemoSession,
      threadId: 'panels',
      mode: 'answer-ui',
    });
    onTestFinished(() => shell.dispose());
    render(<App shell={shell} generativeUi={createGenerativeUi(shell)} />);
    const { session } = shell.getSnapshot();
    return {
      async submit(message) {
        await act(async () => { await session.submit(message); });
      },
      async edit(id, message) {
        await act(async () => { await session.edit?.(id, message); });
      },
    };
  });
});
