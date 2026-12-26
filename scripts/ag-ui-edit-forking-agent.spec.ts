import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';

/**
 * Every LangGraph-backed AG-UI server in the repo owns a copy of
 * `edit_forking_agent.py`, because the examples are standalone. This spec
 * keeps the copies identical and checks that each server mounts one, so an
 * edited message replaces its turn on all of them.
 */
const REPO_ROOT = resolve(__dirname, '..');
const SOURCE = 'examples/ag-ui/python/src/streaming/edit_forking_agent.py';
const COCKPIT = resolve(REPO_ROOT, 'cockpit/ag-ui');

const read = (path: string) => readFileSync(resolve(REPO_ROOT, path), 'utf8');

/** Cockpit AG-UI topics that serve a graph through the ag-ui-langgraph bridge. */
const topics = readdirSync(COCKPIT)
  .filter((topic) =>
    existsSync(resolve(COCKPIT, topic, 'python/src/server.py'))
  )
  .filter((topic) =>
    read(`cockpit/ag-ui/${topic}/python/src/server.py`).includes(
      'add_langgraph_fastapi_endpoint'
    )
  )
  .sort();

function copyPath(topic: string): string {
  const src = `cockpit/ag-ui/${topic}/python/src`;
  const flat = `${src}/edit_forking_agent.py`;
  return existsSync(resolve(REPO_ROOT, flat))
    ? flat
    : `${src}/streaming/edit_forking_agent.py`;
}

/** Python sources under a topic's `src/`, joined. */
function sources(topic: string): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = resolve(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__pycache__') walk(path);
      } else if (entry.name.endsWith('.py')) {
        out.push(readFileSync(path, 'utf8'));
      }
    }
  };
  walk(resolve(COCKPIT, topic, 'python/src'));
  return out.join('\n');
}

describe('EditForkingAgent in the cockpit AG-UI backends', () => {
  it('finds the LangGraph-backed topics', () => {
    expect(topics).toEqual([
      'a2ui',
      'client-tools',
      'interrupts',
      'json-render',
      'streaming',
      'subagents',
      'tool-views',
    ]);
  });

  it.each(topics)('%s owns an identical copy', (topic) => {
    expect(read(copyPath(topic))).toBe(read(SOURCE));
  });

  it.each(topics)('%s mounts no stock bridge agent', (topic) => {
    const server = read(`cockpit/ag-ui/${topic}/python/src/server.py`);
    // Every `<name> = <Cls>(...)` agent the server passes to the endpoint.
    const mounted = [...server.matchAll(/^(\w+)\s*=\s*([A-Z]\w*)\(/gm)]
      .filter(([, name]) => name !== 'app')
      .map(([, , cls]) => cls);
    expect(mounted.length).toBeGreaterThan(0);
    expect(mounted).not.toContain('LangGraphAgent');
    const all = sources(topic);
    for (const cls of mounted) {
      if (cls === 'EditForkingAgent') continue;
      expect(all).toMatch(
        new RegExp(`^class ${cls}\\(EditForkingAgent\\):`, 'm')
      );
    }
  });
});

describe('EditForkingAgent in the Answer UI server example', () => {
  const demo = 'libs/answer-ui/demo';

  it('owns an identical copy', () => {
    expect(read(`${demo}/edit_forking_agent.py`)).toBe(read(SOURCE));
  });

  it('mounts a subclass of it', () => {
    const server = read(`${demo}/agent_server.py`);
    expect(server).toMatch(/^class AnswerAgent\(EditForkingAgent\):/m);
    expect(server).toMatch(/^ {4}agent = AnswerAgent\($/m);
  });
});
