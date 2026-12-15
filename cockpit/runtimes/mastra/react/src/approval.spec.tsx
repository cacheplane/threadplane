import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useAgentSession } from '@threadplane/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AgentRoot, Approval } from './approval';

// The quoted example over the real AG-UI session. Only fetch is replaced: it
// replays a transcript recorded from a real Mastra service.
const recorded = (name: string) =>
  readFileSync(
    resolve(
      __dirname,
      '../../../../../libs/ag-ui/fixtures/runtime-transcripts',
      name
    ),
    'utf8'
  )
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => line.slice('data: '.length));
const pause = recorded('mastra-interrupt.sse');
const finish = ({ threadId, runId }: { threadId: string; runId: string }) => [
  JSON.stringify({ type: 'RUN_STARTED', threadId, runId }),
  JSON.stringify({ type: 'RUN_FINISHED', threadId, runId }),
];
function serve() {
  const bodies: {
    url: string;
    body: { runId: string; forwardedProps?: unknown; resume?: unknown };
  }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      bodies.push({ url: String(input), body });
      const events =
        bodies.length === 1
          ? pause.map((event) =>
              event
                .replaceAll('thread-hitl-1', body.threadId)
                .replaceAll('run-hitl-1', body.runId)
            )
          : finish(body);
      return new Response(
        events.map((event) => `data: ${event}\n\n`).join(''),
        {
          headers: { 'content-type': 'text/event-stream' },
        }
      );
    })
  );
  return bodies;
}
function Ask() {
  const agent = useAgentSession();
  return (
    <button onClick={() => void agent.submit('Schedule a meeting with Dana.')}>
      Ask
    </button>
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([true, false])(
  'shows the suspended tool and resumes Mastra with approved: %s',
  async (approved) => {
    const requests = serve();
    render(
      <AgentRoot>
        <Ask />
        <Approval />
      </AgentRoot>
    );
    expect(screen.queryByRole('region', { name: 'Approval' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const card = await screen.findByRole('region', { name: 'Approval' });
    expect(card.textContent).toContain(
      'Meeting with Dana about the Q4 roadmap'
    );
    fireEvent.click(
      screen.getByRole('button', { name: approved ? 'Approve' : 'Decline' })
    );
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests.map(({ url }) => url)).toEqual([
      '/runtimes/mastra/agent',
      '/runtimes/mastra/agent',
    ]);
    // The protocol's own resume entry, keyed by the interrupt the run ended
    // with; the Mastra bridge reopens the suspended tool from it.
    expect(requests[1].body.resume).toEqual([
      {
        interruptId: `${requests[0].body.runId}::call_Foj4SpskZ2aqeqPgqsm4FYq1`,
        status: 'resolved',
        payload: { approved },
      },
    ]);
    expect(requests[1].body.forwardedProps).toEqual({});
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Approval' })).toBeNull()
    );
  }
);
