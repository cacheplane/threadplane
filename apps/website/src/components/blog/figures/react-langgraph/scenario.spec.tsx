// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ComponentType } from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import ts from 'typescript';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentSession, AgentSnapshot } from '@threadplane/core';
import * as threadplaneReact from '@threadplane/react';
import { trip } from '../threadplane/scenario';
import { reactLangGraphScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-12-14-react-langgraph-agent-ui.mdx').split('\n---\n').slice(1).join('\n---\n');
const fences = [...post.matchAll(/```(tsx|ts)\n([\s\S]*?)\n```/g)].map(([, lang, body]) => ({ lang, body }));
const headerSource = fences.find((fence) => fence.body.includes('export function RunHeader'))?.body ?? '';
const angularSource = fences.find((fence) => fence.body.includes('RunHeaderComponent'))?.body ?? '';

/** The post's RunHeader, compiled and run against the real `@threadplane/react`. */
function loadRunHeader(): ComponentType {
  const { outputText } = ts.transpileModule(headerSource, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const modules: Record<string, unknown> = { '@threadplane/react': threadplaneReact, 'react/jsx-runtime': jsxRuntime };
  const exports: Record<string, unknown> = {};
  new Function('require', 'exports', outputText)((name: string) => modules[name], exports);
  return exports['RunHeader'] as ComponentType;
}

/** A session that counts what is done to it and publishes the snapshot it is given. */
function countingSession(initial: Partial<AgentSnapshot> = {}) {
  let snapshot = { status: 'idle', messages: [], toolCalls: [], ...initial } as unknown as AgentSnapshot;
  const listeners = new Set<() => void>();
  const subscribe = vi.fn((notify: () => void) => {
    listeners.add(notify);
    return vi.fn(() => {
      listeners.delete(notify);
    });
  });
  const session = {
    getSnapshot: () => snapshot,
    subscribe,
    submit: vi.fn(async () => 'success' as const),
    stop: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
  };
  const publish = (next: Partial<AgentSnapshot>) => {
    snapshot = { ...snapshot, ...next } as AgentSnapshot;
    for (const notify of [...listeners]) notify();
  };
  return { session: session as unknown as AgentSession, spies: session, subscribe, listeners, publish };
}

afterEach(cleanup);

describe("the post's RunHeader", () => {
  const RunHeader = loadRunHeader();
  const { AgentProvider } = threadplaneReact;

  it.each([
    ['running', { status: 'running' }, s.labels.running],
    ['error', { status: 'error' }, s.labels.error],
    ['waiting', { status: 'idle', interrupts: [{ id: 'approval', value: 'Book it?' }] }, s.labels.waiting],
    ['idle', { status: 'idle', interrupts: [] }, s.labels.idle],
  ] as const)('shows the %s label for that snapshot', async (_name, snapshot, label) => {
    const { session } = countingSession(snapshot as Partial<AgentSnapshot>);
    render(
      <AgentProvider createSession={async () => session}>
        <RunHeader />
      </AgentProvider>,
    );
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(label));
  });

  it('only observes: mounting and unmounting it never sends, stops or disposes', async () => {
    const { session, spies, publish } = countingSession({ status: 'running' });
    const Toggle = ({ show }: { show: boolean }) => (
      <AgentProvider createSession={async () => session}>{show ? <RunHeader /> : null}</AgentProvider>
    );
    const view = render(<Toggle show />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(s.labels.running));
    view.rerender(<Toggle show={false} />);
    expect(screen.queryByRole('status')).toBeNull();
    view.rerender(<Toggle show />);
    // Back mid-run, already reading the current snapshot.
    expect(screen.getByRole('status').textContent).toBe(s.labels.running);
    act(() => publish({ status: 'idle' }));
    expect(screen.getByRole('status').textContent).toBe(s.labels.idle);
    expect(spies.submit).not.toHaveBeenCalled();
    expect(spies.stop).not.toHaveBeenCalled();
    expect(spies.dispose).not.toHaveBeenCalled();
    // Only the owner ends the session's life.
    view.unmount();
    await waitFor(() => expect(spies.dispose).toHaveBeenCalledTimes(1));
  });
});

describe('useAgent(session) on an app-owned session (Figure 2)', () => {
  const { useAgent } = threadplaneReact;
  function Header() {
    const { status } = useAgent(session);
    return <p>{status === 'running' ? s.labels.running : s.labels.idle}</p>;
  }
  let session: AgentSession;

  it('subscribes on mount and releases only that subscription on unmount', () => {
    const counting = countingSession({ status: 'running' });
    session = counting.session;
    const first = render(<Header />);
    const second = render(<Header />);
    expect(counting.listeners.size).toBe(2);
    first.unmount();
    expect(counting.listeners.size).toBe(1);
    expect(second.container.textContent).toBe(s.labels.running);
    second.unmount();
    expect(counting.listeners.size).toBe(0);
    expect(counting.spies.submit).not.toHaveBeenCalled();
    expect(counting.spies.dispose).not.toHaveBeenCalled();
  });
});

describe('the scenario and the post', () => {
  it('uses the RunHeader labels the post writes', () => {
    for (const label of Object.values(s.labels)) {
      expect(headerSource).toContain(`'${label}'`);
      expect(angularSource).toContain(`'${label}'`);
    }
  });

  it('follows the trip planner', () => {
    expect(s.history).toEqual([
      { role: 'user', text: trip.questions[0] },
      { role: 'assistant', text: trip.answers[0] },
    ]);
    expect(s.question).toBe(trip.questions[1]);
    expect(s.log.runFinished).toBe(`Answer saved → ${trip.answers[1]}`);
    expect(post).toContain(`**${trip.answers[1]}**`);
    expect(post).toContain('<ObserverFigure />');
  });

  it('states what the libraries document', () => {
    expect(read('libs/core/src/contracts/agent-snapshot.ts')).toContain(
      "export type AgentStatus = 'idle' | 'running' | 'error';",
    );
    expect(read('libs/react/src/use-agent.ts')).toContain('useSyncExternalStore(subscribe, getSnapshot, getSnapshot)');
    expect(read('libs/react/src/use-agent.ts')).toContain('Unmount releases only this subscription.');
    expect(read('libs/react/src/agent-provider.tsx')).toContain('Unmounting\n * disposes every session.');
    expect(read('libs/angular/src/observe-agent.ts')).toContain('Destroying that\n * context releases only this subscription');
    // The Angular header reads interrupts, which the agent always holds as a list.
    expect(read('libs/angular/src/agent.ts')).toContain('interrupts: Object.freeze([]),');
    expect(angularSource).toContain("import { injectAgent } from '@threadplane/angular';");
  });

  it('starts from the quickstart app', () => {
    const app = fences.find((fence) => fence.body.includes('export default function App'))?.body ?? '';
    const quickstart = read('apps/website/content/docs/react/langgraph/getting-started/quickstart.mdx');
    expect(quickstart).toContain(
      app.replace("import { RunHeader } from './RunHeader';\n", '').replace('      <RunHeader />\n', ''),
    );
  });

  it('spells composed copy as whole literals', () => {
    const source = readFileSync(join(__dirname, 'ObserverFigure.tsx'), 'utf8');
    const phrases = [...source.matchAll(/`([^`]*)`/g)]
      .map(([, body]) => body)
      .filter((body) => body.includes('${') && /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, '')));
    expect(phrases).toEqual([]);
  });
});
