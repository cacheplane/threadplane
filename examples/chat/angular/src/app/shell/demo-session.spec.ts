import { describe, expect, it, vi } from 'vitest';
import { createDemoSession } from './demo-session';

describe('createDemoSession', () => {
  it('passes the development hooks of the provider context to the session', () => {
    const developmentRuntime = vi.fn(() => ({
      touch: vi.fn(),
      milestone: vi.fn(),
      dispose: vi.fn(),
    }));
    const developmentTools = vi.fn(() => undefined);

    const session = createDemoSession({
      threadId: null,
      onThreadId: vi.fn(),
      clientOptions: undefined,
      reportOperationFailure: undefined,
      developmentRuntime,
      developmentTools,
    });
    try {
      expect(developmentRuntime).toHaveBeenCalledTimes(1);
      expect(developmentTools).toHaveBeenCalledWith({ adapter: 'langgraph' });
    } finally {
      session.dispose();
    }
  });
});
