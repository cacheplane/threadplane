// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadFixtureFile, matchFixture } from 'aimock';
import { describe, expect, it } from 'vitest';
import { subgraphsScenario } from '../subgraphs/scenario';
import { fixtureScenario as s, type Order } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read('apps/website/content/blog/2026-08-29-what-fixture-replay-cant-catch.mdx');

type Entry = ReturnType<typeof loadFixtureFile>[number];

/** Sends the question to aimock's own matcher, round after round, as an agent would. */
function replay(entries: Entry[], rounds: number) {
  const messages: object[] = [{ role: 'user', content: s.question }];
  const seen: { matched: 'first' | 'continuation'; reply: 'tool' | 'text'; text?: string }[] = [];
  for (let round = 0; round < rounds; round++) {
    const hit = matchFixture(entries, { model: 'gpt', messages } as never);
    if (!hit) throw new Error('no fixture matched');
    const matched = hit.match.hasToolResult ? 'continuation' : 'first';
    const response = hit.response as { toolCalls?: { name: string; arguments: string }[]; content?: string };
    if (response.toolCalls) {
      seen.push({ matched, reply: 'tool' });
      const id = `call-${round}`;
      messages.push(
        { role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: response.toolCalls[0].name, arguments: response.toolCalls[0].arguments } }] },
        { role: 'tool', tool_call_id: id, content: 'On time' },
      );
    } else {
      seen.push({ matched, reply: 'text', text: response.content });
      break;
    }
  }
  return seen;
}

describe('fixture replay post: Figure 1', () => {
  const all = loadFixtureFile(join(repo, s.file));
  const pair = all.filter((entry) => entry.match.userMessage === s.question);
  const orders: Record<Order, Entry[]> = { file: pair, swapped: [...pair].reverse() };

  it("takes the two entries from the example's file, in its order", () => {
    expect(pair).toHaveLength(2);
    expect(pair[0].match.hasToolResult).toBe(true);
    expect(pair[1].match.hasToolResult).toBeUndefined();
    expect((pair[0].response as { content: string }).content.startsWith(s.finalText)).toBe(true);
    expect((pair[1].response as { toolCalls: { name: string }[] }).toolCalls[0].name).toBe(s.tool);
  });

  it('quotes the pair in the post as the file has it', () => {
    expect(post).toContain('"match": { "userMessage": "What\'s the status of UA123?", "hasToolResult": true }');
    expect(post).toContain('"toolCalls": [{ "name": "lookup_flight", "arguments": { "flight_number": "UA123" } }]');
  });

  it.each(['file', 'swapped'] as const)('matches what aimock answers (%s)', (order) => {
    const seen = replay(orders[order], 6);
    const shown = s.rounds[order];
    expect(seen.slice(0, shown.length).map((round) => round.matched)).toEqual(shown.map((round) => round.matched));
    if (order === 'file') {
      expect(seen.map((round) => round.reply)).toEqual(['tool', 'text']);
      expect(seen[1].text?.startsWith(s.finalText)).toBe(true);
    } else {
      expect(seen).toHaveLength(6);
      expect(seen.every((round) => round.reply === 'tool' && round.matched === 'first')).toBe(true);
    }
  });
});

describe('fixture replay post: Figure 2', () => {
  it('uses the subgraphs post’s frames, whose Threadplane transcript the real session produced', () => {
    expect(s.frames).toEqual(subgraphsScenario.steps.map((step) => step.event));
    expect(s.briefShown.threadplane.every((shown) => !shown)).toBe(true);
  });

  it('sketches the merging consumer by its one rule: child tokens show until the parent’s next state replaces them', () => {
    let shown = false;
    const expected = subgraphsScenario.steps.map((step) => {
      if (step.event.startsWith('messages|')) shown = true;
      else if (step.event === 'values') shown = false;
      return shown;
    });
    expect([...s.briefShown.merging]).toEqual(expected);
    expect(s.briefShown.merging.at(-1)).toBe(false);
  });

  it('states each result from the frames it checks', () => {
    for (const consumer of ['merging', 'threadplane'] as const) {
      const shown = s.briefShown[consumer];
      expect(s.results[consumer].end).toBe(shown.at(-1) ? 'Fails' : 'Passes');
      const first = shown.indexOf(true);
      expect(s.results[consumer].every).toBe(first === -1 ? 'Passes' : `Fails at frame ${first + 1}`);
    }
    expect(s.assertion).toContain(subgraphsScenario.briefMarker);
  });
});

