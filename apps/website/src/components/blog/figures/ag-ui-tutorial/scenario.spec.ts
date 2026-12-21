// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Test-only: the chat library's own record wording, checked against the figure.
import { approvalRecordText } from '../../../../../../../libs/angular/chat/src/lib/compositions/chat-approval-card/approval-records';
import { agUiScenario as s, catalog, type ToolName } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read(
  'apps/website/content/blog/2026-08-13-angular-chat-app-tutorial-with-ag-ui.mdx'
)
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');
const registry =
  /<ReadingListToolsFigure>\n\n```ts\n([\s\S]*?)\n```\n\n<\/ReadingListToolsFigure>/.exec(
    post
  )?.[1] ?? '';

type Message = {
  id: string;
  role: string;
  content?: string;
  toolCallId?: string;
  toolCalls?: { id: string; function: { name: string } }[];
};
type Input = {
  threadId: string;
  runId: string;
  messages: Message[];
  tools: { name: string }[];
};

/** What each run added, as the figure prints it. */
function sent(input: Input): string {
  const last = input.messages.at(-1);
  if (last?.role === 'user') return String(last.content);
  const call = input.messages
    .flatMap((message) => message.toolCalls ?? [])
    .find((item) => item.id === last?.toolCallId);
  return `${call?.function.name} result ${last?.content}`;
}

/**
 * A scripted backend: it asks for the tool the conversation calls for next,
 * and replies in words once the last tool in a chain has answered.
 */
function backend(requests: Input[]) {
  let calls = 0;
  return (async (_url: unknown, init?: { body?: unknown }) => {
    const input = JSON.parse(String(init?.body)) as Input;
    requests.push(input);
    const last = input.messages.at(-1);
    const asked = input.messages
      .flatMap((message) => message.toolCalls ?? [])
      .find((call) => call.id === last?.toolCallId);
    const next: ToolName | null =
      last?.role === 'user'
        ? last.content === s.save.ask
          ? 'add_link'
          : 'confirm_clear'
        : asked?.function.name === 'add_link'
        ? 'link_card'
        : null;
    const args: Record<ToolName, object> = {
      add_link: { title: s.link.title, url: s.link.url },
      link_card: s.link,
      confirm_clear: { reason: 'You asked to start over.' },
    };
    const reply = next
      ? {
          id: `a${requests.length}`,
          role: 'assistant',
          toolCalls: [
            {
              id: `c${++calls}`,
              type: 'function',
              function: { name: next, arguments: JSON.stringify(args[next]) },
            },
          ],
        }
      : { id: `a${requests.length}`, role: 'assistant', content: 'Done.' };
    const events = [
      { type: 'RUN_STARTED', threadId: input.threadId, runId: input.runId },
      { type: 'MESSAGES_SNAPSHOT', messages: [...input.messages, reply] },
      { type: 'RUN_FINISHED', threadId: input.threadId, runId: input.runId },
    ];
    return new Response(
      events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
      {
        headers: { 'content-type': 'text/event-stream' },
      }
    );
  }) as typeof fetch;
}

async function conversation(answer: 'cleared' | 'kept') {
  const requests: Input[] = [];
  let links = 0;
  // A lazy-loaded library: imported dynamically, as lint requires.
  const { createSession } = await import('@threadplane/ag-ui');
  const session = createSession(
    {
      url: 'https://reading-list.invalid/agent',
      threadId: 'reading-list',
      fetch: backend(requests),
    },
    {
      add_link: {
        description: 'Save a link.',
        parameters: {},
        handler: async () => ({ saved: ++links }),
      },
      // A view acknowledges itself when it renders; see the coordinator check below.
      link_card: {
        description: 'Show a link.',
        parameters: {},
        handler: async () => ({ shown: true }),
      },
      // An ask answers with the person's choice.
      confirm_clear: {
        description: 'Ask first.',
        parameters: {},
        handler: async () => {
          const removed = answer === 'cleared' ? links : 0;
          if (answer === 'cleared') links = 0;
          return { cleared: answer === 'cleared', removed };
        },
      },
    }
  );
  expect(await session.submit(s.save.ask)).toBe('success');
  expect(await session.submit(s.clear.ask)).toBe('success');
  await session.dispose();
  return requests;
}

