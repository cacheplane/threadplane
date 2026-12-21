// @vitest-environment node
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/*
 * The three Angular tutorials (batch 3 of the back-catalogue program) tell the
 * reader to paste their TypeScript fences into files. This compiles exactly
 * those fences with the Angular compiler, strict templates on, against the
 * workspace's own @threadplane sources, so a renamed input, export or option
 * fails here before a reader finds it.
 */

const repo = resolve(__dirname, '../../../..');
const blog = join(repo, 'apps/website/content/blog');
const ngc = join(
  repo,
  'node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js'
);

function fences(slug: string): string[] {
  const post = readFileSync(join(blog, `${slug}.mdx`), 'utf8');
  return [...post.matchAll(/```ts\n([\s\S]*?)\n```/g)].map((match) => match[1]);
}

const strands = fences(
  '2026-08-09-build-an-aws-strands-agent-ui-in-angular-with-ag-ui'
);
const agUi = fences('2026-08-13-angular-chat-app-tutorial-with-ag-ui');

/** The AG-UI post's backend swap, a ```diff fence, as its two sides. */
const swap = (() => {
  const post = readFileSync(
    join(blog, '2026-08-13-angular-chat-app-tutorial-with-ag-ui.mdx'),
    'utf8'
  );
  const lines = (/```diff\n([\s\S]*?)\n```/.exec(post)?.[1] ?? '').split('\n');
  const side = (drop: string) =>
    lines
      .filter((line) => !line.startsWith(drop))
      .map((line) => line.slice(1))
      .join('\n');
  return { before: side('+'), after: side('-') };
})();
const langGraph = fences(
  '2026-08-13-angular-chat-app-tutorial-with-langchain-langgraph'
);

/** The files each post tells the reader to create, from its fences in order. */
const projects: Record<string, Record<string, string>> = {
  strands: {
    'app.config.ts': strands[0],
    'agent-page.component.ts': strands[1],
  },
  'ag-ui': {
    'app.config.ts': agUi[0],
    // "Put the snippets in this section in one file, reading-list.ts."
    'reading-list.ts': agUi.slice(1, 6).join('\n\n'),
    // "Add this to ReadingListComponent": a class member, checked in a class.
    'saved-count.ts': [
      "import { computed } from '@angular/core';",
      "import { injectAgent } from '@threadplane/angular';",
      'export class SavedCount {',
      '  protected readonly agent = injectAgent();',
      agUi[6],
      '}',
    ].join('\n'),
    // "For a LangGraph server, this is the whole change in app.config.ts."
    'app.config.langgraph.ts': swap.after,
  },
  langgraph: {
    'app.config.ts': langGraph[0],
    'shell.component.ts': langGraph[1],
    'app.routes.ts': langGraph[2],
  },
};

// The root tmp/ is ignored by git, so a fresh checkout doesn't have it.
mkdirSync(join(repo, 'tmp'), { recursive: true });
const work = mkdtempSync(join(repo, 'tmp', 'blog-tutorial-snippets-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe('Angular tutorial snippets', () => {
  it('splits each post into the files it names', () => {
    expect(strands).toHaveLength(2);
    expect(agUi).toHaveLength(7);
    expect(langGraph).toHaveLength(3);
    expect(agUi[6]).toMatch(/^protected readonly savedCount = computed\(/);
    expect(langGraph[1]).toContain("from './app.config'");
    expect(langGraph[0]).toContain("from './app.routes'");
  });

  it('diffs the AG-UI post’s own app.config.ts, to the LangGraph post’s session options', () => {
    expect(swap.before).toBe(agUi[0]);
    expect(swap.after).toContain("import('@threadplane/langgraph')");
    expect(swap.after).toContain("assistantId: 'chat'");
    expect(langGraph[0]).toContain("const apiUrl = 'http://localhost:2024';");
    expect(langGraph[0]).toContain(
      "createSession({ ...context, apiUrl, assistantId: 'chat' })"
    );
  });

  it('compiles with the Angular compiler and strict templates', () => {
    for (const [name, files] of Object.entries(projects)) {
      mkdirSync(join(work, name), { recursive: true });
      for (const [file, source] of Object.entries(files))
        writeFileSync(join(work, name, file), source);
    }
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
        include: [join(work, '**/*.ts')],
      })
    );
    const result = spawnSync(
      process.execPath,
      [ngc, '-p', join(work, 'tsconfig.json')],
      {
        cwd: repo,
        encoding: 'utf8',
      }
    );
    // The libraries' own extended-diagnostic warnings are not the tutorials'.
    const errors = `${result.stdout}\n${result.stderr}`
      .split('\n')
      .filter((line) => /error/i.test(line) && !/warning/i.test(line));
    expect(errors).toEqual([]);
    expect(result.status).toBe(0);
  }, 300_000);
});
