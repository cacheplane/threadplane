// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { release010Scenario as s, type RawFailure } from './scenario';
import {
  atTag,
  checksTag,
  loadAtTag,
  missingPages,
  today,
} from './tagged-source';

const post = today('apps/website/content/blog/2026-09-08-threadplane-0-1-0.mdx')
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');
const TAG = s.tag;

function thrown(raw: RawFailure): unknown {
  if (raw.type === 'status') return { status: raw.status };
  if (raw.name === 'AbortError')
    return new DOMException(raw.message, 'AbortError');
  if (raw.name === 'TypeError') return new TypeError(raw.message);
  return Object.assign(new Error(raw.message), { name: raw.name });
}

describe.skipIf(!checksTag(TAG))(
  '0.1.0 release figures, against the v0.1.0 tag',
  // Each check reads the repository at the tag through git, which is slow on a loaded machine.
  { timeout: 30_000 },
  () => {
    it('shows the adapter guide exactly as the tag wrote it', () => {
      const guide = atTag(
        TAG,
        'apps/website/content/docs/choosing-an-adapter/index.mdx'
      );
      for (const adapter of s.adapters) {
        expect(guide).toContain(
          `import { provideAgent, injectAgent } from '${adapter.package}';`
        );
        expect(adapter.configImport).toBe(
          `import { provideAgent } from '${adapter.package}';`
        );
        expect(adapter.componentImport).toBe(
          `import { injectAgent } from '${adapter.package}';`
        );
        for (const line of adapter.providers)
          expect(guide).toContain(line.trim().replace(/,$/, ''));
      }
      expect(guide).toContain(s.chatImport);
      for (const line of s.component) expect(guide).toContain(line);
      expect(guide).toContain('The component body is byte-identical.');
    });

    it('names the Agent contract as the tag declared it', () => {
      const agent = atTag(TAG, 'libs/chat/src/lib/agent/agent.ts');
      for (const name of s.contract.signals)
        expect(agent).toMatch(new RegExp(`\\n\\s+${name}:\\s+Signal<`));
      for (const name of s.contract.methods)
        expect(agent).toMatch(new RegExp(`\\n\\s+${name}:\\s+\\(`));
      expect(agent).toMatch(/\n\s+events\$: Observable<AgentEvent>;/);
      expect(agent).toMatch(/\n\s+interrupt\?: Signal</);
      expect(agent).toMatch(/\n\s+subagents\?: Signal</);
    });

    it("runs the release's own toAgentError on every failure in Figure 2", () => {
      const { toAgentError } = loadAtTag<{
        toAgentError: (raw: unknown) => {
          kind: string;
          retryable: boolean;
          message: string;
        };
      }>(TAG, 'libs/chat/src/lib/agent', 'to-agent-error', ['agent-error']);
      for (const failure of s.failures) {
        const error = toAgentError(thrown(failure.raw));
        expect({
          id: failure.id,
          kind: error.kind,
          retryable: error.retryable,
          message: error.message,
        }).toEqual({
          id: failure.id,
          kind: failure.kind,
          retryable: failure.retryable,
          message: failure.message,
        });
      }
    });

  }
);

