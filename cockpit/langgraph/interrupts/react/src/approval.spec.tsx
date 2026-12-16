import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { AgentTransport, SessionOptions } from '@threadplane/langgraph';
import { useAgentSession } from '@threadplane/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AgentRoot, Approval } from './approval';

// The quoted example over the real LangGraph session. Only the transport is
// replaced: it streams what the refund graph streams when it pauses.
const fake = vi.hoisted(() => ({
  options: [] as unknown[],
  streams: [] as {
    threadId: string | null;
    payload: unknown;
    options: unknown;
  }[],
}));
vi.mock('@threadplane/langgraph', async (original) => {
  const actual = await original<typeof import('@threadplane/langgraph')>();
  return {
    ...actual,
    createSession: (options: SessionOptions) => {
      fake.options.push(options);
      return actual.createSession({ ...options, transport });
    },
  };
});
const human = {
  type: 'human',
  id: 'human',
  content: 'Refund $47.50 to cus_a8x2k.',
};
const refund = {
  kind: 'refund_approval',
  amount: 47.5,
  customer_id: 'cus_a8x2k',
  reason: 'Duplicate charge',
};
const transport: AgentTransport = {
  createThread: async () => 'thread',
  async *stream(_assistantId, threadId, payload, _signal, options) {
    fake.streams.push({ threadId, payload, options });
    yield fake.streams.length === 1
      ? {
          type: 'values',
          data: {
            messages: [human],
            __interrupt__: [{ id: 'refund-approval', value: refund }],
          },
        }
      : {
          type: 'values',
          data: {
            messages: [human, { type: 'ai', id: 'done', content: 'Done.' }],
          },
        };
  },
};
function Ask() {
  const agent = useAgentSession();
  return (
    <button onClick={() => void agent.submit('Refund $47.50 to cus_a8x2k.')}>
      Ask
    </button>
  );
}
afterEach(() => {
  cleanup();
  fake.options.length = 0;
  fake.streams.length = 0;
});

it.each([true, false])(
  'shows the refund and resumes the graph with approved: %s',
  async (approved) => {
    render(
      <AgentRoot>
        <Ask />
        <Approval />
      </AgentRoot>
    );
    expect(fake.options[0]).toMatchObject({
      apiUrl: '/api',
      assistantId: 'interrupts',
    });
    expect(screen.queryByRole('region', { name: 'Approval' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const card = await screen.findByRole('region', { name: 'Approval' });
    expect(card.textContent).toContain('refund_approval');
    expect(card.textContent).toContain('cus_a8x2k');
    fireEvent.click(
      screen.getByRole('button', { name: approved ? 'Approve' : 'Decline' })
    );
    await waitFor(() => expect(fake.streams).toHaveLength(2));
    // Resuming sends a Command on the same thread, with no new input.
    expect(fake.streams[1]).toMatchObject({
      threadId: fake.streams[0].threadId,
      payload: null,
      options: { command: { resume: { approved } } },
    });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Approval' })).toBeNull()
    );
  }
);
