// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { release010Scenario as s, type RawFailure } from './scenario';
import {
  atTag,
  git,
  hasTag,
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

describe.skipIf(!hasTag(TAG))(
  '0.1.0 release figures, against the v0.1.0 tag',
  // Each check reads the repository at the tag through git, which is slow on a loaded machine.
  { timeout: 30_000 },
  () => {
    it('released the six packages as one fixed group, all MIT', () => {
      const nx = JSON.parse(atTag(TAG, 'nx.json'));
      const group = nx.release.groups.publishable;
      expect(group.projectsRelationship).toBe('fixed');
      const names = (group.projects as string[]).map(
        (project) => JSON.parse(atTag(TAG, `libs/${project}/package.json`)).name
      );
      expect([...names].sort()).toEqual([...s.packages].sort());
      for (const project of group.projects as string[]) {
        const pkg = JSON.parse(atTag(TAG, `libs/${project}/package.json`));
        expect(pkg.version, project).toBe('0.1.0');
        expect(pkg.license, project).toBe('MIT');
      }
      const pyproject = atTag(
        TAG,
        'packages/threadplane-middleware/pyproject.toml'
      );
      expect(pyproject).toContain(`name = "${s.python.name}"`);
      expect(pyproject).toContain(`version = "${s.python.version}"`);
    });

    it('pins its own packages to the exact version', () => {
      const chat = JSON.parse(atTag(TAG, 'libs/chat/package.json'));
      expect(chat.peerDependencies['@threadplane/render']).toBe('0.1.0');
      expect(chat.peerDependencies['@threadplane/a2ui']).toBe('0.1.0');
      const langgraph = JSON.parse(atTag(TAG, 'libs/langgraph/package.json'));
      expect(langgraph.peerDependencies['@threadplane/chat']).toBe('0.1.0');
    });

    it('counts the commits after 0.0.66 and lists the breaking changes the release commit names', () => {
      expect(
        Number(git('rev-list', '--count', `v0.0.66..${TAG}^`).trim())
      ).toBe(s.commitsAfter0066);
      const body = git('log', '-1', '--format=%B', TAG);
      expect(body).toContain(
        'provideChat(), ChatConfig and CHAT_CONFIG removed'
      );
      expect(body).toContain('@langchain/core is no longer a peer');
      expect(body).toContain(
        "the JS router's default toolsNode is now 'server_tools'"
      );
      expect(body).toContain('streamErrorAt().classification is now .kind');
      expect(body).toContain('LangGraphAgent.interrupt is required');
    });

    it('tests Angular 20, 21 and 22 as packaged consumers', () => {
      const ci = atTag(TAG, '.github/workflows/ci.yml');
      expect(ci).toContain(`angular: [${s.angular.join(', ')}]`);
      expect(ci).toContain('packaged consumer');
      const chat = JSON.parse(atTag(TAG, 'libs/chat/package.json'));
      expect(chat.peerDependencies['@angular/core']).toBe(
        s.angular.map((v) => `^${v}.0.0`).join(' || ')
      );
    });

    it('had the docs pages the old post counted', () => {
      const pages = git(
        'ls-tree',
        '-r',
        '--name-only',
        TAG,
        'apps/website/content/docs'
      )
        .split('\n')
        .filter((path) => path.endsWith('.mdx'));
      expect(pages).toHaveLength(s.docsPages);
    });

    it('shows the adapter guide exactly as the tag wrote it', () => {
      const guide = atTag(
        TAG,
        'apps/website/content/docs/choosing-an-adapter/index.mdx'
      );
      for (const adapter of s.adapters) {
        expect(guide).toContain(adapter.importLine);
        for (const line of adapter.providers)
          expect(guide).toContain(line.trim().replace(/,$/, ''));
      }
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

    it('kept what the post says stays yours', () => {
      expect(atTag(TAG, 'libs/langgraph/src/lib/agent.types.ts')).toMatch(
        /apiKey\?: string \| null/
      );
      expect(
        atTag(TAG, 'apps/website/content/docs/langgraph/guides/deployment.mdx')
      ).toContain(
        '`clientOptions.apiKey` does reach the SDK client, but a value passed there is bundled into the browser build'
      );
      expect(
        atTag('v0.2.0', 'libs/langgraph/src/lib/agent.types.ts')
      ).toContain('There is deliberately no `apiKey` option');
      expect(
        atTag(TAG, 'apps/website/content/docs/langgraph/guides/persistence.mdx')
      ).toContain('Never generate a thread ID client-side.');
      expect(
        atTag(TAG, 'apps/website/content/docs/chat/components/chat.mdx')
      ).toContain('`<chat>` renders no interrupt banner');
      const fake = atTag(
        TAG,
        'libs/ag-ui/src/lib/testing/provide-fake-agent.ts'
      );
      expect(fake).toContain(
        "provideFakeAgent({ tokens: ['Hello from the fake agent'] })"
      );
      expect(atTag(TAG, 'libs/ag-ui/src/public-api.ts')).toContain(
        'provideFakeAgent'
      );
      expect(atTag(TAG, 'libs/chat/src/lib/agent/to-agent-error.ts')).toContain(
        'Bare 3-digit numbers (e.g. model version strings like "gpt-500") are NOT matched.'
      );
      expect(
        atTag(TAG, 'apps/website/content/docs/choosing-an-adapter/index.mdx')
      ).toContain(
        'You get LangGraph-specific features (thread state, branching, multitask strategies) typed end-to-end.'
      );
      expect(atTag(TAG, 'libs/langgraph/src/public-api.ts')).toContain(
        'provideFakeAgent'
      );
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
});

describe('0.1.0 release figures, against the post', () => {
  it('states what the scenario holds', () => {
    expect(post).toContain(
      'Fifty-five commits landed after 0.0.66, and five of them changed public API'
    );
    expect(s.commitsAfter0066).toBe(55);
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
      .split('## What does 0.1.0 actually mean?')[1]
      .split('\n\n')[2];
    const plain = (text: string) => text.replace(/`/g, '');
    expect(
      bullets.split('\n').map((line) => plain(line.replace(/^- /, '')))
    ).toEqual([...s.breaking]);
  });

  it('spells composed copy as whole literals', () => {
    for (const adapter of s.adapters) {
      expect(adapter.announcement).toBe(
        `The ${adapter.label} adapter is provided. The component is unchanged.`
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