describe('0.1.0 release figures, against today', () => {
  it('still has the same five error kinds', () => {
    const error = today('libs/core/src/contracts/error.ts');
    for (const kind of [
      'connection',
      'auth',
      'server',
      'interrupted',
      'aborted',
    ])
      expect(error).toContain(`| '${kind}'`);
    expect(error).toContain('readonly recovery?: AgentRecovery;');
  });

  it('maps each renamed piece the way the upgrade guide does', () => {
    const guide = today(
      'apps/website/content/docs/angular/chat/migrations/upgrading.mdx'
    );
    expect(guide).toContain(
      "| `agent.isLoading()` | `agent.status() === 'running'` |"
    );
    expect(guide).toMatch(
      /\| `agent\.events\$` \| `agent\.onCustomEvent\(listener\)`/
    );
    expect(
      today(
        'apps/website/content/docs/angular/chat/getting-started/try-without-a-backend.mdx'
      )
    ).toContain(
      "import { provideFakeAgent } from '@threadplane/angular/testing';"
    );
    expect(
      today(
        'apps/website/content/docs/angular/ag-ui/getting-started/quickstart.mdx'
      )
    ).toContain("import { provideAgent } from '@threadplane/angular';");
    expect(today('libs/angular/src/agent.ts')).toContain('AgentSession');
  });

  it('links pages that exist', () => {
    expect(missingPages(post)).toEqual([]);
  });

  it('says what the runtime swap found, as that post reports it', () => {
    const swap = today(
      'apps/website/content/blog/2026-08-31-we-measured-the-runtime-swap.mdx'
    );
    expect(swap).toContain(
      'Messages, tool calls and shared state crossed without a single change to our adapter.'
    );
    expect(swap).toContain(
      'Shared state on Strands is the one cell that isn\'t a full "Yes."'
    );
    expect(swap).toContain(
      'Approvals broke twice.\nBoth breaks were in our code'
    );
    expect(swap).toContain(
      'Our adapter didn\'t read that outcome.\nIt watched for a `CUSTOM` event named `on_interrupt`'
    );
    expect(post).toContain(
      'Messages, tool calls and shared state crossed all three with no changes to the adapter, though Strands only sends state in part.'
    );
    expect(post).toContain('testing approvals exposed two bugs');
  });

  it('sends 0.1.0 readers to the changelog, which covers every release since', () => {
    const changelog = today(
      'apps/website/content/docs/angular/chat/getting-started/changelog.mdx'
    );
    expect(changelog).toMatch(/\n## 0\.1\.0\n/);
    expect(changelog).toContain(
      'Import `ChatComponent` from `@threadplane/angular/chat` and `provideAgent()` and `injectAgent()` from `@threadplane/angular`.'
    );
    expect(
      today('apps/website/content/docs/angular/chat/migrations/upgrading.mdx')
    ).toContain('from 0.3.7 to **0.4.0**');
    expect(post).toContain(
      'start with the [changelog](/docs/angular/chat/getting-started/changelog)'
    );
  });
});

describe('0.1.0 release figures, against the post', () => {
  it('states what the scenario holds', () => {
    expect(post).toContain(
      'Fifty-five commits landed after 0.0.66, and three of them carried five breaking changes:'
    );
    expect(s.commitsAfter0066).toBe(55);
    expect(s.breakingCommits).toHaveLength(3);
    expect(s.breaking).toHaveLength(5);
    for (const name of s.packages) expect(post).toContain(`\`${name}\``);
    expect(post).toContain('`threadplane-middleware`, moved to 0.1.0');
    expect(post).toContain('Angular 20, 21 and 22');
    expect(post).toContain('six signals, four methods and an event stream');
    expect(s.contract.signals).toHaveLength(6);
    expect(s.contract.methods).toHaveLength(4);
    expect(post).toContain(
      'There are five kinds: `connection`, `auth`, `server`, `interrupted` and `aborted`.'
    );
  });

  it('lists each breaking change', () => {
    const bullets = post
      .split('## What does the version number promise?')[1]
      .split('\n\n')[2];
    const plain = (text: string) => text.replace(/`/g, '');
    expect(
      bullets.split('\n').map((line) => plain(line.replace(/^- /, '')))
    ).toEqual([...s.breaking]);
  });

  it('spells composed copy as whole literals', () => {
    for (const adapter of s.adapters) {
      expect(adapter.announcement).toBe(
        `The ${adapter.label} adapter is provided. The component body is unchanged.`
      );
    }
  });

  it('the figures render those literals rather than building words around values', () => {
    for (const file of ['OneContractFigure.tsx', 'FailureKindsFigure.tsx']) {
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