describe('fixture replay post: the harness it describes', () => {
  const runner = read('libs/e2e-harness/src/aimock-runner.ts');

  it('quotes the harness as it is', () => {
    const quoted = [...post.matchAll(/```typescript\n([\s\S]*?)\n```/g)].map((m) => m[1]);
    expect(quoted.length).toBeGreaterThanOrEqual(2);
    const sources = runner + read('libs/e2e-harness/src/global-setup-factory.ts');
    for (const block of quoted) {
      for (const line of block.split('\n').map((l) => l.trim()).filter((l) => l && l !== '// ...' && !l.startsWith('// …'))) {
        expect(sources, line).toContain(line);
      }
    }
  });

  it('uses the chunk size and opt-in fixtures the post names', () => {
    expect(runner).toContain('mock = new LLMock({ port: opts.port ?? 0, chunkSize: 4096 });');
    const markdown = JSON.parse(read('examples/chat/angular/e2e/fixtures/streaming-markdown.json')).fixtures;
    const pairs = markdown.map((entry: { chunkSize?: number; latency?: number }) => [entry.chunkSize, entry.latency]);
    expect(pairs).toEqual(expect.arrayContaining([[3, 35], [36, 750]]));
    expect(post).toContain('as small as 3 characters');
    expect(post).toContain('750 milliseconds');
    const surfaces = read('examples/chat/angular/e2e/markdown-surfaces.spec.ts');
    expect(surfaces).toContain('collectStreamingSamples');
    expect(surfaces).toContain('await page.waitForTimeout(75);');
  });

  it("describes the example's end-state check and the session's every-snapshot check", () => {
    const e2e = read('cockpit/langgraph/subgraphs/angular/e2e/subgraphs.spec.ts');
    expect(e2e).toContain(`const BRIEF_MARKER = '${subgraphsScenario.briefMarker}';`);
    expect(e2e).toContain(".filter({ hasText: BRIEF_MARKER })).toHaveCount(0);");
    expect(read('libs/langgraph/src/runtime/subgraphs.spec.ts')).toContain("// The root transcript does not repeat a child's messages.");
  });

  it('describes the Monday run as a replay of saved replies', () => {
    const workflow = read('.github/workflows/aimock-drift.yml');
    expect(workflow).toContain("cron: '0 9 * * 1'");
    expect(workflow).toContain('AIMOCK_MODE: replay');
    expect(workflow).toContain('--grep @drift');
    expect(workflow).toContain('working-directory: examples/chat/angular');
    expect(workflow).not.toMatch(/AIMOCK_MODE: record|OPENAI_API_KEY|issues\.create/);
    const example = read('examples/chat/angular/e2e/send-receive.spec.ts');
    expect(example).toContain('@drift');
    expect(example).toContain('say hi briefly');
    expect(example).toContain('/hi/i');
    const greeting = loadFixtureFile(join(repo, 'examples/chat/angular/e2e/fixtures/hi.json'));
    const hit = matchFixture(greeting, {
      model: 'gpt',
      messages: [{ role: 'user', content: 'say hi briefly' }],
    });
    expect(hit?.response).toMatchObject({ content: expect.stringMatching(/hi/i) });
    expect(post).toContain('Every Monday');
    expect(post).toContain('`AIMOCK_MODE=replay`');
    expect(post).toContain('say hi briefly');
    expect(post).toContain('`/hi/i`');
    expect(post).not.toMatch(/AIMOCK_MODE=record|opens an issue|weekly drift run/);
  });

  it('keeps the post free of counts that drift', () => {
    expect(post).not.toMatch(/\b\d+ fixture files\b|\b\d+ entries\b/);
    expect(post).not.toContain('startMock');
  });
});
