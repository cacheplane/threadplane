// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { reactLangGraphScenario } from '../components/blog/figures/react-langgraph/scenario';

/*
 * The concept posts (batch 4 of the back-catalogue program) show Angular code
 * a reader can paste: the status header, the trip planner's config and chat
 * page, and the thread-persistence setup. This compiles each of those fences
 * with the Angular compiler, strict templates on, against the workspace's own
 * @threadplane sources, so a renamed signal, input or option fails here.
 */

const repo = resolve(__dirname, '../../../..');
const blog = join(repo, 'apps/website/content/blog');
const ngc = join(repo, 'node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js');

function fences(slug: string): string[] {
  const post = readFileSync(join(blog, `${slug}.mdx`), 'utf8');
  return [...post.matchAll(/```ts\n([\s\S]*?)\n```/g)].map((match) => match[1]);
}

const durable = fences('2026-12-14-durable-agent-interfaces');
const twoFrontends = fences('2026-12-14-one-agent-backend-two-frontends');
const react = fences('2026-12-14-react-langgraph-agent-ui');

/** The files the posts show, from their Angular fences. */
const files: Record<string, string> = {
  'persistence.ts': durable[0],
  'app.config.ts': twoFrontends[0],
  'chat-page.component.ts': twoFrontends[1],
  'run-header.component.ts': react[0],
};

const work = mkdtempSync(join(repo, 'tmp', 'blog-concepts-snippets-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe('Angular snippets in the concept posts', () => {
  it('finds the fences it compiles', () => {
    expect(durable).toHaveLength(1);
    expect(durable[0]).toContain('provideAgent({');
    // The third fence is an excerpt of the deployment guide's factory, not a file.
    expect(twoFrontends).toHaveLength(3);
    expect(twoFrontends[0]).toMatch(/^\/\/ app\.config\.ts\n/);
    expect(twoFrontends[1]).toMatch(/^\/\/ chat-page\.component\.ts\n/);
    expect(react).toHaveLength(1);
    expect(react[0]).toContain('export class RunHeaderComponent');
  });

  it('gives the Angular header the same labels as the React one', () => {
    for (const label of Object.values(reactLangGraphScenario.labels)) {
      expect(react[0]).toContain(`'${label}'`);
    }
  });

  it('compiles with the Angular compiler and strict templates', () => {
    mkdirSync(work, { recursive: true });
    for (const [file, source] of Object.entries(files)) writeFileSync(join(work, file), source);
    writeFileSync(
      join(work, 'tsconfig.json'),
      JSON.stringify({
        extends: join(repo, 'libs/angular/tsconfig.json'),
        compilerOptions: {
          noEmit: true,
          strict: true,
          noUnusedLocals: false,
          composite: false,
          declarationMap: false,
          emitDeclarationOnly: false,
          skipLibCheck: true,
          lib: ['es2022', 'dom'],
          types: [],
          baseUrl: repo,
        },
        angularCompilerOptions: {
          strictTemplates: true,
          strictInjectionParameters: true,
        },
        files: [],
        include: [join(work, '*.ts')],
      }),
    );
    const result = spawnSync(process.execPath, [ngc, '-p', join(work, 'tsconfig.json')], {
      cwd: repo,
      encoding: 'utf8',
    });
    // The libraries' own extended-diagnostic warnings are not the posts'.
    const errors = `${result.stdout}\n${result.stderr}`
      .split('\n')
      .filter((line) => /error/i.test(line) && !/warning/i.test(line));
    expect(errors).toEqual([]);
    expect(result.status).toBe(0);
  }, 300_000);
});