describe('AG-UI tutorial figures scenario', () => {
  // The first import transforms the whole library; give it room once.
  beforeAll(() => import('@threadplane/ag-ui'), 60_000);

  it.each(['cleared', 'kept'] as const)(
    'the runs are what a real session sends when the person picks %s',
    async (answer) => {
      const requests = await conversation(answer);
      expect(requests.map(sent)).toEqual(
        [...s.runs, s.lastRun[answer]].map((run) => run.sent)
      );
      for (const input of requests)
        expect(input.tools.map((tool) => tool.name)).toEqual([...catalog]);
      expect(s.toolsLabel).toBe(`tools: ${catalog.join(', ')}`);
    }
  );

  it('says how each run ended', () => {
    const asked = (name: ToolName) => `Asked for ${name}`;
    expect(s.runs.map((run) => run.ended)).toEqual([
      asked('add_link'),
      asked('link_card'),
      'Replied',
      asked('confirm_clear'),
    ]);
    expect(s.lastRun.cleared.ended).toBe('Replied');
    expect(s.lastRun.kept.ended).toBe('Replied');
    expect(s.lastRun.cleared.sent).toBe(
      `confirm_clear result ${JSON.stringify(s.clear.result.cleared)}`
    );
    expect(s.lastRun.kept.sent).toBe(
      `confirm_clear result ${JSON.stringify(s.clear.result.kept)}`
    );
  });

  it('acknowledges a view the way the Angular chat does: once pending, not on render', () => {
    const coordinator = read(
      'libs/angular/chat/src/lib/client-tools/client-tools-coordinator.ts'
    );
    // The ack lives in an effect over the pending calls, keyed on the view kind.
    const ack =
      /effect\(\(\) => \{\n\s*for \(const tc of agent\.pendingClientTools\(\) \?\? \[\]\) \{([\s\S]*?)\n\s*\}\n\s*\}\);/.exec(
        coordinator
      )?.[1] ?? '';
    expect(ack).toContain("def.kind !== 'view'");
    expect(ack).toContain('{ ok: true, value: { shown: true } }');
    expect(ack).not.toMatch(/render/i);
    // Render events only ever settle an ask.
    const render =
      /handleRenderEvent\(agent: Agent, event: RenderEvent\): void \{[\s\S]*?\n {4}\},/.exec(
        coordinator
      )?.[0] ?? '';
    expect(render).toContain("registry[tc.name]?.kind === 'ask'");
    expect(render).not.toContain('shown');

    const view = s.tools.find((tool) => tool.id === 'link_card');
    expect(view?.result).toBe('{ "shown": true }');
    expect(view?.source).not.toMatch(/render/i);
    expect(view?.next).toContain('without waiting for the card');
  });

  it("lights up each tool's own lines in the post's registry", () => {
    const lines = registry.split('\n');
    expect(lines).toHaveLength(22);
    for (const tool of s.tools) {
      const helper = tool.kind.replace('()', '');
      expect(lines[tool.lines[0] - 1].trim()).toBe(`${tool.id}: ${helper}(`);
      expect(lines[(tool.lines.at(-1) ?? 0) - 1].trim()).toBe('),');
      expect(tool.lines).toEqual(
        Array.from({ length: 5 }, (_, index) => tool.lines[0] + index)
      );
    }
    expect(s.tools.map((tool) => tool.id)).toEqual([...catalog]);
  });

  it('labels the question the way the post and the chat library do', () => {
    expect(post).toContain(`title="${s.clear.title}"`);
    expect(post).toContain(`approveLabel="${s.clear.approve}"`);
    expect(post).toContain(`cancelLabel="${s.clear.cancel}"`);
    const label = /recordLabel="([^"]+)"/.exec(post)?.[1];
    expect(s.clear.record.cleared).toBe(
      approvalRecordText({ verdict: 'approved', label })
    );
    expect(s.clear.record.kept).toBe(
      approvalRecordText({ verdict: 'declined', label })
    );
    expect(post).toContain(
      'this.host.result({ cleared: true, removed: this.list.clear() })'
    );
    expect(post).toContain('this.host.result({ cleared: false, removed: 0 })');
  });

  it('pins the versions the client tools example runs, and the post installs them', () => {
    const requirements = read(
      'cockpit/ag-ui/client-tools/python/requirements.txt'
    );
    for (const [name, version] of Object.entries(s.pins)) {
      expect(requirements).toContain(`${name}==${version}`);
      expect(post).toContain(`${name}==${version}`);
    }
    expect(post).toContain(
      `@threadplane/angular@${s.threadplaneVersion} @threadplane/ag-ui@${s.threadplaneVersion}`
    );
    const graph = read('cockpit/ag-ui/client-tools/python/src/graph.py');
    expect(graph).toContain('bind_client_tools(_base_llm, [], state)');
    expect(post).toContain('bind_client_tools(llm, [], state)');
  });

  it("states the library's behaviour as the library has it", () => {
    const ledger = read('libs/ag-ui/src/runtime/client-tool-ledger.ts');
    expect(ledger).toMatch(
      /role: 'tool' as const,\s+toolCallId: id,\s+content,/
    );
    expect(post).toContain("`{ id, role: 'tool', toolCallId, content }`");
    const coordinator = read(
      'libs/angular/chat/src/lib/client-tools/client-tools-coordinator.ts'
    );
    expect(coordinator).toContain('const DEFAULT_MAX_CONTINUATION_TURNS = 10;');
    expect(post).toContain('stops after 10 follow-up runs per message');
  });

  it('matches the post', () => {
    expect(post).toContain('<ReadingListRunsFigure />');
    expect(post).toContain(
      `'Save a link to the reading list. Afterwards, show it with link_card.'`
    );
    expect(s.save.ask).toContain(s.link.url);
  });

  it('the figures render whole literals rather than building words around values', () => {
    for (const file of [
      'ReadingListRunsFigure.tsx',
      'ReadingListToolsFigure.tsx',
    ]) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, body]) => body)
        .filter(
          (body) =>
            body.includes('${') &&
            /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, ''))
        );
      expect(phrases, file).toEqual([]);
    }
  });
});
