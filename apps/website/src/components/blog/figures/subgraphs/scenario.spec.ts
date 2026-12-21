// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { subgraphsScenario as s, type Schema } from './scenario';

// A website spec may not import a lazy-loaded library statically.
const { createSession } = await import('@threadplane/langgraph');

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-08-27-langgraph-subgraphs-when-to-split.mdx');

/** A transport stream the test writes to one event at a time. */
function controlledStream() {
  const queue: object[] = [];
  let wake: (() => void) | undefined;
  let closed = false;
  const iterator: AsyncIterableIterator<object> = {
    [Symbol.asyncIterator]: () => iterator,
    async next() {
      while (!queue.length && !closed) await new Promise<void>((resolve) => (wake = resolve));
      return queue.length ? { value: queue.shift() as object, done: false } : { value: undefined, done: true };
    },
    async return() {
      closed = true;
      return { value: undefined, done: true };
    },
  };
  return {
    iterator,
    push(event: object) {
      queue.push(event);
      wake?.();
    },
    close() {
      closed = true;
      wake?.();
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

async function replay(schema: Schema) {
  const stream = controlledStream();
  let payload: { messages: { id: string }[] } | undefined;
  // The example's own setting: only the answer node writes to the transcript.
  const session = createSession({
    assistantId: 'subgraphs',
    threadId: 'thread',
    transcriptNodeNames: ['answer'],
    transport: {
      stream: (_assistant: string, _thread: string, body: unknown) => {
        payload = body as typeof payload;
        return stream.iterator;
      },
    } as never,
  });
  const seen: { status: string; transcript: { role: string; text: string }[]; subagents: string }[] = [];
  const snap = () => {
    const snapshot = session.getSnapshot();
    const [child] = snapshot.subagents ?? [];
    seen.push({
      status: snapshot.status,
      transcript: snapshot.messages.map((message) => ({ role: message.role, text: String(message.content) })),
      subagents: child ? `${child.name} · ${child.status} · ${child.messages.length} message` : 'none',
    });
  };
  const done = session.submit(s.question);
  await settle();
  snap();
  const human = { type: 'human', id: payload?.messages[0].id, content: s.question };
  const brief = { type: 'ai', id: 'brief', content: s.brief };
  const answer = { type: 'ai', id: 'answer', content: s.answer };
  const shared = schema === 'shared';
  const frames = [
    { type: 'values', data: { messages: [human], research_topic: s.topic, research_brief: '' } },
    {
      type: 'messages|research:1',
      messages: [{ type: 'AIMessageChunk', id: 'brief', content: s.brief }],
      messageMetadata: { langgraph_node: 'research' },
    },
    {
      type: 'values|research:1',
      data: shared ? { messages: [brief] } : { research_topic: s.topic, research_brief: s.brief },
    },
    {
      type: 'values',
      data: shared ? { messages: [human, brief] } : { messages: [human], research_topic: s.topic, research_brief: s.brief },
    },
    {
      type: 'messages',
      messages: [{ type: 'AIMessageChunk', id: 'answer', content: s.answer }],
      messageMetadata: { langgraph_node: 'answer' },
    },
    {
      type: 'values',
      data: shared ? { messages: [human, brief, answer] } : { messages: [human, answer], research_topic: s.topic, research_brief: s.brief },
    },
  ];
  for (const frame of frames) {
    stream.push(frame);
    await settle();
    snap();
  }
  stream.close();
  const outcome = await done;
  snap();
  await session.dispose();
  return { seen, outcome };
}

describe('subgraphs post: Figure 1', () => {
  it.each(['own', 'shared'] as const)('matches the real LangGraph session (%s schema)', async (schema) => {
    const { seen, outcome } = await replay(schema);
    expect(outcome).toBe('success');
    expect(seen).toEqual(
      s.steps.map((step) => ({ status: step.status, transcript: step.transcript[schema], subagents: step.subagents })),
    );
  });

  it("uses the cockpit example's graph and recorded fixtures", () => {
    const graph = read('cockpit/langgraph/subgraphs/python/src/graph.py');
    expect(graph).toContain('parent_graph.add_node("research", compiled_research)');
    expect(graph).toMatch(/class ResearchState\(TypedDict\):[\s\S]*?research_topic: str\n\s+research_brief: str\n/);
    expect(graph).toContain('Child graph state — deliberately has no `messages` key.');
    const fixtures = JSON.parse(read('cockpit/langgraph/subgraphs/angular/e2e/fixtures/subgraphs.json')).fixtures;
    const response = (system: string) =>
      fixtures.find((entry: { match: { systemMessage?: string; userMessage?: string } }) =>
        entry.match.systemMessage === system && entry.match.userMessage === 'LangGraph checkpointing',
      ).response.content;
    expect(response('Research Subgraph')).toBe(s.brief);
    expect(response('Orchestrator Agent')).toBe(s.answer);
    expect(fixtures[0].response.content.topic).toBe(s.topic);
    expect(read('cockpit/langgraph/subgraphs/angular/src/app/subgraphs.component.ts')).toContain(`value: '${s.question}'`);
    expect(read('cockpit/langgraph/subgraphs/angular/src/app/app.config.ts')).toContain("transcriptNodeNames: ['answer']");
    expect(read('cockpit/langgraph/subgraphs/angular/e2e/subgraphs.spec.ts')).toContain(`const BRIEF_MARKER = '${s.briefMarker}';`);
    expect(s.brief).toContain(s.briefMarker);
  });
});

/**
 * Runs one child under `tools:7` through the real LangGraph session, with the
 * first `calls` of the figure's task calls in flight, and returns the child's
 * `subagents()` entry: the session's `delegation-projection` decides it.
 */
async function relate(options: {
  calls: number;
  binding?: string | null;
  firstMessage?: string | null;
  toolName?: string;
  subagentToolNames?: string[];
}) {
  const calls = s.calls.slice(0, options.calls).map((call) => ({
    id: call.id,
    name: options.toolName ?? 'task',
    args: { subagent_type: call.type, description: call.description },
  }));
  const events: object[] = [
    { type: 'values', data: { messages: [{ type: 'ai', id: 'plan', content: '', tool_calls: calls }] } },
    ...(options.binding
      ? [{ type: 'custom', data: { type: 'threadplane.subagent_binding', namespace: 'tools:7', tool_call_id: options.binding } }]
      : []),
    {
      type: 'values|tools:7',
      data: {
        messages: [
          ...(options.firstMessage ? [{ type: 'human', id: 'task', content: options.firstMessage }] : []),
          { type: 'ai', id: 'child-answer', content: 'Done' },
        ],
      },
    },
  ];
  const session = createSession({
    assistantId: 'agent',
    threadId: 'thread',
    ...(options.subagentToolNames ? { subagentToolNames: options.subagentToolNames } : {}),
    transport: {
      async *stream() {
        yield* events;
      },
    } as never,
  });
  try {
    await session.submit('Plan my trip');
    const [child] = session.getSnapshot().subagents ?? [];
    return child;
  } finally {
    await session.dispose();
  }
}

describe('subgraphs post: Figure 2', () => {
  it.each(s.attributions.map((a) => [a.id, a] as const))('%s relates the child as the real session does', async (_, a) => {
    const child = await relate(a);
    expect(child.toolCallId ?? null).toBe(a.relatedTo);
    // The card and the chip are what the session produced, not what the scenario expects.
    expect(a.card).toBe(`${child.name} · ${child.description ?? 'no tool call'}`);
    const first = child.messages[0];
    const evidence = a.binding
      ? `binding → ${child.toolCallId}`
      : first?.role === 'user'
        ? `first message: ${first.content}`
        : null;
    expect(a.chip).toBe(evidence);
  });

  it('relates a child whose first message contains one call’s description (rung 2)', async () => {
    const child = await relate({ calls: 2, firstMessage: `Plan the ${s.calls[1].description} trip in detail` });
    expect(child.toolCallId).toBe('call-2');
  });

  it('takes the first call when the task text fits both (rung 2 guesses)', async () => {
    const child = await relate({ calls: 2, firstMessage: 'LAX to JFK' });
    expect(s.calls.every((call) => call.description.includes('LAX to JFK'))).toBe(true);
    expect(child.toolCallId).toBe(s.calls[0].id);
  });

  it('relates nothing for a tool the session does not know starts a child', async () => {
    const child = await relate({ calls: 2, binding: 'call-2', toolName: 'research' });
    expect(child.toolCallId).toBeUndefined();
  });

  it('relates it once the chat example’s tool name is configured, as that example does', async () => {
    expect(read('examples/chat/angular/src/app/shell/demo-session.ts')).toContain("export const SUBAGENT_TOOL_NAMES = ['research'] as const;");
    const child = await relate({ calls: 2, binding: 'call-2', toolName: 'research', subagentToolNames: ['research'] });
    expect(child.toolCallId).toBe('call-2');
    expect(post).toContain("so it sets `subagentToolNames: ['research']`");
  });

  it('follows the order the library documents', () => {
    const delegation = read('libs/langgraph/src/runtime/delegation-projection.ts');
    expect(delegation).toContain("const description = args?.['description'];");
    expect(delegation).toContain("'task',");
  });
});

describe('subgraphs post: claims about the library', () => {
  it('asks the SDK for subgraph streams by default', () => {
    expect(read('libs/langgraph/src/runtime/fetch-stream.transport.ts')).toContain('streamSubgraphs: streamSubgraphs ?? true,');
  });

  it('never takes a namespaced event as the end of the run', () => {
    expect(read('libs/langgraph/src/runtime/stream-projection.ts')).toMatch(
      /if \(\(event\.namespace\?\.length \?\? 0\) > 0 \|\| event\.type\.includes\('\|'\)\)\s+return \{ state, projection \};/,
    );
  });

  it('relates a child to its tool call by announced binding first', () => {
    const delegation = read('libs/langgraph/src/runtime/delegation-projection.ts');
    expect(delegation).toContain("'threadplane.subagent_binding'");
    expect(delegation).toContain('exactly one unbound call is still pending or running');
    expect(read('libs/langgraph/src/runtime/create-session.ts')).toContain("The backend's statement outranks inference but never rewrites it.");
  });

  it("quotes the repo's graphs as they are", () => {
    const chat = read('examples/chat/python/src/graph.py');
    expect(chat).toContain('announce_subagent(config, tool_call_id)');
    expect(chat).toContain('research_subgraph.ainvoke({"topic": topic, "messages": []})');
    const agui = read('cockpit/ag-ui/subagents/python/src/graph.py');
    expect(agui).toContain('adispatch_custom_event');
    expect(agui).not.toMatch(/\.compile\(\)\s*\n.*add_node\("research"/);
    const example = read('examples/ag-ui/python/src/graph.py');
    expect(example).toContain('_RESEARCH_MAX_ITERATIONS = 1');
    expect(example).toMatch(/add_conditional_edges\(\s*"agent"/);
    expect(example).toContain('def lookup(');
  });

  it("shows the example's code line for line", () => {
    const graph = read('cockpit/langgraph/subgraphs/python/src/graph.py');
    const code = /```python\n([\s\S]*?)\n```/.exec(post)?.[1] ?? '';
    const lines = code.split('\n').map((line) => line.trim()).filter(Boolean);
    expect(lines.length).toBeGreaterThan(5);
    for (const line of lines) expect(graph, line).toContain(line);
    expect(post).toContain('`announce_subagent(config, tool_call_id)`');
    expect(post).toContain('`threadplane.subagent_binding`');
    expect(read('cockpit/ag-ui/subagents/python/src/graph.py')).toMatch(/async def task\(\n\s+role: Literal\["research", "booking", "itinerary"\]/);
  });

  it('names nothing that no longer exists', () => {
    expect(post).not.toMatch(/SubagentTracker|tracker/i);
    expect(post).toContain('`streamSubgraphs`');
    expect(post).toContain('`graph.stream(..., subgraphs=True)`');
  });
});
