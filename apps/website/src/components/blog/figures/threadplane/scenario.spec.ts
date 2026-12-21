import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { threadplaneScenario as s, trip } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
/** Folds line breaks so a quoted sentence matches wherever the source wraps it. */
const folded = (path: string) => read(path).replace(/\s+/g, ' ');
const post = read('apps/website/content/blog/2026-12-14-what-is-a-threadplane.mdx').split('\n---\n').slice(1).join('\n---\n');
const quickstart = read('apps/website/content/docs/react/langgraph/getting-started/quickstart.mdx');
const session = read('libs/core/src/contracts/agent-session.ts');
const snapshot = read('libs/core/src/contracts/agent-snapshot.ts');

/** The trip graph's answer to the nth question in a thread, as its graph.py computes it. */
const graphAnswer = (n: number) => `Suggestion ${n}: ${n === 1 ? "Powell's Books" : 'Cannon Beach'}.`;

describe('the shared trip planner', () => {
  it('is the React LangGraph quickstart graph', () => {
    expect(quickstart).toContain('stop = "Powell\'s Books" if len(questions) == 1 else "Cannon Beach"');
    expect(quickstart).toContain('answer = f"Suggestion {len(questions)}: {stop}."');
    expect(quickstart).toContain('questions = [m for m in state["messages"] if m.type == "human"]');
    expect(quickstart).toContain(`"graphs": { "${trip.assistantId}": "./graph.py:graph" }`);
    expect(quickstart).toContain(`apiUrl: '${trip.apiUrl}'`);
    for (const question of trip.questions) expect(quickstart).toContain(`**${question}**`);
    for (const answer of trip.answers) expect(quickstart).toContain(`**${answer}**`);
  });

  it('answers each question in a thread as the graph does', () => {
    trip.answers.forEach((answer, index) => expect(answer).toBe(graphAnswer(index + 1)));
  });
});

describe('who keeps what (Figure 1)', () => {
  const item = (id: string) => {
    const found = s.items.find((entry) => entry.id === id);
    if (!found) throw new Error(id);
    return found;
  };

  it('names only layers that exist and fields the snapshot has', () => {
    const layers = s.layers.map((layer) => layer.id);
    for (const entry of s.items) {
      expect(entry.owners.length).toBeGreaterThan(0);
      for (const owner of entry.owners) expect(layers).toContain(owner);
      if (entry.field) expect(snapshot).toMatch(new RegExp(`readonly ${entry.field}\\??:`));
    }
    // The thread ID is not a snapshot field, which is why the figure says so.
    expect(item('thread').field).toBeNull();
    expect(snapshot).not.toMatch(/readonly threadId/);
    expect(folded('libs/langgraph/src/runtime/README.md')).toContain('The id is not part of the snapshot.');
  });

  it('matches what the docs and the session say about each piece', () => {
    expect(folded('apps/website/content/docs/angular/langgraph/getting-started/quickstart.mdx')).toContain(
      'The signal named `input` holds only the unsent draft. The session owns the observed messages.',
    );
    expect(read('apps/website/content/docs/react/langgraph/guides/persistence.mdx')).toContain(
      "onThreadId={id => sessionStorage.setItem('trip', id)}",
    );
    expect(folded('libs/langgraph/src/runtime/README.md')).toContain('is reported once through `onThreadId`');
    expect(folded('apps/website/content/docs/angular/langgraph/guides/persistence.mdx')).toContain(
      '**Messages, state, tool calls and pending interrupts** come from the latest checkpoint.',
    );
    expect(folded('libs/langgraph/src/runtime/README.md')).toContain('by a schedule, or before a reload');
    expect(snapshot).toContain("export type AgentStatus = 'idle' | 'running' | 'error';");
    expect(item('decision').reload).toContain('resume()');
    expect(session).toMatch(/resume\?\(/);
  });
});

describe('the contract excerpt (Figure 2)', () => {
  const fence = post.match(/<ContractFigure>\n\n```ts\n([\s\S]*?)\n```\n\n<\/ContractFigure>/)?.[1] ?? '';
  const lines = fence.split('\n');

  it('lists the members the scenario names, in order', () => {
    expect(lines[0]).toBe('interface AgentSession {');
    expect(lines.at(-1)).toBe('}');
    const members = lines.slice(1, -1).map((line) => line.trim().match(/^(\w+\??)\(/)?.[1]);
    expect(members).toEqual(s.contract.members);
  });

  it('marks optional exactly the members the core contract leaves optional', () => {
    for (const member of s.contract.members) {
      const name = member.replace('?', '');
      const optional = member.endsWith('?');
      expect(session, member).toMatch(new RegExp(`\\n\\s+${name}${optional ? '\\?' : ''}\\(`));
      if (!optional) expect(session, member).not.toMatch(new RegExp(`\\n\\s+${name}\\?\\(`));
    }
  });

  it('highlights the lines of the members each case describes', () => {
    const named = (line: number) => s.contract.members[line - 2]?.replace('?', '');
    const expected: Record<string, string[]> = {
      watch: ['getSnapshot', 'subscribe'],
      ask: ['submit', 'stop'],
      answer: ['resume'],
      recover: ['checkStatus', 'retry'],
      release: ['dispose'],
    };
    for (const item of s.contract.cases) {
      expect(item.lines.map(named), item.id).toEqual(expected[item.id]);
      for (const name of expected[item.id]) expect(item.result, item.id).toContain(name);
    }
  });

  it('lists the outcomes submit resolves with', () => {
    expect(read('libs/core/src/contracts/delivery.ts')).toContain(
      "export type CompleteOutcome =\n  | 'success'\n  | 'error'\n  | 'aborted'\n  | 'interrupted'\n  | 'paused';",
    );
    const ask = s.contract.cases.find((item) => item.id === 'ask');
    expect(ask?.result).toContain('success, error, aborted, interrupted or paused');
  });
});

describe('the post', () => {
  it('states the trip as the graph answers it and uses both figures', () => {
    for (const question of trip.questions) expect(post).toContain(`**${question}**`);
    for (const answer of trip.answers) expect(post).toContain(`**${answer}**`);
    expect(post).toContain('<OwnershipFigure />');
    expect(post).toContain('<ContractFigure>');
    // The one full introduction of the trip planner the other posts link to.
    expect(post).toContain('served by `langgraph dev` as the assistant `trip`');
    const quickstart = read('apps/website/content/docs/react/langgraph/getting-started/quickstart.mdx');
    expect(quickstart).toContain('langgraph dev --port 2024');
    expect(quickstart).toContain('"graphs": { "trip": "./graph.py:graph" }');
    expect(post).toContain('[What happens after a refresh?](/blog/durable-agent-interfaces)');
  });

  it('spells composed copy as whole literals', () => {
    for (const file of ['OwnershipFigure.tsx', 'ContractFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, body]) => body)
        .filter((body) => body.includes('${') && /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, '')));
      expect(phrases, file).toEqual([]);
    }
  });
});
