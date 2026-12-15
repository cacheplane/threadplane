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
// replays a transcript recorded from a real Microsoft Agent Framework service.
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
const pause = recorded('maf-hitl-interrupt.sse');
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
                .replaceAll('thread-06-hitl-interrupt', body.threadId)
                .replaceAll('83caa76f-b177-4c68-9b2b-ad1be07589e5', body.runId)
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
    <button
      onClick={() => void agent.submit('Plan the task: build a birdhouse.')}
    >
      Ask
    </button>
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([true, false])(
  'shows the suspended tool and resumes Microsoft Agent Framework with approved: %s',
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
    expect(card.textContent).toContain('generate_task_steps');
    fireEvent.click(
      screen.getByRole('button', { name: approved ? 'Approve' : 'Decline' })
    );
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests.map(({ url }) => url)).toEqual([
      '/runtimes/microsoft-agent-framework/agent',
      '/runtimes/microsoft-agent-framework/agent',
    ]);
    // The protocol's own resume entry, keyed by the interrupt the run ended with.
    expect(requests[1].body.resume).toEqual([
      {
        interruptId: 'call_VlNsrwdW5hhp2G8Ufp6i8ueQ',
        status: 'resolved',
        payload: { approved },
      },
    ]);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Approval' })).toBeNull()
    );
  }
);
