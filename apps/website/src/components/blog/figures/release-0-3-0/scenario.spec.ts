// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  atTag,
  git,
  checksTag,
  loadAtTag,
  missingPages,
  only,
  today,
} from '../release-0-1-0/tagged-source';
import { release030Scenario as s } from './scenario';

const TAG = s.tag;
const post = today('apps/website/content/blog/2026-10-07-threadplane-0-3-0.mdx')
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');

/** Whether any spec under a directory at the tag contains `text`. */
const inSpecsAt = (tag: string, dir: string, text: string) => {
  try {
    git('grep', '-q', '-F', text, tag, '--', `${dir}/*.spec.ts`);
    return true;
  } catch {
    return false;
  }
};

describe.skipIf(!checksTag(TAG))(
  '0.3.0 release figures, against the v0.3.0 tag',
  // Each check reads the repository at the tag through git, which is slow on a loaded machine.
  { timeout: 30_000 },
  () => {
    it('moved the AG-UI peers to 1.0 and widened zod', () => {
      const before = JSON.parse(
        atTag('v0.2.0', 'libs/ag-ui/package.json')
      ).peerDependencies;
      const after = JSON.parse(
        atTag(TAG, 'libs/ag-ui/package.json')
      ).peerDependencies;
      for (const name of ['@ag-ui/client', '@ag-ui/core']) {
        expect(before[name]).toBe(s.peers.before);
        expect(after[name]).toBe(s.peers.after);
      }
      expect(
        JSON.parse(atTag('v0.2.0', 'libs/chat/package.json')).peerDependencies
          .zod
      ).toBe(s.zod.before);
      expect(
        JSON.parse(atTag(TAG, 'libs/chat/package.json')).peerDependencies.zod
      ).toBe(s.zod.after);
      expect(
        atTag(TAG, 'libs/ag-ui/src/lib/interrupt-persistence.ts')
      ).toContain("from '@ag-ui/core/schemas'");
      expect(atTag(TAG, 'libs/ag-ui/src/runtime/create-session.ts')).toContain(
        'protocolVersion: PROTOCOL_VERSION'
      );
    });

    it('settles each ending in Figure 1 the way the reducer does', () => {
      const reducer = atTag(TAG, 'libs/ag-ui/src/lib/reducer.ts');
      const branch = (start: string, end: string) =>
        reducer.slice(
          reducer.indexOf(start),
          reducer.indexOf(end, reducer.indexOf(start))
        );
      const interrupt = branch(
        "if (outcome?.type === 'interrupt') {",
        "if (outcome?.type === 'cancelled') {"
      );
      const cancelled = branch(
        "if (outcome?.type === 'cancelled') {",
        'const declared'
      );
      const finished = branch('const declared', "case 'RUN_ERROR': {");
      const failed = branch("case 'RUN_ERROR': {", "case 'TEXT_MESSAGE_START'");
      const settles = (code: string, outcome: string, status: string) => {
        expect(code).toContain(`finalizeDeliveryRun(store, run, ${outcome})`);
        expect(code).toContain(`store.status.set(${status})`);
      };
      const ending = (id: string) =>
        only(s.endings, (item) => item.id === id, `ending ${id}`);
      settles(finished, ending('finished').outcome, ending('finished').status);
      settles(
        cancelled,
        ending('cancelled').outcome,
        ending('cancelled').status
      );
      settles(
        interrupt,
        ending('interrupt').outcome,
        ending('interrupt').status
      );
      settles(failed, ending('error').outcome, ending('error').status);
      expect(interrupt).toContain('store.interrupt.set(');
      for (const code of [finished, cancelled, interrupt])
        expect(code).not.toContain('store.error.set(');
      expect(failed).toContain('store.error.set(toAgentError(');
      for (const code of [finished, cancelled, interrupt, failed])
        expect(code).toContain('store.usage.set(usageFromEvent(event))');
    });

    it('also errors outside these four endings, as the post says', () => {
      const toAgent = atTag(TAG, 'libs/ag-ui/src/lib/to-agent.ts');
      const errorsAfter = (marker: string, within: number) =>
        toAgent
          .split(marker)
          .slice(1)
          .some((after) =>
            after.slice(0, within).includes("store.status.set('error');")
          );
      // A stream that closes with no terminal event.
      expect(
        errorsAfter("finalizeDeliveryRun(store, run, 'interrupted');", 200)
      ).toBe(true);
      // A request that fails in transit, reported through failRun.
      expect(
        errorsAfter("finalizeDeliveryRun(store, run, 'error');", 400)
      ).toBe(true);
    });

    it("uses the adapter's own fixtures", () => {
      expect(
        inSpecsAt(
          TAG,
          'libs/ag-ui/src',
          "{ type: 'RUN_FINISHED', threadId: 't', runId: 'r', outcome: { type: 'cancelled' } }"
        )
      ).toBe(true);
      expect(
        inSpecsAt(
          TAG,
          'libs/ag-ui/src',
          "outcome: { type: 'interrupt', interrupts: [{ id: 'i1', reason: 'approval' }] }"
        )
      ).toBe(true);
      expect(
        inSpecsAt(TAG, 'libs/ag-ui/src', "message: 'provider failed'")
      ).toBe(true);
      expect(
        inSpecsAt(
          TAG,
          'libs/ag-ui/src',
          "const usage = [{ provider: 'openai', model: 'gpt-5', inputTokens: 12, outputTokens: 3, totalTokens: 15 }];"
        )
      ).toBe(true);
      expect(
        inSpecsAt(
          TAG,
          'libs/ag-ui/src',
          'finalizes a cancelled outcome as aborted without an error'
        )
      ).toBe(true);
    });

    it("runs the release's own toAgentError on the failed run's message", () => {
      const { toAgentError } = loadAtTag<{
        toAgentError: (raw: unknown) => object;
      }>(TAG, 'libs/chat/src/lib/agent', 'to-agent-error', ['agent-error']);
      const failed = only(
        s.endings,
        (item) => item.id === 'error',
        'failed ending'
      );
      const event = failed.event as {
        message: string;
      };
      const error = toAgentError(new Error(event.message)) as {
        kind: string;
        retryable: boolean;
        message: string;
      };
      const shown = `{ kind: '${error.kind}', retryable: ${error.retryable}, message: '${error.message}' }`;
      expect(shown).toBe(failed.error);
    });

    it('names the usage fields the contract declared', () => {
      const usage = atTag(TAG, 'libs/chat/src/lib/agent/agent-usage.ts');
      for (const field of [
        'provider',
        'model',
        'inputTokens',
        'outputTokens',
        'totalTokens',
        'reasoningTokens',
        'cachedInputTokens',
        'cacheWriteInputTokens',
      ]) {
        expect(usage).toMatch(new RegExp(`\\n\\s+(readonly )?${field}\\?:`));
      }
      expect(atTag(TAG, 'libs/chat/src/lib/agent/agent.ts')).toContain(
        'usage?: Signal<AgentUsage | undefined>;'
      );
      // `git grep -q` exits 1, and so throws, when nothing matches.
      expect(() =>
        git('grep', '-q', 'usage', TAG, '--', 'libs/langgraph/src')
      ).toThrow();
    });

    it('draws the assistant turn in the order <chat> rendered it', () => {
      const chat = atTag(
        TAG,
        'libs/chat/src/lib/compositions/chat/chat.component.ts'
      );
      const at = s.turn.map((region) => chat.indexOf(`<${region.element}`));
      expect(at.every((index) => index > 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      const slot = chat.slice(
        chat.indexOf('@if (activityTemplate(); as activity) {'),
        chat.indexOf('<chat-tool-views')
      );
      for (const region of s.turn)
        expect(slot.includes(`<${region.element}`), region.element).toBe(
          region.replaced
        );
      const directive = atTag(
        TAG,
        'libs/chat/src/lib/compositions/chat/chat-activity-template.directive.ts'
      );
      for (const name of s.context) {
        expect(directive).toMatch(
          new RegExp(
            `\\n\\s+(readonly )?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\??:`
          )
        );
      }
    });
  }
);

describe('0.3.0 release figures, against today', () => {
  it('still settles the endings the same way', () => {
    const mapping = today(
      'apps/website/content/docs/angular/ag-ui/reference/event-mapping.mdx'
    );
    expect(mapping).toContain(
      "| `RUN_FINISHED` (outcome `{ type: 'cancelled' }`) | `status`, `messages` | Settles the run as `'aborted'`, returns to `'idle'`, and sets no error."
    );
    expect(mapping).toContain(
      '| `RUN_FINISHED` / `RUN_ERROR` with `usage` | `usage` |'
    );
    expect(mapping).toContain(
      "sets `status` to `'error'`, and publishes a `server` error carrying the event's `message`"
    );
    expect(mapping).toContain('agent.onRawEvent?.((event) => {');
  });

  it('maps each renamed piece the way the code does now', () => {
    expect(
      today('apps/website/content/docs/angular/chat/migrations/upgrading.mdx')
    ).toContain(
      'Replace `toAgent(source)` with `createSession({ agent: source })`'
    );
    const agUi = JSON.parse(today('libs/ag-ui/package.json')).peerDependencies;
    expect(agUi['@ag-ui/client']).toBe('^1.0.4');
    expect(agUi['@ag-ui/core']).toBeUndefined();
    expect(today('libs/langgraph/src/runtime/README.md')).toContain(
      'usage_metadata'
    );
    expect(
      today(
        'apps/website/content/docs/angular/chat/components/chat-activity-template.mdx'
      )
    ).toContain('chatActivityTemplate');
  });
});

describe('0.3.0 release figures, against the post', () => {
  it('states what the scenario holds', () => {
    expect(post).toContain(
      `moves from \`${s.peers.before}\` to \`${s.peers.after}\``
    );
    expect(post).toContain(`widens to \`${s.zod.after}\``);
    expect(post).toContain("The message's `delivery.outcome` says `'aborted'`");
    expect(post).toContain(
      "Of these four endings, only `RUN_ERROR` puts the agent in its `'error'` state."
    );
    expect(s.endings).toHaveLength(4);
    expect(post).toContain(
      '`inputTokens`, `outputTokens`, `totalTokens`, `reasoningTokens`, `cachedInputTokens` and `cacheWriteInputTokens`'
    );
    expect(post).toContain(
      'In 0.3.0 the LangGraph adapter left it `undefined`'
    );
    expect(post).toContain(
      "The context also carries the message's `index` and the `agent`."
    );
  });

  it('links pages that exist', () => {
    expect(missingPages(post)).toEqual([]);
  });

  it('announces each ending as a whole literal that agrees with it', () => {
    for (const ending of s.endings) {
      expect(
        ending.announcement.startsWith(
          `${ending.label}: status ${ending.status.replace(/'/g, '')}`
        )
      ).toBe(true);
    }
    const entry = Object.entries(s.usageFixture[0])
      .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
      .join(', ');
    expect(s.endings[0].usage).toBe(`{ entries: [{ ${entry} }] }`);
    expect(s.endings[0].event).toMatchObject({ usage: s.usageFixture });
  });

  it('the figures render literals rather than building words around values', () => {
    for (const file of ['RunEndingsFigure.tsx', 'ActivitySlotFigure.tsx']) {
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
