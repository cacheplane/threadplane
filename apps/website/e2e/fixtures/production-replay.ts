import type { BrowserContext, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Read the same test data as the Angular examples without importing another
// application into the Website project.
function recordings<T = string>(example: string, file = 'hi') {
  const path = join(
    __dirname,
    '../../../..',
    example,
    'angular/e2e/fixtures',
    file + '.json'
  );
  return JSON.parse(readFileSync(path, 'utf8')).fixtures as {
    match: {
      userMessage: string;
      responseFormat?: string;
      hasToolResult?: boolean;
      toolResultContains?: string;
    };
    response: {
      content: T;
      toolCalls?: {
        name: string;
        arguments: { site: string; nights: number };
      }[];
    };
  }[];
}

export const [chatGreeting] = recordings('examples/chat');
export const [agUiGreeting] = recordings('examples/ag-ui');
const refunds = recordings<{ customer_id: string }>(
  'cockpit/ag-ui/interrupts',
  'interrupts'
);
const mastra = recordings('cockpit/runtimes/mastra', 'mastra');

interface Origins {
  website: string;
  examples: string;
  demo: string;
  agUi: string;
}

type Reply = Parameters<Route['fulfill']>[0];
const threadId = '00000000-0000-4000-8000-000000000001';
const threadPath = `/api/threads/${threadId}`;
const runPath = `${threadPath}/runs/fixture-run`;
const checkpoint = {
  thread_id: threadId,
  checkpoint_ns: '',
  checkpoint_id: 'final',
};

function chatStream(human: unknown): Reply {
  const message = {
    type: 'ai',
    id: 'reply',
    content: chatGreeting.response.content,
  };
  const values = { messages: [human, message] };
  const final = {
    config: { configurable: checkpoint },
    values,
    next: [],
    tasks: [],
  };
  return {
    contentType: 'text/event-stream',
    headers: { 'content-location': runPath },
    body:
      `event: messages\ndata: ${JSON.stringify([
        message,
        { langgraph_node: 'agent' },
      ])}\n\n` +
      `event: values\ndata: ${JSON.stringify(values)}\n\n` +
      `event: checkpoints\ndata: ${JSON.stringify(final)}\n\n`,
  };
}

interface AgentInput {
  threadId: string;
  runId: string;
  messages: { role: string; content: string }[];
  resume?: {
    interruptId: string;
    status: string;
    payload: { approved: boolean };
  }[];
  forwardedProps?: { command?: { resume?: { approved: boolean } } };
}

function textEvents(delta: string, messageId: string) {
  return [
    { type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId, delta },
    { type: 'TEXT_MESSAGE_END', messageId },
  ];
}

const refundPath = '/ag-ui/interrupts/agent';
const reservationPath = '/runtimes/mastra/agent';
const toolCallId = 'reservation';

// The aimock fixtures describe model replies. The deployed clients see AG-UI
// frames, with a new run identity even when answering an existing interrupt.
function agentStream(
  { threadId, runId }: AgentInput,
  events: unknown[],
  outcome?: unknown
): Reply {
  const frames = [
    { type: 'RUN_STARTED', threadId, runId },
    ...events,
    { type: 'RUN_FINISHED', threadId, runId, outcome },
  ];
  return {
    contentType: 'text/event-stream',
    body: frames.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
  };
}

function interrupt(path: string, input: AgentInput, prompt: string) {
  const notice = (data: unknown) => ({
    type: 'CUSTOM',
    name: 'on_interrupt',
    value: JSON.stringify(data),
  });
  // The Python bridge sends only a custom notice. Mastra also publishes a
  // native interrupt outcome, answered through the top-level resume field.
  if (path === refundPath) {
    const draft = refunds.find(
      ({ match }) => match.responseFormat && match.userMessage === 'cus_a8x2k'
    )?.response.content;
    if (!draft || !prompt.includes(draft.customer_id)) return;
    return agentStream(input, [notice({ kind: 'refund_approval', ...draft })]);
  }
  const call = mastra.find(
    ({ match }) =>
      match.userMessage === 'reserve' && match.hasToolResult === false
  )?.response.toolCalls?.[0];
  if (!call || !prompt.includes(call.arguments.site)) return;
  const args = call.arguments;
  const metadata = {
    type: 'mastra_suspend',
    runId: input.runId,
    toolName: call.name,
    args,
    suspendPayload: { ...args, total_usd: args.nights * 45 },
  };
  return agentStream(input, [notice({ ...metadata, toolCallId })], {
    type: 'interrupt',
    interrupts: [
      {
        id: `${input.runId}::${toolCallId}`,
        reason: 'mastra:tool_suspend',
        toolCallId,
        metadata: { mastra: metadata },
      },
    ],
  });
}

function answer(path: string, input: AgentInput, sourceRunId: string) {
  const { runId, resume, forwardedProps } = input;
  const command = forwardedProps?.command;
  if (path === refundPath) {
    const approved = command?.resume?.approved;
    if (resume || typeof approved !== 'boolean') return;
    const reply = approved
      ? 'Refund of $47.50 issued to `cus_a8x2k`. Refund ID: `re_demo__a8x2k`.'
      : 'Refund cancelled by operator. No charge issued.';
    return agentStream(input, textEvents(reply, runId));
  }
  const decision = resume?.[0];
  if (
    resume?.length !== 1 ||
    command ||
    decision?.interruptId !== `${sourceRunId}::${toolCallId}` ||
    decision.status !== 'resolved' ||
    typeof decision.payload?.approved !== 'boolean'
  )
    return;
  const result = decision.payload.approved
    ? 'Reserved North Pines for 2 night(s) — total $90. Confirmation TP-0288.'
    : 'Reservation for North Pines was declined by the user. Nothing was booked.';
  const reply = mastra.find(
    ({ match }) =>
      match.toolResultContains && result.includes(match.toolResultContains)
  )?.response.content;
  if (!reply) return;
  return agentStream(input, [
    {
      type: 'TOOL_CALL_RESULT',
      messageId: 'result',
      toolCallId,
      role: 'tool',
      content: JSON.stringify(result),
    },
    ...textEvents(reply, runId),
  ]);
}

function agentReplay() {
  let pending: { threadId: string; runId: string; path: string } | undefined;
  return (path: string, input: AgentInput): Reply | undefined => {
    if (!input?.threadId || !input.runId) return;
    const { threadId, runId, messages } = input;
    if (pending) {
      if (
        pending.threadId !== threadId ||
        pending.path !== path ||
        pending.runId === runId
      )
        return;
      const reply = answer(path, input, pending.runId);
      if (reply) pending = undefined;
      return reply;
    }
    const message = Array.isArray(messages) && messages.at(-1);
    if (
      input.resume ||
      input.forwardedProps?.command ||
      !message ||
      message.role !== 'user' ||
      typeof message.content !== 'string'
    )
      return;
    if (path === '/agent') {
      if (message.content !== agUiGreeting.match.userMessage) return;
      return agentStream(
        input,
        textEvents(agUiGreeting.response.content, runId)
      );
    }
    const reply = interrupt(path, input, message.content);
    if (reply) pending = { threadId, runId, path };
    return reply;
  };
}

/**
 * A browser can spend the deployed service's provider credentials even if
 * the runner has none. Only page reads can leave this context. APIRequestContext
 * remains separate for the real health, origin and body-size probes.
 */
export async function installProductionReplay(
  context: BrowserContext,
  hosts: Origins
) {
  const blocked: string[] = [];
  const origins = new Set(Object.values(hosts));
  const replay = agentReplay();
  await context.routeWebSocket('**/*', (socket) => {
    blocked.push('WebSocket');
    return socket.close();
  });
  await context.route('**/*', async (route) => {
    const request = route.request();
    const { origin, pathname } = new URL(request.url());
    const method = request.method();
    const read = method === 'GET' || method === 'HEAD';
    const endpoint = /^\/(api|v1|threads)(\/|$)|\/(agent|runs)(\/|$)/.test(
      pathname
    );
    if (method === 'POST' && pathname === '/api/ingest' && origins.has(origin))
      return route.fulfill({ status: 204 });
    if (
      origin === hosts.website &&
      (pathname.startsWith('/ingest/') ||
        pathname === '/api/growth/collect/v1/website')
    )
      return route.fulfill({ status: 204 });
    if (read && !endpoint && origins.has(origin)) return route.fallback();

    // The chat/threads sidebar loads its directory as soon as it mounts.
    if (method === 'POST' && origin === hosts.examples) {
      if (pathname === '/api/threads/search')
        return route.fulfill({ json: [] });
      if (pathname === '/api/store/items/search')
        return route.fulfill({ json: { items: [] } });
    }
    if (method === 'GET' && origin === hosts.demo && pathname === threadPath) {
      return route.fulfill({
        json: { thread_id: threadId, metadata: {}, status: 'idle' },
      });
    }
    if (method === 'GET' && origin === hosts.demo && pathname === runPath) {
      return route.fulfill({
        json: { thread_id: threadId, run_id: 'fixture-run', status: 'success' },
      });
    }
    if (method === 'POST' && origin === hosts.demo) {
      if (pathname === '/api/threads')
        return route.fulfill({ json: { thread_id: threadId } });
      if (
        pathname === '/api/threads/search' ||
        pathname === threadPath + '/history'
      )
        return route.fulfill({ json: [] });
      if (pathname === threadPath + '/state')
        return route.fulfill({ json: { checkpoint } });
      if (pathname === threadPath + '/runs/stream') {
        const body = request.postDataJSON();
        if (
          body.assistant_id === 'chat' &&
          body.input?.messages?.at(-1)?.content ===
            chatGreeting.match.userMessage
        )
          return route.fulfill(chatStream(body.input.messages.at(-1)));
      }
    }
    if (
      method === 'POST' &&
      ((origin === hosts.agUi && pathname === '/agent') ||
        (origin === hosts.examples &&
          [refundPath, reservationPath].includes(pathname)))
    ) {
      const reply = replay(pathname, request.postDataJSON());
      if (reply) return route.fulfill(reply);
    }

    // Ignore third-party static assets (e.g. fonts), but fail the smoke on
    // any unexpected send. Never include request bodies or query parameters.
    if (!read || endpoint) blocked.push(`${method} ${origin}${pathname}`);
    await route.abort('blockedbyclient');
  });
  return blocked;
}
