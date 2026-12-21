import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { trip } from '../threadplane/scenario';
import { twoFrontendsScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-12-14-one-agent-backend-two-frontends.mdx')
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');

/** The trip graph's answer to the nth question in a thread, as its graph.py computes it. */
const graphAnswer = (n: number) => `Suggestion ${n}: ${n === 1 ? "Powell's Books" : 'Cannon Beach'}.`;

describe('two frontends figure', () => {
  it('answers each send by counting the questions in its thread, whatever its words', () => {
    // Angular asks first on thread 1.
    expect(s.angular.answer).toBe(graphAnswer(1));
    const [shared, fresh] = s.react.choices;
    // React asks the same words either way; only the thread differs.
    expect(shared.answer).toBe(graphAnswer(2));
    expect(fresh.answer).toBe(graphAnswer(1));
    expect(shared.thread).toBe(s.angular.thread);
    expect(fresh.thread).not.toBe(s.angular.thread);
  });

  it('logs what each app sent and read, as whole literals that agree with the parts', () => {
    expect(s.log.angularSent).toBe(`Angular · ${s.angular.thread} · question 1 → ${graphAnswer(1)}`);
    expect(s.log.reactShared).toBe(`React · thread 1 · question 2 → ${graphAnswer(2)}`);
    expect(s.log.reactNew).toBe(`React · thread 2 · question 1 → ${graphAnswer(1)}`);
    // Thread 1 holds one question and answer before React writes to it, two after.
    expect(s.log.reactRead).toBe('React · read thread 1 → 2 messages');
    expect(s.log.angularReadAlone).toBe('Angular · read thread 1 → 2 messages');
    expect(s.log.angularReadShared).toBe('Angular · read thread 1 → 4 messages');
    const source = readFileSync(join(__dirname, 'TwoScreensFigure.tsx'), 'utf8');
    const phrases = [...source.matchAll(/`([^`]*)`/g)]
      .map(([, body]) => body)
      .filter((body) => body.includes('${') && /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, '')));
    expect(phrases).toEqual([]);
  });
});

describe('two frontends post', () => {
  const fences = [...post.matchAll(/```(?:tsx|ts)\n([\s\S]*?)\n```/g)].map((m) => m[1]);

  it('points to the React quickstart for React and shows Angular as its quickstarts publish it', () => {
    expect(fences).toHaveLength(3);
    const reactQuickstart = read('apps/website/content/docs/react/langgraph/getting-started/quickstart.mdx');
    expect(reactQuickstart).toContain('<AgentProvider createSession={createSession}>');
    expect(reactQuickstart).toContain('<Chat placeholder="Where would you like to go?" />');
    expect(post).toContain('a `createSession` factory handed to `AgentProvider`, with `<Chat />` inside');
    const config = fences[0]
      .replace("assistantId: 'trip',", "// 'chat' maps to the key in your langgraph.json \"graphs\" config\n            assistantId: 'chat',");
    expect(read('apps/website/content/docs/angular/langgraph/getting-started/quickstart.mdx')).toContain(config);
    expect(read('apps/website/content/docs/angular/chat/getting-started/quickstart.mdx')).toContain(fences[1]);
  });

  it('shows the gateway factory as the React deployment guide publishes it', () => {
    const guide = read('apps/website/content/docs/react/langgraph/guides/deployment.mdx');
    const indented = fences[2].split('\n').map((line) => '  ' + line).join('\n');
    expect(guide).toContain(indented);
    expect(guide).toContain('Configure your gateway to authenticate requests, check thread access');
    expect(guide).toContain('Forward thread creation, history, run, status and cancellation routes.');
    expect(read('apps/website/content/docs/angular/langgraph/guides/deployment.mdx')).toContain(
      'put a same-origin backend route, edge function, or API gateway in front of LangGraph',
    );
  });

  it('states what each framework owns as the libraries document it', () => {
    expect(read('libs/react/src/agent-provider.tsx')).toContain('Unmounting\n * disposes every session.');
    expect(read('libs/angular/src/agent.ts')).toContain('disposes the last one when the\n * injection context is destroyed.');
    expect(read('libs/langgraph/src/runtime/README.md')).toContain('projects a run of this\nthread that the session did not start');
    expect(post).toContain('`agent.switchThread(id)`');
    expect(read('libs/angular/src/agent.ts')).toContain('switchThread(threadId: string | null): void;');
  });

  it('tells the story the figure plays', () => {
    expect(post).toContain('<TwoScreensFigure />');
    expect(post).toContain(`**${trip.questions[1]}**`);
    expect(post).toContain(`**${trip.answers[0]}**`);
    expect(post).toContain(`**${trip.answers[1]}**`);
    expect(post).toContain('Angular still shows two messages until it reads the thread again');
  });
});
