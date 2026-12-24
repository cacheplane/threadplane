// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { replayAgUi, settle, type AgUiEvent } from '../testing/replay-ag-ui';
import capture from './capture.json';
import { fullstackScenario as s, type MistakeId, type Screen } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-05-21-build-fullstack-agentic-angular-apps-using-ag-ui.mdx');
const recorded = capture.events as AgUiEvent[];
const stop = (id: string) => s.stops.find((item) => item.id === id)?.code ?? '';

const isText = ({ type }: AgUiEvent) => type === 'TEXT_MESSAGE_CONTENT';

/** The recorded stream as each server would have sent it. */
const servers: Record<MistakeId, () => AgUiEvent[]> = {
  recorded: () => recorded,
  ids: () => {
    let count = 0;
    return recorded.flatMap((event) => {
      if (event.type === 'TEXT_MESSAGE_START' || event.type === 'TEXT_MESSAGE_END') return [];
      if (!isText(event)) return [event];
      const messageId = `reply-${(count += 1)}`;
      return [
        { type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' },
        { ...event, messageId },
        { type: 'TEXT_MESSAGE_END', messageId },
      ];
    });
  },
  order: () => {
    const events = [...recorded];
    const first = events.findIndex(isText);
    [events[first], events[first + 1]] = [events[first + 1], events[first]];
    return events;
  },
  start: () => recorded.filter(({ type }) => type !== 'TEXT_MESSAGE_START'),
  finish: () => recorded.filter(({ type }) => type !== 'RUN_FINISHED'),
};

/** The chat before the first snapshot arrives, and once the stream has closed. */
async function watch(events: AgUiEvent[]): Promise<{ streaming: Screen; ended: Screen; outcome: string }> {
  const run = await replayAgUi([{ request: capture.request, events }]);
  const done = run.session.submit(s.question);
  await settle();
  const screen = (): Screen => {
    const { messages, error } = run.session.getSnapshot();
    return { rows: messages.slice(1).map(({ content }) => String(content)), error: error?.message ?? null };
  };
  await run.send(0, events.findIndex(({ type }) => type.endsWith('_SNAPSHOT')));
  const streaming = screen();
  // A session that has failed the run closes the stream itself.
  await run.end(0).catch(() => undefined);
  const outcome = await done;
  const ended = screen();
  await run.session.dispose();
  return { streaming, ended, outcome };
}

describe('full-stack AG-UI figures scenario', () => {
  // The first import transforms the whole library; give it room once.
  beforeAll(() => import('@threadplane/ag-ui'), 60_000);

  it.each(s.mistakes.map((mistake) => [mistake.id, mistake] as const))(
    'the %s server leaves the chat the figure shows',
    async (id, { streaming, ended }) => {
      const seen = await watch(servers[id]());
      expect({ streaming: seen.streaming, ended: seen.ended }).toEqual({ streaming, ended });
      expect(seen.outcome).toBe({ recorded: 'success', ids: 'success', order: 'success', start: 'error', finish: 'interrupted' }[id]);
    },
  );

  it('shortens each server’s events without changing their order', () => {
    const replyId = recorded.find(({ type }) => type === 'TEXT_MESSAGE_START')?.['messageId'];
    const name = (id: unknown) => (id === replyId ? 'reply' : String(id));
    const line = (event: AgUiEvent) => {
      if (event.type === 'TEXT_MESSAGE_START') return `TEXT_MESSAGE_START ${name(event['messageId'])}`;
      if (isText(event)) return `TEXT_MESSAGE_CONTENT ${name(event['messageId'])} ${JSON.stringify(event['delta'])}`;
      if (event.type === 'MESSAGES_SNAPSHOT')
        return `MESSAGES_SNAPSHOT ${name((event['messages'] as { id: string }[]).at(-1)?.id)}`;
      return event.type;
    };
    for (const mistake of s.mistakes) {
      const sent = [...servers[mistake.id]().map(line), 'stream closes'];
      let at = -1;
      for (const { event, detail } of mistake.events) {
        at = sent.indexOf(detail ? `${event} ${detail}` : event, at + 1);
        expect(at, `${mistake.id}: ${event} ${detail}`).toBeGreaterThan(-1);
      }
      expect(mistake.events.some(({ wrong }) => wrong)).toBe(mistake.id !== 'recorded');
    }
  });

  it('shows the recorded request, events and result at each stop', async () => {
    expect(JSON.parse(stop('post'))).toEqual(capture.request);
    const detail = (event: AgUiEvent) => {
      if (event.type === 'TEXT_MESSAGE_START') return String(event['role']);
      if (isText(event)) return JSON.stringify(event['delta']);
      if (event.type.startsWith('STEP_')) return String(event['stepName']);
      if (event.type === 'MESSAGES_SNAPSHOT') return `${(event['messages'] as unknown[]).length} messages`;
      return '';
    };
    expect(stop('events').split('\n').map((line) => line.replace(/\s{2,}/, ' '))).toEqual(
      recorded.map((event) => `${event.type} ${detail(event)}`.trim()),
    );
    const ids = recorded.flatMap((event) => (event.type.startsWith('TEXT_MESSAGE') ? [event['messageId']] : []));
    expect(ids).toHaveLength(8);
    expect(new Set(ids).size).toBe(1);
    const node = read('cockpit/ag-ui/streaming/python/src/graph.py').replace(/ {8}"""[\s\S]*?"""\n/, '').replace(/^ {4}/gm, '');
    expect(node).toContain(stop('graph'));

    const run = await replayAgUi([capture]);
    const done = run.session.submit(s.question);
    expect(run.session.getSnapshot()).toMatchObject({ status: 'running', messages: [{ content: s.question }] });
    await settle();
    await run.end(0);
    expect(await done).toBe('success');
    const { status, messages } = run.session.getSnapshot();
    expect(stop('signals')).toContain(`'${status}'`);
    expect(stop('signals')).toContain(`// ${messages.length}`);
    expect(stop('signals')).toContain(`'${messages[1].content}'`);
    expect(stop('submit')).toContain(`agent.submit('${s.question}')`);
  });

  it('serves the graph with the example’s agent, which keeps Regenerate and Edit from repeating a turn', () => {
    const server = read('cockpit/ag-ui/streaming/python/src/server.py');
    const shown = post.match(/```python\n([\s\S]*?)\n```/)?.[1] ?? '';
    for (const line of ['from .edit_forking_agent import EditForkingAgent', 'add_langgraph_fastapi_endpoint(app, agent, path="/agent")']) {
      expect(server).toContain(line);
      expect(shown).toContain(line);
    }
    expect(shown).toContain('EditForkingAgent(name="chat", graph=graph, emit_raw_events=False)');
  });

  it('matches the post', () => {
    for (const text of ['<RoundTripFigure />', '<ServerMistakesFigure />', s.question, `**Threadplane ${s.threadplaneVersion}**`])
      expect(post).toContain(text);
  });
});
