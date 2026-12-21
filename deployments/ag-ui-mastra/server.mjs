// AG-UI HTTP/SSE hosting service for Mastra agents (Lane B).
//
// Upstream @ag-ui/mastra ships NO plain AG-UI HTTP endpoint — only the
// in-process `MastraAgent` bridge and a mount for its own chat frontend
// runtime. This hand-written service is the missing piece: it subscribes to
// `MastraAgent.run(input)` (the raw AG-UI event Observable) and encodes each
// event as an SSE `data: {json}` frame — exactly what @ag-ui/client's
// HttpAgent consumes, and exactly what the Python lane's FastAPI bridges
// emit for the other runtimes.
//
// Behavior contract mirrors deployments/ag-ui-dev/server.py:
// - `GET /ok` is unauthenticated (health checks).
// - Every other route requires `X-Internal-Token` === AG_UI_INTERNAL_TOKEN,
//   else a clean `401 {"detail":"unauthorized"}`.
// - Topics are served at `POST /agent/<topic>`.
// - An Observable error becomes a RUN_ERROR frame on the stream, not a
//   dropped socket.
import http from 'node:http';
import { mkdirSync, existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { MastraAgent } from '@ag-ui/mastra';
import { createMastra } from './agents.mjs';
import { createSubagentInjector, createBridgeCapability } from './subagent-emitter.mjs';
import { withDelegationTee } from './streaming-tee.mjs';
import { beginTurn } from './edit-truncation.mjs';

// Process-wide, so the stand-down latch survives across runs: once the
// installed @ag-ui/mastra is seen emitting SUBAGENT_* itself, every later run
// starts already retired instead of re-learning (and double-emitting) each time.
const bridgeCapability = createBridgeCapability();

const AG_UI_INTERNAL_TOKEN = process.env.AG_UI_INTERNAL_TOKEN;
if (!AG_UI_INTERNAL_TOKEN) {
  // Same boot contract as ag-ui-dev's `os.environ["AG_UI_INTERNAL_TOKEN"]`:
  // refuse to start unauthenticated rather than serve an open OpenAI proxy.
  console.error('AG_UI_INTERNAL_TOKEN is not set; refusing to start.');
  process.exit(1);
}

// Suspend/resume snapshots and agent memory live in LibSQL file storage.
// On Railway this path MUST be on a mounted volume (e.g. /data) or resume
// breaks across restarts/redeploys — see README.md.
const DB_PATH = resolve(
  process.env.AG_UI_MASTRA_DB_PATH ?? new URL('./data/mastra.db', import.meta.url).pathname,
);
mkdirSync(dirname(DB_PATH), { recursive: true });

const mastra = createMastra(`file:${DB_PATH}`);

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

// #region sse-frame
/** One SSE frame per AG-UI event — the wire shape @ag-ui/client parses. */
function sseFrame(event) {
  return `data: ${JSON.stringify(event)}\n\n`;
}
// #endregion

export function createAgUiServer() {
  return http.createServer(async (req, res) => {
    const path = (req.url ?? '').split('?')[0];

    // #region route-contract
    if (req.method === 'GET' && path === '/ok') {
      json(res, 200, { ok: true });
      return;
    }

    if (req.headers['x-internal-token'] !== AG_UI_INTERNAL_TOKEN) {
      json(res, 401, { detail: 'unauthorized' });
      return;
    }

    const match = /^\/agent\/([a-z0-9_-]+)$/.exec(path);
    if (!match || req.method !== 'POST') {
      json(res, 404, { detail: 'not found' });
      return;
    }

    const topic = match[1];
    let agent;
    try {
      agent = mastra.getAgent(topic);
    } catch {
      agent = undefined;
    }
    if (!agent) {
      json(res, 404, { detail: `no such topic: ${topic}` });
      return;
    }
    // #endregion

    let body = '';
    for await (const chunk of req) body += chunk;
    let input;
    try {
      input = JSON.parse(body);
    } catch {
      json(res, 400, { detail: 'invalid JSON body' });
      return;
    }

    // An edit or a regenerate replaces its turn: drop from memory what the
    // request dropped and put working memory back as it was before. `rewound`
    // is that restored state. The bridge writes the request's state into
    // working memory before the run, and the client still holds what the
    // replaced turns wrote, so the run gets the restored state and the client
    // is told it first.
    let rewound;
    try {
      rewound = (await beginTurn(agent, input)).state;
      if (rewound !== undefined) input = { ...input, state: rewound };
    } catch (err) {
      json(res, 500, { detail: `memory: ${String(err?.message ?? err)}` });
      return;
    }

    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });

    // #region run-and-stream
    // One injector per run with two inputs, both writing through the same
    // SSE frame writer:
    // - `chunk()`: raw Mastra fullStream chunks observed through the stream
    //   tee BEFORE the bridge processes them — the eager TOOL_CALL_* +
    //   SUBAGENT_STARTED on the delegation `tool-call`, the child's
    //   attributed TEXT_MESSAGE_* deltas from `tool-output`, and
    //   SUBAGENT_FINISHED/ERROR on `tool-result`.
    // - `eventsFor()`: the bridge's own AG-UI events, with its later buffered
    //   TOOL_CALL_START/ARGS/END copies for a synthesized id dropped.
    const injector = createSubagentInjector(bridgeCapability);
    const write = (event) => res.write(sseFrame(event));
    const observe = (chunk) => {
      for (const e of injector.chunk(chunk)) write(e);
    };

    // A fresh bridge per request: MastraAgent carries per-run state.
    // resourceId scopes Mastra memory (threads live under a resource);
    // keying it by AG-UI threadId gives per-conversation memory. The bridge
    // receives the teed agent; it is otherwise unmodified.
    const bridge = new MastraAgent({
      agentId: topic,
      agent: withDelegationTee(agent, observe),
      resourceId: input.threadId,
    });

    // The examples send the original Mastra command. Bridge 2.x accepts
    // AG-UI resume entries keyed by the suspended run and tool call.
    const command = input.forwardedProps?.command;
    const pending = command?.interruptEvent;
    if (
      input.resume === undefined &&
      typeof pending?.runId === 'string' && pending.runId &&
      typeof pending.toolCallId === 'string' && pending.toolCallId &&
      command.resume !== undefined
    ) {
      input = {
        ...input,
        resume: [{
          interruptId: `${pending.runId}::${pending.toolCallId}`,
          status: 'resolved',
          payload: command.resume,
        }],
      };
    }
    const sub = bridge.run(input).subscribe({
      next: (event) => {
        // Preserve the notice older clients read before the terminal outcome.
        if (event.type === 'RUN_FINISHED' && event.outcome?.type === 'interrupt') {
          for (const interrupt of event.outcome.interrupts) {
            const data = interrupt.metadata?.mastra;
            if (data?.type === 'mastra_suspend') {
              write({
                type: 'CUSTOM',
                name: 'on_interrupt',
                value: JSON.stringify({ ...data, toolCallId: interrupt.toolCallId, subagentRunId: interrupt.subagentRunId }),
              });
            }
          }
        }
        for (const e of injector.eventsFor(event)) write(e);
        if (rewound !== undefined && event.type === 'RUN_STARTED')
          write({ type: 'STATE_SNAPSHOT', snapshot: rewound });
      },
      error: (err) => {
        // Map failures into the protocol instead of killing the socket:
        // the client finalizes the run as an error rather than hanging.
        const runError = { type: 'RUN_ERROR', message: String(err?.message ?? err) };
        for (const e of injector.eventsFor(runError)) write(e);
        res.end();
      },
      complete: () => {
        res.end();
      },
    });

    req.on('close', () => sub.unsubscribe());
    // #endregion
  });
}

// Start listening only when run directly (`node server.mjs`) — tests import
// createAgUiServer() and bind an ephemeral port instead.
const invokedDirectly =
  process.argv[1] !== undefined &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  const PORT = process.env.PORT ? Number(process.env.PORT) : 8321;
  createAgUiServer().listen(PORT, () => {
    console.log(`ag-ui-mastra listening on :${PORT} (db: ${DB_PATH})`);
  });
}
